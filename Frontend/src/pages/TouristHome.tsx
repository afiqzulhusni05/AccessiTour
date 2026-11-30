import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { listBookings, listItineraries, teamToken } from "../api";
import * as team from "../teamApi";
import Avatar from "../Avatar";
import BookingList from "../BookingList";
import { useAuth } from "../AuthContext";
import { Loading, Panel } from "../Dash";
import TripList from "../TripList";
import { useLoad } from "../useLoad";
import { segmentCities } from "../multiCity";
import { dateRange, guideHours, madeAt } from "../dates";
import { cityPhotoClass, featuredTrip, nextStep, nextTrip, tripStatus, tasks, tripGuide, when, type HomeTrip, type Task } from "../home";

const photoClass = cityPhotoClass;
const regionOf = (trip: HomeTrip) => segmentCities(trip)[0] ?? "";
const TASK_ICON: Record<Task["kind"], string> = { pay: "💳", review: "📝", chooseGuide: "🧭" };

/**
 * A tourist's home: the next trip up front (photo, countdown, guide, the one thing to do next), what needs them,
 * their trips as photo cards, and ideas for a first trip when there are none yet.
 */
export default function TouristHome() {
  const { t, i18n } = useTranslation();
  const user = useAuth().user!;
  // Planned trips (no guide accepted yet) live apart from itineraries, so load both, like My trips does.
  const plannedTrips = () => {
    const tok = teamToken();
    return tok ? team.listTrips(tok).catch(() => [] as team.TeamTrip[]) : Promise.resolve([] as team.TeamTrip[]);
  };
  const loadAll = () => Promise.all([listItineraries(), listBookings(), plannedTrips()]);
  const { data, setData, failed } = useLoad(loadAll);
  const [itineraries, bookings, planned] = data ?? [null, [], []];
  const pending = bookings.filter((b) => b.status === "pending");
  const reload = () => loadAll().then(setData).catch(() => {});

  const today = new Date().toLocaleDateString("sv"); // YYYY-MM-DD, local time
  const city = (id: string) => t(`region.${id.toLowerCase()}`);
  const route = (trip: HomeTrip) => segmentCities(trip).map(city).filter((c, i, all) => c !== all[i - 1]);
  const shortDate = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(i18n.language, { month: "short", day: "numeric" });
  const hour = new Date().getHours();
  const greeting = t(hour < 12 ? "home.morning" : hour < 18 ? "home.afternoon" : "home.evening", { name: user.display_name });

  // the trip furthest along (confirmed first, then …, a trip still needing a guide last), with a status badge
  const next = itineraries ? featuredTrip(planned, bookings, itineraries, today) : null;
  const todo = itineraries ? tasks(planned, bookings, itineraries, today) : [];
  const sorted = [...planned].sort((a, b) => (a.end_date < today ? 1 : 0) - (b.end_date < today ? 1 : 0) || a.start_date.localeCompare(b.start_date));

  return (
    <div className="page full home">
      <h1>{greeting}</h1>
      {!itineraries ? <Loading failed={failed} /> : (
        <>
          {next && <NextTripCard trip={next} />}

          {(planned.length > 0 || itineraries.length > 0) && (
            <section className="needsyou" aria-labelledby="needs-title">
              <h2 id="needs-title">{t("home.needsYou")}</h2>
              {todo.length === 0 ? <p className="allset">✓ {t("home.allSet")}</p> : (
                <ul>
                  {todo.slice(0, 5).map((x, i) => (
                    <li key={i}>
                      <span className="taskicon" aria-hidden="true">{TASK_ICON[x.kind]}</span>
                      <span className="tasktext">
                        {x.kind === "pay" ? t("home.task.pay", { guide: x.booking.guide_name, city: city(x.city) })
                          : x.kind === "review" ? t("home.task.review", { city: city(x.city) })
                            : t("home.task.chooseGuide", { city: city(x.city) })}
                      </span>
                      <Link to={x.to} className="btn small primary">{t(`home.do.${x.kind}`)}</Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {pending.length > 0 && (
            <div className="panels">
              <Panel title={t("booking.pending")} more="/bookings" span>
                <BookingList bookings={pending} viewer="tourist" onChange={reload} />
              </Panel>
            </div>
          )}

          {planned.length === 0 && itineraries.length === 0 ? (
            <section className="inspire" aria-labelledby="inspire-title">
              <h2 id="inspire-title">{t("home.inspireTitle")}</h2>
              <p className="muted">{t("home.inspireIntro")}</p>
              <ul className="tripcards">
                {(["seoul", "busan", "jeju"] as const).map((c) => (
                  <li key={c}>
                    <Link to={`/plan?city=${c}`} className="tripcard">
                      <span className={photoClass(c)} aria-hidden="true" />
                      <span className="tripcard-body">
                        <strong>{t(`home.idea.${c}.title`)}</strong>
                        <span className="muted">{t(`home.idea.${c}.text`)}</span>
                        <span className="tripcard-cta">{t("home.planHere", { city: city(c) })} →</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section aria-labelledby="trips-title">
              <div className="sectionhead">
                <h2 id="trips-title">{t("dash.yourTrips")}</h2>
                <Link to="/plan" className="btn small primary">+ {t("dash.planCta")}</Link>
              </div>
              {planned.length > 0 && (
                <ul className="tripcards">
                  {sorted.slice(0, 6).map((x) => {
                    const done = x.end_date < today;
                    const w = when(x, today);
                    return (
                      <li key={x.id}>
                        <Link to={`/t/${x.id}`} className={"tripcard" + (done ? " past" : "")}>
                          <span className={photoClass(regionOf(x))} aria-hidden="true">
                            <span className="tripcard-badge">
                              {done ? t("home.finished") : w.kind === "on" ? t("home.onNow") : t("home.inDays", { count: w.days })}
                            </span>
                          </span>
                          <span className="tripcard-body">
                            <span className="routechips">
                              {route(x).map((c, i) => (
                                <span key={i} className="routestop">{i > 0 && <span className="arrow" aria-hidden="true">→</span>}<span>{c}</span></span>
                              ))}
                            </span>
                            <span className="muted">{shortDate(x.start_date)} – {shortDate(x.end_date)}</span>
                            {madeAt(i18n.language, x.created_at) && <span className="madeat">{t("time.planned", { when: madeAt(i18n.language, x.created_at) })}</span>}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              {itineraries.length > 0 && (
                <div className="panels">
                  <Panel title={t("teamtrip.itineraries")} more={itineraries.length > 5 ? "/trips" : undefined} span>
                    <TripList trips={itineraries.slice(0, 5)} viewer="tourist" />
                  </Panel>
                </div>
              )}
            </section>
          )}
          <p className="footnote">{t("landing.credit")}</p>
        </>
      )}
    </div>
  );

  function NextTripCard({ trip }: { trip: team.TeamTrip }) {
    const w = when(trip, today);
    const step = nextStep(trip, bookings, itineraries!, today);
    const guide = tripGuide(trip, bookings);
    const status = tripStatus(trip, bookings, itineraries!);
    const on = w.kind === "on" && status === "confirmed"; // "on now" only once the trip is confirmed
    return (
      <section className={"nexttrip " + photoClass(regionOf(trip))} aria-labelledby="next-title">
        <div className="nexttrip-shade">
          {/* "next" only when it really is the soonest trip; a further-along later trip can be featured instead */}
          <p className="nexttrip-eyebrow">{t(on ? "home.onNowTitle" : nextTrip(planned, today)?.id === trip.id ? "home.nextTrip" : "home.yourTrip")}</p>
          <h2 id="next-title">{route(trip).join(" → ")}</h2>
          <p className="nexttrip-dates">📅 {dateRange(i18n.language, trip.start_date, trip.end_date)} · 🕘 {guideHours(trip) ? t("time.hours", { hours: guideHours(trip) }) : t("time.fullDay")}</p>
          <p className="nexttrip-badges">
            <span className="nexttrip-count">
              {on ? t("home.dayOf", { day: w.day, of: w.of })
                : w.kind === "on" || w.days === 0 ? t("home.today") : t("home.startsIn", { count: w.days })}
            </span>
            <span className={"tripstatus " + status}>{t(`home.status.${status}`)}</span>
          </p>
          {guide && (
            <p className="nexttrip-guide">
              <Avatar name={guide.guide_name} photo={guide.guide_photo} size="sm" />
              <span>{t("home.withGuide", { name: guide.guide_name })}</span>
            </p>
          )}
          <Link to={step.to} className="btn nexttrip-cta">
            {t(`home.step.${step.kind}`, { guide: "guide" in step ? step.guide : "" })}
          </Link>
        </div>
      </section>
    );
  }
}
