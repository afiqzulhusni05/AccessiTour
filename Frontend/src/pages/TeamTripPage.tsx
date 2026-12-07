import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ApiError, deleteTrip, getConnectingOptions, getItinerary, listBookings, requestTeamBooking, teamToken } from "../api";
import BookingList from "../BookingList";
import ItineraryView from "../ItineraryView";
import { segmentCities, stayDays } from "../multiCity";
import { dateRange, guideHours, madeAt } from "../dates";
import { translateReason } from "../reasons";
import { summarize } from "../progress";
import * as team from "../teamApi";
import TripProgress from "../TripProgress";
import Avatar from "../Avatar";
import GuideCalendar from "../GuideCalendar";
import CoveragePlanner from "../CoveragePlanner";
import { GuideCompare, GuideProfile, isPartly, MAX_COMPARE, missedNeeds } from "../GuideDetails";
import type { Booking, Itinerary } from "../types";

const OPEN: Booking["status"][] = ["pending", "accepted", "completed"]; // a segment with one of these is taken

/**
 * A trip saved in the team API: one tab per city (segment). Each tab shows the team matcher's guides until one is
 * booked, then the booking, and once the guide accepts, the itinerary (kept in the local backend).
 */
export default function TeamTripPage() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const [trip, setTrip] = useState<team.TeamTrip | null>(null);
  const [matches, setMatches] = useState<Record<number, team.TeamSegmentMatches>>({}); // by segment id
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [itineraries, setItineraries] = useState<Record<number, Itinerary>>({}); // by booking id
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState<number | null>(null); // guide being requested
  const [msg, setMsg] = useState("");
  const [history, setHistory] = useState<Booking[]>([]); // all the tourist's bookings, for guides who turned them down
  const [calFor, setCalFor] = useState<string | null>(null); // "segment:guide" whose availability calendar is open
  const [viewing, setViewing] = useState<team.TeamMatch | null>(null); // guide whose full profile is open
  const [picked, setPicked] = useState<{ seg: number; ids: number[] }>({ seg: 0, ids: [] }); // guides ticked to compare
  const [comparing, setComparing] = useState(false);
  const [mode, setMode] = useState<Record<number, "one" | "mix">>({}); // by segment id: the tourist's pick
  const [mixCount, setMixCount] = useState<Record<number, number>>({}); // by segment id: how many guide mixes exist

  const load = useCallback(async () => {
    const tok = teamToken()!;
    const tripId = Number(id);
    const [tr, m, all] = await Promise.all([team.getTrip(tok, tripId), team.tripMatches(tok, tripId), listBookings()]);
    const mine = all.filter((b) => b.team?.trip_id === tripId);
    const its = await Promise.all(mine.filter((b) => b.itinerary_id !== null).map(async (b) => [b.id, await getItinerary(b.itinerary_id!)] as const));
    setTrip(tr);
    setMatches(Object.fromEntries(m.segments.map((s) => [s.segment.id, s])));
    setBookings(mine);
    setHistory(all);
    setItineraries(Object.fromEntries(its));
  }, [id]);

  useEffect(() => {
    let live = true;
    setFailed(false);
    load().catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [load]);

  const onItinerary = useCallback((it: Itinerary) => setItineraries((prev) => ({ ...prev, [it.trip.team_booking_id!]: it })), []);

  // How many ways a few guides could share this stay, for the "Mix of guides" switch (short sessions have none).
  const segNow = trip?.segments[tab];
  const mixable = Boolean(segNow && segNow.service_type !== "MICRO" && segNow.start_date !== segNow.end_date);
  useEffect(() => {
    if (!segNow || !mixable || segNow.id in mixCount) return;
    let live = true;
    getConnectingOptions(segNow.id)
      .then((r) => live && setMixCount((c) => ({ ...c, [segNow.id]: r.options.length })))
      .catch(() => live && setMixCount((c) => ({ ...c, [segNow.id]: 0 })));
    return () => { live = false; };
  }, [segNow?.id, mixable]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = <Link to="/trips" className="backlink">← {t("multi.back")}</Link>;
  if (failed) return <div className="page wide">{back}<p role="alert" className="error">{t("multi.notFound")}</p></div>;
  if (!trip) return <div className="page wide"><p role="status">{t("multi.loading")}</p></div>;

  const cityIds = segmentCities(trip); // the cities the tourist chose; the team API keeps only their areas
  const city = (s: team.TeamSegment) => t(`region.${cityIds[trip.segments.indexOf(s)] ?? s.region.toLowerCase()}`);
  const bookingFor = (s: team.TeamSegment) =>
    [...bookings].sort((a, b) => b.id - a.id).find((b) => b.team?.segment_id === s.id && OPEN.includes(b.status));
  const turnedDown = (s: team.TeamSegment) =>
    bookings.filter((b) => b.team?.segment_id === s.id && (b.status === "declined" || b.status === "cancelled"));
  /** How a guide turned this tourist down before, on any trip: declined a request (clear) or a cancelled booking
   * (the team API doesn't say who cancelled). Such guides go last in their group and carry a note. */
  const pastWith = (guideId: number): "declined" | "cancelled" | null =>
    history.some((b) => b.guide_id === guideId && b.status === "declined") ? "declined"
      : history.some((b) => b.guide_id === guideId && b.status === "cancelled") ? "cancelled" : null;
  /** Every open booking for a segment, by date: a long stay can be shared between guides. */
  const bookingsFor = (s: team.TeamSegment) =>
    bookings.filter((b) => b.team?.segment_id === s.id && OPEN.includes(b.status))
      .sort((a, b) => a.team!.start_date.localeCompare(b.team!.start_date));
  /** One booking that takes the whole segment (the usual case). */
  const wholeBooking = (s: team.TeamSegment) => {
    const open = bookingsFor(s);
    return open.length === 1 && open[0].team!.start_date <= s.start_date && open[0].team!.end_date >= s.end_date
      ? open[0] : undefined;
  };
  const allItems = trip.segments.flatMap((s) => bookingsFor(s).flatMap((b) => itineraries[b.id]?.items ?? []));

  const request = async (s: team.TeamSegment, m: team.TeamMatch) => {
    setBusy(m.guide.id);
    setMsg("");
    try {
      await requestTeamBooking(s.id, m.guide.id);
      await load();
    } catch (e) {
      setMsg(e instanceof ApiError && e.detail ? e.detail : t("booking.requestFailed"));
    } finally {
      setBusy(null);
    }
  };
  const onTabKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const to = (tab + step + trip.segments.length) % trip.segments.length;
    setTab(to);
    document.getElementById(`segtab-${to}`)?.focus();
  };

  const shortDate = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(i18n.language, { month: "short", day: "numeric" });
  const seg = trip.segments[tab];
  const booking = wholeBooking(seg);
  const itinerary = booking ? itineraries[booking.id] : undefined;
  const parts = booking ? [] : bookingsFor(seg); // booked in parts, by several guides
  const reload = () => { load().catch(() => setFailed(true)); };
  const found = matches[seg.id];
  const compareIds = picked.seg === seg.id ? picked.ids : []; // ticks belong to one city's list
  const compareList = compareIds.map((gid) => found?.items.find((m) => m.guide.id === gid)).filter((m): m is team.TeamMatch => Boolean(m));
  const toggleCompare = (gid: number) => setPicked({
    seg: seg.id,
    ids: compareIds.includes(gid) ? compareIds.filter((x) => x !== gid) : [...compareIds, gid].slice(0, MAX_COMPARE),
  });
  const ask = (m: team.TeamMatch) => { setViewing(null); setComparing(false); request(seg, m); };
  const multi = trip.segments.length > 1;
  const mixes = mixCount[seg.id];
  // starts on "Mix of guides" only when nobody can be booked for the whole stay and a mix exists
  const mix = mixable && (mode[seg.id] ?? (found?.items.every(isPartly) !== false && (mixes ?? 0) > 0 ? "mix" : "one")) === "mix";
  const oneCount = found?.items.filter((m) => !isPartly(m)).length ?? 0;

  return (
    <div className="page wide">
      {back}
      {/* short sessions are one segment per day, so a city can repeat: name each city once, in order */}
      <h1>{trip.segments.map(city).filter((c, i, all) => c !== all[i - 1]).join(" → ")}</h1>
      <div className="head">
        <p className="tripwhen">
          <span>📅 {dateRange(i18n.language, trip.start_date, trip.end_date)}</span>
          <span>🕘 {guideHours(trip) ? t("time.hours", { hours: guideHours(trip) }) : t("time.fullDay")}</span>
          {madeAt(i18n.language, trip.created_at) && <span className="madeat">{t("time.planned", { when: madeAt(i18n.language, trip.created_at) })}</span>}
        </p>
        <div className="headbtns">
        {/* the trip can change until a guide has been asked: then they have seen these details */}
        {trip.segments.every((s) => bookingsFor(s).length === 0) ? (
          <Link to={`/plan?edit=${trip.id}`} className="btn ghost small">✏️ {t("teamtrip.edit")}</Link>
        ) : (
          <button type="button" className="ghost small" onClick={() => setMsg(t("teamtrip.editBlocked"))}>✏️ {t("teamtrip.edit")}</button>
        )}
        <button type="button" className="ghost small danger" onClick={async () => {
          if (!window.confirm(t("teamtrip.confirmDelete"))) return;
          setMsg("");
          try {
            await deleteTrip(trip.id);
            nav("/trips");
          } catch (e) {
            setMsg(e instanceof ApiError && e.detail ? e.detail : t("teamtrip.deleteFailed"));
          }
        }}>{t("teamtrip.delete")}</button>
        </div>
      </div>
      {msg && (booking || msg === t("teamtrip.editBlocked")) && <p role="alert" className="error">{msg}</p>}
      {allItems.length > 0 && <TripProgress items={allItems} title={multi ? t("multi.overall") : undefined} />}

      {multi && (
        <div role="tablist" aria-label={t("multi.cityTabs")} className="citytabs" onKeyDown={onTabKey}>
          {trip.segments.map((s, i) => {
            const b = bookingFor(s);
            const its = b && itineraries[b.id];
            return (
              <button key={s.id} type="button" role="tab" id={`segtab-${i}`} aria-selected={i === tab} aria-controls="segpanel"
                tabIndex={i === tab ? 0 : -1} onClick={() => { setTab(i); setMsg(""); }}>
                {city(s)}{s.service_type === "MICRO" && <small> {shortDate(s.start_date)}</small>}
                <small>{its ? ` · ${summarize(its.items).percent}%` : b ? ` · ${t(`booking.status.${b.status}`)}` : ""}</small>
              </button>
            );
          })}
        </div>
      )}

      <div role={multi ? "tabpanel" : undefined} id="segpanel" aria-labelledby={multi ? `segtab-${tab}` : undefined} className="citypanel">
        <p className="muted">
          {city(seg)} · {dateRange(i18n.language, seg.start_date, seg.end_date)}
          {seg.service_type === "MICRO" && seg.start_time && seg.end_time
            ? ` · ${seg.start_time.slice(0, 5)}–${seg.end_time.slice(0, 5)}`
            : ` · ${t("guide.days", { count: stayDays(seg) })}`}
          {seg.budget ? ` · ${t("teamtrip.budget", { amount: seg.budget.toLocaleString() })}` : ""}
        </p>

        {itinerary ? (
          <ItineraryView key={itinerary.id} itinerary={itinerary} onChange={onItinerary} role="tourist"
            progressTitle={multi ? t("multi.cityProgress", { city: city(seg) }) : undefined} />
        ) : booking ? (
          <BookingList bookings={[booking]} viewer="tourist" onChange={reload} />
        ) : parts.length > 0 ? (
          <>
            {parts.map((b) => itineraries[b.id] ? (
              <ItineraryView key={b.id} itinerary={itineraries[b.id]} onChange={onItinerary} role="tourist" />
            ) : (
              <BookingList key={b.id} bookings={[b]} viewer="tourist" onChange={reload} />
            ))}
            {/* the backend leaves out days already booked, so this offers only the days still open */}
            <CoveragePlanner segmentId={seg.id} onBooked={reload} seg={seg} matchFor={(gid) => found?.items.find((x) => x.guide.id === gid)}
              title={t("teamtrip.stillOpen", { defaultValue: "Guides for the days still open" })} />
          </>
        ) : (
          <>
            {turnedDown(seg).length > 0 && (
              <p className="notice check">
                {[...new Map(turnedDown(seg).map((b) => [b.guide_id, b])).values()]
                  .map((b) => t(b.status === "declined" ? "teamtrip.declinedBy" : "teamtrip.cancelledWith", { name: b.guide_name })).join(" ")}{" "}
                {t("teamtrip.chooseAgain")}
              </p>
            )}
            <h2>{t("teamtrip.guidesFor", { city: city(seg) })}</h2>
            {mixable && (
              <div className="modeswitch" role="group" aria-label={t("teamtrip.howMany")}>
                <button type="button" aria-pressed={!mix} onClick={() => setMode((x) => ({ ...x, [seg.id]: "one" }))}>
                  <strong>{t("teamtrip.oneGuide")}</strong>
                  <small>{t("teamtrip.oneGuideHint", { count: oneCount })}</small>
                </button>
                <button type="button" aria-pressed={mix} onClick={() => setMode((x) => ({ ...x, [seg.id]: "mix" }))}>
                  <strong>{t("teamtrip.mixTitle")}</strong>
                  <small>{mixes === undefined ? "…" : t("teamtrip.mixHint", { count: mixes })}</small>
                </button>
              </div>
            )}
            <p role="alert" className="error">{msg}</p>
            {mix ? (
              <>
                {mixes === 0 && <p>{t("teamtrip.noMix")}</p>}
                <CoveragePlanner key={seg.id} segmentId={seg.id} onBooked={reload} title={t("teamtrip.mixTitle")}
                  seg={seg} matchFor={(gid) => found?.items.find((x) => x.guide.id === gid)} />
              </>
            ) : (<>
            {!found || found.items.length === 0 ? (
              <p>{t("teamtrip.none")}</p>
            ) : (
              <>
              {/* Guides who can be booked come first, each group by match score: a high score is no use if the
                  Request button is off. Guides free on only some days are listed after, under their own heading. */}
              {[false, true].map((later) => {
                const group = found.items
                  .filter((m) => isPartly(m) === later)
                  .sort((a, b) => Number(Boolean(pastWith(a.guide.id))) - Number(Boolean(pastWith(b.guide.id))) || b.total_score - a.total_score);
                if (group.length === 0) return null;
                return (
              <div key={String(later)}>
              {later && <h3 className="guides-split">{t("teamtrip.someDays", { count: group.length })}</h3>}
              <ol className="guides">
                {group.map((m) => {
                  const partly = m.breakdown.find((f) => f.factor === "availability" && f.score < 1);
                  return (
                    <li key={m.guide.id} className="teamguide">
                      <div className="who">
                        <div className="whohead">
                          <button type="button" className="avatarbtn" onClick={() => setViewing(m)}
                            aria-label={t("gdetail.viewOf", { name: m.guide.full_name })}>
                            <Avatar name={m.guide.full_name} photo={m.guide.photo_url} size="lg" />
                          </button>
                          <div>
                        <h3>
                          <button type="button" className="namebtn" onClick={() => setViewing(m)}>{m.guide.full_name}</button>
                          {m.guide.verified && <span className="sampletag">{t("teamtrip.verified")}</span>}
                        </h3>
                        <p className="muted">
                          {/* the gender comes first: some travellers want a guide of one gender (see "Your needs") */}
                          {m.guide.gender && <strong className="guide-gender">{t(`card.gender.${m.guide.gender.toLowerCase()}`, { defaultValue: "" })}</strong>}
                          {m.guide.gender && " · "}{m.guide.languages.map((l) => t(`lang.${l}`)).join(", ")} · {m.guide.rating_count
                            ? `★ ${m.guide.rating_average.toFixed(1)} (${m.guide.rating_count} ${t("results.reviews")})` : t("results.newGuide")}
                        </p>
                          </div>
                        </div>
                        <p className="price">₩{m.estimated_price.toLocaleString()} <small>{t(seg.service_type === "MICRO" ? "teamtrip.forSession" : "teamtrip.forStay")}</small></p>
                        <ul className="reasons">
                          {m.breakdown.map((f) => (
                            <li key={f.factor} className={f.score >= 0.99 ? "good" : "weak"}>
                              <span aria-hidden="true">{f.score >= 0.99 ? "✓" : "–"}</span>
                              <span><strong>{t(`tfactor.${f.factor}`)}:</strong> {translateReason(f.reason, t)}</span>
                            </li>
                          ))}
                        </ul>
                        {pastWith(m.guide.id) && (
                          <p className={"pastwith " + pastWith(m.guide.id)}>{t(pastWith(m.guide.id) === "declined" ? "teamtrip.pastDeclined" : "teamtrip.pastCancelled")}</p>
                        )}
                        {partly && <p className="warn">{t("teamtrip.partly")}</p>}
                        {/* bookable, but e.g. a male guide for someone who asked for a woman: say so plainly */}
                        {!partly && missedNeeds(m) && <p className="warn">{t("teamtrip.missesNeeds", { why: translateReason(missedNeeds(m)!.reason, t) })}</p>}
                        {partly && (() => {
                          const key = `${seg.id}:${m.guide.id}`;
                          const open = calFor === key;
                          return (<>
                            <button type="button" className="textlink" aria-expanded={open} onClick={() => setCalFor(open ? null : key)}>
                              {t(open ? "teamtrip.hideDays" : "teamtrip.whichDays")}
                            </button>
                            {open && <GuideCalendar guide={m.guide} seg={seg} />}
                          </>);
                        })()}
                      </div>
                      <div className="score">
                        <div className="strip" role="img" aria-label={`${t("results.match")} ${Math.round(m.total_score)}%`}>
                          <span style={{ width: `${Math.round(m.total_score)}%` }} />
                        </div>
                        <strong>{Math.round(m.total_score)}%</strong>
                        <button type="button" className="primary small" disabled={busy !== null || Boolean(partly)} onClick={() => request(seg, m)}>
                          {busy === m.guide.id ? t("teamtrip.requesting") : t("teamtrip.request")}
                        </button>
                        <button type="button" className="ghost small" onClick={() => setViewing(m)}>{t("gdetail.view")}</button>
                        <label className="gd-check">
                          <input type="checkbox" checked={compareIds.includes(m.guide.id)}
                            disabled={!compareIds.includes(m.guide.id) && compareIds.length >= MAX_COMPARE}
                            onChange={() => toggleCompare(m.guide.id)} />
                          {t("gdetail.compare")}
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ol>
              </div>
                );
              })}
              </>
            )}
            {compareIds.length > 0 && (
              <div className="comparebar" role="region" aria-label={t("gdetail.compareTitle")}>
                <span>
                  {t("gdetail.selected", { count: compareIds.length })}
                  <small>{compareIds.length < 2 ? t("gdetail.pickMore") : compareIds.length >= MAX_COMPARE ? t("gdetail.max", { count: MAX_COMPARE }) : ""}</small>
                </span>
                <button type="button" className="ghost small" onClick={() => setPicked({ seg: seg.id, ids: [] })}>{t("gdetail.clear")}</button>
                <button type="button" className="primary small" disabled={compareList.length < 2} onClick={() => setComparing(true)}>{t("gdetail.compareN", { count: compareIds.length })}</button>
              </div>
            )}
            {viewing && (
              <GuideProfile match={viewing} seg={seg} busy={busy !== null} onRequest={ask} onClose={() => setViewing(null)}
                compared={compareIds.includes(viewing.guide.id)} compareFull={compareIds.length >= MAX_COMPARE}
                onCompare={() => toggleCompare(viewing.guide.id)} />
            )}
            {comparing && !viewing && compareList.length >= 2 && (
              <GuideCompare matches={compareList} seg={seg} busy={busy !== null} onRequest={ask} onClose={() => setComparing(false)}
                onView={(m) => setViewing(m)} onRemove={(m) => { if (compareList.length <= 2) setComparing(false); toggleCompare(m.guide.id); }} />
            )}
            </>)}
            {found && found.excluded.length > 0 && (
              <details className="excluded">
                <summary>{t("teamtrip.excluded", { count: found.excluded.length })}</summary>
                <ul>{found.excluded.map((x) => <li key={x.guide_id}><strong>{x.full_name}</strong>: {translateReason(x.reason, t)}</li>)}</ul>
              </details>
            )}
            <p className="footnote">{t("teamtrip.scoreNote")}</p>
          </>
        )}
      </div>
    </div>
  );
}
