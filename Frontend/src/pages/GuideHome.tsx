import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { getGuideProfile, listBookings, listItineraries, teamToken } from "../api";
import * as team from "../teamApi";
import Avatar from "../Avatar";
import BookingList from "../BookingList";
import { useAuth } from "../AuthContext";
import { Loading, Panel } from "../Dash";
import TripList from "../TripList";
import { useLoad } from "../useLoad";
import { cityPhotoClass, featuredBooking, guideBookingStatus, guideStats, guideTasks, week, when } from "../home";
import type { Booking } from "../types";

/**
 * A guide's home: the next traveller up front (city photo, their face and needs, countdown, the next step), what
 * needs the guide, their week at a glance, this month's numbers, and their public profile.
 */
export default function GuideHome() {
  const { t, i18n } = useTranslation();
  const user = useAuth().user!;
  // the guide's free days, for the week strip; a guide without a profile or slots simply has none
  const freeDays = () => {
    const tok = teamToken();
    return tok ? team.getAvailability(tok).then((s) => s.map((x) => x.date)).catch(() => [] as string[]) : Promise.resolve([] as string[]);
  };
  const load = () => Promise.all([listItineraries(), getGuideProfile(), listBookings(), freeDays()]);
  const { data, setData, failed } = useLoad(load);
  if (!data) return <div className="page full"><Loading failed={failed} /></div>;

  const [trips, me, bookings, free] = data;
  const pending = bookings.filter((b) => b.status === "pending");
  const reload = () => load().then(setData).catch(() => {});
  const list = (xs: string[], ns: string) => xs.map((x) => t(`${ns}.${x}`)).join(", ") || "–";

  const today = new Date().toLocaleDateString("sv");
  const hour = new Date().getHours();
  const greeting = t(hour < 12 ? "home.morning" : hour < 18 ? "home.afternoon" : "home.evening", { name: user.display_name });
  const shortDate = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(i18n.language, { month: "short", day: "numeric" });
  // the booking furthest along (confirmed first, a request still to answer last), with a status badge
  const next = featuredBooking(bookings, today);
  const todo = guideTasks(bookings, trips, today);
  const days = week(bookings, free, today);
  const stats = guideStats(bookings, today);
  const firstName = (b: Booking) => b.owner_name.split(" ")[0];

  return (
    <div className="page full home">
      <h1>{greeting}</h1>

      {next && <NextTravellerCard b={next} />}

      <section className="needsyou" aria-labelledby="needs-title">
        <h2 id="needs-title">{t("home.needsYou")}</h2>
        {todo.length === 0 ? <p className="allset">✓ {t("home.allSet")}</p> : (
          <ul>
            {todo.slice(0, 5).map((x, i) => (
              <li key={i}>
                <span className="taskicon" aria-hidden="true">{x.kind === "answer" ? "📩" : "📝"}</span>
                <span className="tasktext">
                  {x.kind === "answer"
                    ? t("home.gtask.answer", { name: x.booking.owner_name, city: t(`region.${x.booking.trip.region}`), dates: `${shortDate(x.booking.trip.start_date)} – ${shortDate(x.booking.trip.end_date)}` })
                    : t("home.gtask.reviewPlan", { name: x.itinerary.owner_name, city: t(`region.${x.itinerary.region}`) })}
                </span>
                <Link to={x.to} className="btn small primary">{t(`home.gdo.${x.kind}`)}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="week-title">
        <div className="sectionhead">
          <h2 id="week-title">{t("home.week")}</h2>
          <Link to="/availability" className="btn small ghost">{t("home.editAvailability")}</Link>
        </div>
        <ol className="weekstrip">
          {days.map((d) => {
            const date = new Date(`${d.date}T00:00`);
            const state = d.booked ? "booked" : d.free ? "free" : "off";
            return (
              <li key={d.date} className={"weekday " + state + (d.date === today ? " today" : "")}>
                <span className="wd-name">{date.toLocaleDateString(i18n.language, { weekday: "short" })}</span>
                <span className="wd-num">{date.getDate()}</span>
                <span className="wd-what">
                  {d.booked ? <>{firstName(d.booked)}<small>{t(`region.${d.booked.trip.region}`)}</small></>
                    : t(d.free ? "home.free" : "home.notSet")}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="weeklegend muted">
          <span className="dot booked" aria-hidden="true" />{t("home.legendBooked")}
          <span className="dot free" aria-hidden="true" />{t("home.legendFree")}
          <span className="dot off" aria-hidden="true" />{t("home.legendOff")}
        </p>
      </section>

      <div className="statrow">
        <Link to="/earnings" className="stat">
          <span className="stat-value">₩{stats.earned.toLocaleString()}</span>
          <span className="stat-label">{t("home.earned")}</span>
        </Link>
        <Link to="/trips" className="stat">
          <span className="stat-value">{stats.guided}</span>
          <span className="stat-label">{t("home.guided", { count: stats.guided })}</span>
        </Link>
        <Link to="/bookings?status=pending" className="stat">
          <span className="stat-value">{pending.length}</span>
          <span className="stat-label">{t("booking.pending")}</span>
        </Link>
      </div>

      <div className="panels">
        {pending.length > 0 && (
          <Panel title={t("nav.requests")} more="/bookings" span>
            <BookingList bookings={pending} viewer="guide" onChange={reload} />
          </Panel>
        )}
        <Panel title={t("nav.trips")} more={trips.length > 5 ? "/trips" : undefined}>
          {trips.length === 0
            ? <p className="muted">{t("trips.emptyGuide")}</p>
            : <TripList trips={trips.slice(0, 5)} viewer="guide" />}
        </Panel>
        <Panel title={t("dash.yourProfile")} more="/profile" moreLabel={t("dash.editProfile")}>
          {!me ? <p className="muted">{t("dash.profileMissing")}</p> : (
            <Link to="/profile" className="blocklink" aria-label={t("dash.editProfile")}>
            <dl className="facts">
              <dt>{t("dash.cities")}</dt><dd>{list(me.regions, "region")}</dd>
              <dt>{t("dash.languages")}</dt><dd>{list(me.languages, "lang")}</dd>
              <dt>{t("dash.rate")}</dt><dd>₩{me.daily_rate.toLocaleString()}</dd>
              <dt>{t("dash.specialities")}</dt><dd>{list(me.interests, "interest")}</dd>
              <dt>{t("factor.accessibility")}</dt><dd>{list(me.access_tags, "tag")}</dd>
            </dl>
            </Link>
          )}
        </Panel>
      </div>
      <p className="footnote">{t("landing.credit")}</p>
    </div>
  );

  function NextTravellerCard({ b }: { b: Booking }) {
    const start = b.team?.start_date ?? b.trip.start_date, end = b.team?.end_date ?? b.trip.end_date;
    const w = when({ id: b.id, start_date: start, end_date: end, segments: [] }, today);
    const it = trips.find((x) => x.id === b.itinerary_id);
    const status = guideBookingStatus(b);
    const on = w.kind === "on" && status === "confirmed"; // "guiding now" only once the booking is confirmed
    const step = status === "request" ? "answer" : on ? "today" : it && !it.approved_by_guide ? "reviewPlan" : b.itinerary_id ? "openPlan" : "openBooking";
    const to = status === "request" ? "/bookings?status=pending" : b.itinerary_id ? `/trips/${b.itinerary_id}` : "/bookings";
    const needs = [(t(`mobility.${b.trip.mobility}`) as unknown as string[])[0], ...b.trip.languages.map((l) => t(`lang.${l}`))];
    return (
      <section className={"nexttrip " + cityPhotoClass(b.trip.region)} aria-labelledby="next-title">
        <div className="nexttrip-shade">
          <p className="nexttrip-eyebrow">{t(on ? "home.guidingNow" : status === "request" ? "home.newRequestTitle" : "home.nextTraveller")}</p>
          <h2 id="next-title">{t(`region.${b.trip.region}`)}</h2>
          <p className="nexttrip-dates">{shortDate(start)} – {shortDate(end)}{b.team?.hours ? ` · ${b.team.hours}` : ""}</p>
          <p className="nexttrip-badges">
            <span className="nexttrip-count">
              {on ? t("home.dayOf", { day: w.day, of: w.of }) : w.kind === "on" || w.days === 0 ? t("home.today") : t("home.startsIn", { count: w.days })}
            </span>
            <span className={"tripstatus " + status}>{t(`home.gstatus.${status}`)}</span>
          </p>
          <p className="nexttrip-guide">
            <Avatar name={b.owner_name} photo={b.owner_photo} size="sm" />
            <span>{b.owner_name}</span>
          </p>
          <p className="nexttrip-needs">{needs.map((n) => <span key={n}>{n}</span>)}</p>
          <Link to={to} className="btn nexttrip-cta">{t(`home.gstep.${step}`)}</Link>
        </div>
      </section>
    );
  }
}
