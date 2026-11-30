import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ApiError, deleteTrip, listBookings, listItineraries, teamToken } from "../api";
import * as team from "../teamApi";
import Avatar from "../Avatar";
import { useAuth } from "../AuthContext";
import { Loading } from "../Dash";
import { useLoad } from "../useLoad";
import { segmentCities } from "../multiCity";
import { dateRange, guideHours, madeAt } from "../dates";
import { cityPhotoClass, when } from "../home";
import { cityRows, groupGuideTrips, groupTrips, NEEDS_TOURIST, type CityRow } from "../tripsView";
import type { Booking, ItinerarySummary } from "../types";

/**
 * "My trips". A tourist sees each trip once, as a card: photo, route, dates, and one row per city saying where it
 * stands (no guide yet → waiting → pay → being planned → ready to review → final) with the button for the next step.
 * Trips are grouped into happening now, upcoming and past. A guide sees the itineraries travellers planned with
 * them, those waiting for their approval first.
 */
export default function TripsPage() {
  const user = useAuth().user!;
  return user.role === "guide" ? <GuideTrips /> : <TouristTrips />;
}

const today = () => new Date().toLocaleDateString("sv");
function useDates() {
  const { i18n } = useTranslation();
  return (d: string) => new Date(`${d}T00:00`).toLocaleDateString(i18n.language, { month: "short", day: "numeric" });
}

function TouristTrips() {
  const { t, i18n } = useTranslation();
  const shortDate = useDates();
  const load = () => {
    const tok = teamToken();
    return Promise.all([
      tok ? team.listTrips(tok) : Promise.resolve([] as team.TeamTrip[]),
      listBookings(),
      listItineraries(),
    ]);
  };
  const { data, setData, failed } = useLoad(load);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [msg, setMsg] = useState("");

  if (!data) return <div className="page wide"><h1>{t("trips.title")}</h1><Loading failed={failed} /></div>;
  const [trips, bookings, itineraries] = data;
  const day = today();
  const groups = groupTrips(trips, day);

  const remove = async (x: team.TeamTrip) => {
    if (!window.confirm(t("teamtrip.confirmDelete"))) return;
    setDeleting(x.id);
    setMsg("");
    try {
      await deleteTrip(x.id);
      setData(await load());
    } catch (e) {
      setMsg(e instanceof ApiError && e.detail ? e.detail : t("teamtrip.deleteFailed"));
    } finally {
      setDeleting(null);
    }
  };

  const card = (x: team.TeamTrip) => {
    const cities = segmentCities(x);
    const route = cities.map((c) => t(`region.${c}`)).filter((c, i, all) => c !== all[i - 1]);
    const rows = cityRows(x, bookings, itineraries);
    const w = when(x, day);
    const past = x.end_date < day;
    const todo = rows.filter((r) => NEEDS_TOURIST.includes(r.stage)).length;
    return (
      <li key={x.id} className={"tripcard2" + (past ? " past" : "")}>
        <div className={cityPhotoClass(cities[0] ?? "")} aria-hidden="true" />
        <div className="tc-body">
          <div className="tc-head">
            <h3><Link to={`/t/${x.id}`}>{route.join(" → ")}</Link></h3>
            <span className={"tc-when" + (past ? " past" : "")}>
              {past ? t("home.finished") : w.kind === "on" ? t("home.dayOf", { day: w.day, of: w.of }) : t("home.inDays", { count: w.days })}
            </span>
          </div>
          <p className="muted">📅 {dateRange(i18n.language, x.start_date, x.end_date)} · 🕘 {guideHours(x) ? t("time.hours", { hours: guideHours(x) }) : t("time.fullDay")}
            {madeAt(i18n.language, x.created_at) && <> · <span className="madeat">{t("time.planned", { when: madeAt(i18n.language, x.created_at) })}</span></>}
            {!past && todo > 0 && <> · <strong className="tc-todo">{t("mytrips.todo", { count: todo })}</strong></>}
          </p>
          <ul className="cityrows">{rows.map((r) => <CityLine key={r.segmentId} r={r} past={past} />)}</ul>
          <div className="tc-foot">
            <Link to={`/t/${x.id}`} className="btn small ghost">{t("mytrips.openTrip")}</Link>
            {/* the team API refuses to delete a trip while one of its bookings is still active */}
            {rows.every((r) => !r.booking || r.booking.status === "completed") && (
              <button type="button" className="textlink danger" disabled={deleting !== null} onClick={() => remove(x)}
                aria-label={`${t("teamtrip.delete")}: ${route.join(" → ")}`}>{deleting === x.id ? t("teamtrip.deleting") : t("teamtrip.delete")}</button>
            )}
          </div>
        </div>
      </li>
    );
  };

  const section = (key: "now" | "upcoming" | "past", list: team.TeamTrip[]) => list.length > 0 && (
    <section className="tripgroup" aria-labelledby={`g-${key}`}>
      <h2 id={`g-${key}`}>{t(`mytrips.${key}`)} <span className="count">{list.length}</span></h2>
      <ul className="tripcards2">{list.map(card)}</ul>
    </section>
  );

  return (
    <div className="page wide mytrips">
      <div className="sectionhead">
        <h1>{t("trips.title")}</h1>
        <Link to="/plan" className="btn primary">+ {t("dash.planCta")}</Link>
      </div>
      {msg && <p role="alert" className="error">{msg}</p>}
      {trips.length === 0 ? (
        <section className="inspire" aria-labelledby="inspire-title">
          <h2 id="inspire-title">{t("mytrips.emptyTitle")}</h2>
          <p className="muted">{t("home.inspireIntro")}</p>
          <ul className="tripcards">
            {(["seoul", "busan", "jeju"] as const).map((c) => (
              <li key={c}>
                <Link to={`/plan?city=${c}`} className="tripcard">
                  <span className={cityPhotoClass(c)} aria-hidden="true" />
                  <span className="tripcard-body">
                    <strong>{t(`home.idea.${c}.title`)}</strong>
                    <span className="muted">{t(`home.idea.${c}.text`)}</span>
                    <span className="tripcard-cta">{t("home.planHere", { city: t(`region.${c}`) })} →</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          {section("now", groups.now)}
          {section("upcoming", groups.upcoming)}
          {section("past", groups.past)}
        </>
      )}
    </div>
  );
}

/** One city of a trip: its name and dates, the guide, where it stands, and the button for the next step. */
function CityLine({ r, past }: { r: CityRow; past: boolean }) {
  const { t } = useTranslation();
  const shortDate = useDates();
  const guide = r.booking?.guide_name;
  const action = past ? (r.itinerary ? "openPlan" : null)
    : ({ noGuide: "choose", turnedDown: "choose", waiting: null, pay: "pay", planning: "openPlan", review: "review", waitingGuide: "openPlan", final: "openPlan" } as const)[r.stage];
  return (
    <li className={"cityrow stage-" + r.stage}>
      {guide ? <Avatar name={guide} photo={r.booking?.guide_photo} size="sm" /> : <span className="cityrow-noguide" aria-hidden="true">?</span>}
      <span className="cityrow-main">
        <strong>{t(`region.${r.city}`)}</strong>
        <small>{shortDate(r.start_date)}{r.end_date !== r.start_date ? ` – ${shortDate(r.end_date)}` : ""}{guide ? ` · ${t("trips.withGuide", { name: guide })}` : ""}</small>
      </span>
      <span className="cityrow-side">
        <span className={"stagepill " + r.stage}>{t(`mytrips.stage.${r.stage}`, { guide: guide ?? "" })}{r.itinerary ? ` · ${t("trips.stops", { count: r.itinerary.stops })}` : ""}</span>
        {action && <Link to={r.to} className={"btn small " + (action === "openPlan" ? "ghost" : "primary")}>{t(`mytrips.do.${action}`)}</Link>}
      </span>
    </li>
  );
}

function GuideTrips() {
  const { t, i18n } = useTranslation();
  const shortDate = useDates();
  const { data, failed } = useLoad(() => Promise.all([listItineraries(), listBookings()]));
  if (!data) return <div className="page wide"><h1>{t("trips.title")}</h1><Loading failed={failed} /></div>;
  const [itineraries, bookings] = data;
  const day = today();
  const groups = groupGuideTrips(itineraries, day);
  const bookingOf = (x: ItinerarySummary): Booking | undefined => bookings.find((b) => b.itinerary_id === x.id);

  const row = (x: ItinerarySummary, past: boolean) => {
    const b = bookingOf(x);
    const final = x.approved_by_guide && x.approved_by_tourist;
    const stage = final ? "final" : !x.approved_by_guide ? "guideReview" : "waitingTraveller";
    const w = when({ id: x.id, start_date: x.start_date, end_date: x.end_date, segments: [] }, day);
    return (
      <li key={x.id} className={"tripcard2 guide" + (past ? " past" : "")}>
        <div className={cityPhotoClass(x.region)} aria-hidden="true" />
        <div className="tc-body">
          <div className="tc-head">
            <h3><Link to={`/trips/${x.id}`}>{t(`region.${x.region}`)}</Link></h3>
            <span className={"tc-when" + (past ? " past" : "")}>
              {past ? t("home.finished") : w.kind === "on" ? t("home.dayOf", { day: w.day, of: w.of }) : t("home.inDays", { count: w.days })}
            </span>
          </div>
          <p className="muted">📅 {dateRange(i18n.language, x.start_date, x.end_date)} · {t("trips.stops", { count: x.stops })}</p>
          <ul className="cityrows">
            <li className={"cityrow stage-" + stage}>
              <Avatar name={x.owner_name} photo={b?.owner_photo} size="sm" />
              <span className="cityrow-main">
                <strong>{x.owner_name}</strong>
                <small>{b ? [(t(`mobility.${b.trip.mobility}`) as unknown as string[])[0], ...b.trip.languages.map((l) => t(`lang.${l}`))].join(" · ") : ""}</small>
              </span>
              <span className="cityrow-side">
                <span className={"stagepill " + stage}>{t(`mytrips.gstage.${stage}`)}</span>
                <Link to={`/trips/${x.id}`} className={"btn small " + (stage === "guideReview" && !past ? "primary" : "ghost")}>
                  {t(stage === "guideReview" && !past ? "mytrips.do.review" : "mytrips.do.openPlan")}
                </Link>
              </span>
            </li>
          </ul>
        </div>
      </li>
    );
  };
  const section = (key: "review" | "upcoming" | "past", list: ItinerarySummary[]) => list.length > 0 && (
    <section className="tripgroup" aria-labelledby={`g-${key}`}>
      <h2 id={`g-${key}`}>{t(`mytrips.g.${key}`)} <span className="count">{list.length}</span></h2>
      <ul className="tripcards2">{list.map((x) => row(x, key === "past"))}</ul>
    </section>
  );

  return (
    <div className="page wide mytrips">
      <h1>{t("trips.title")}</h1>
      {itineraries.length === 0 ? (
        <section>
          <p>{t("trips.emptyGuide")}</p>
          <p className="muted">{t("mytrips.guideEmptyHint")}</p>
          <div className="rowbtns"><Link to="/availability" className="btn primary">{t("home.editAvailability")}</Link> <Link to="/profile" className="btn ghost">{t("dash.editProfile")}</Link></div>
        </section>
      ) : (
        <>
          {section("review", groups.review)}
          {section("upcoming", groups.upcoming)}
          {section("past", groups.past)}
        </>
      )}
    </div>
  );
}
