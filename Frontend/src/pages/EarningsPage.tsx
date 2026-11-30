import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { listBookings } from "../api";
import Avatar from "../Avatar";
import { Loading } from "../Dash";
import { useLoad } from "../useLoad";
import { bookingsIn, earningsSummary, lastMonths, monthlyTotals } from "../earnings";

const won = (n: number) => `₩${n.toLocaleString()}`;

/**
 * A guide's earnings: paid this month, paid ever and still to be paid; the last six months as bars (paid, and
 * awaiting payment on top); and the bookings behind the month picked. Amounts are counted by the month the trip
 * starts, from the team API's bookings (accepted or finished ones; requests and cancelled ones don't count).
 */
export default function EarningsPage() {
  const { t, i18n } = useTranslation();
  const { data: bookings, failed } = useLoad(listBookings);
  const today = new Date().toLocaleDateString("sv");
  const [picked, setPicked] = useState(today.slice(0, 7));

  if (!bookings) return <div className="page"><h1>{t("earn.title")}</h1><Loading failed={failed} /></div>;

  const months = lastMonths(today, 6);
  const totals = monthlyTotals(bookings, months);
  const sum = earningsSummary(bookings, today);
  const top = Math.max(1, ...totals.map((m) => m.paid + m.awaiting));
  const label = (month: string, style: "short" | "long") =>
    new Date(`${month}-01T00:00`).toLocaleDateString(i18n.language, style === "short" ? { month: "short" } : { month: "long", year: "numeric" });
  const shortDate = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(i18n.language, { month: "short", day: "numeric" });
  const shown = totals.find((m) => m.month === picked) ?? { month: picked, paid: 0, awaiting: 0 };
  const list = bookingsIn(bookings, picked);

  return (
    <div className="page earnings">
      <Link to="/" className="backlink">← {t("earn.back")}</Link>
      <h1>{t("earn.title")}</h1>
      <p className="muted">{t("earn.intro")}</p>

      <div className="statrow">
        <div className="stat"><span className="stat-value">{won(sum.thisMonth)}</span><span className="stat-label">{t("earn.thisMonth")}</span></div>
        <div className="stat"><span className="stat-value">{won(sum.allTime)}</span><span className="stat-label">{t("earn.allTime")}</span></div>
        <div className="stat"><span className="stat-value">{won(sum.awaiting)}</span><span className="stat-label">{t("earn.awaiting", { count: sum.awaitingCount })}</span></div>
      </div>

      <section aria-labelledby="chart-title">
        <h2 id="chart-title">{t("earn.chartTitle")}</h2>
        <p className="earn-legend">
          <span><i className="swatch paid" aria-hidden="true" />{t("earn.paid")}</span>
          <span><i className="swatch awaiting" aria-hidden="true" />{t("earn.awaitingShort")}</span>
        </p>
        <div className="earnchart" role="group" aria-label={t("earn.chartTitle")}>
          {totals.map((m) => {
            const total = m.paid + m.awaiting;
            const tip = `${label(m.month, "long")}: ${t("earn.paid")} ${won(m.paid)} · ${t("earn.awaitingShort")} ${won(m.awaiting)}`;
            return (
              <button key={m.month} type="button" className={"earnbar" + (m.month === picked ? " picked" : "")}
                aria-pressed={m.month === picked} aria-label={tip} onClick={() => setPicked(m.month)}>
                <span className="earnbar-tip" aria-hidden="true">{tip}</span>
                <span className="earnbar-value" aria-hidden="true">{m.month === picked && total > 0 ? won(total) : ""}</span>
                <span className="earnbar-track" aria-hidden="true">
                  {m.awaiting > 0 && <span className="seg awaiting" style={{ height: `${(m.awaiting / top) * 100}%` }} />}
                  {m.paid > 0 && <span className="seg paid" style={{ height: `${(m.paid / top) * 100}%` }} />}
                </span>
                <span className="earnbar-label">{label(m.month, "short")}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="month-title">
        <h2 id="month-title">{label(picked, "long")}</h2>
        <p className="muted">{t("earn.monthLine", { paid: won(shown.paid), awaiting: won(shown.awaiting) })}</p>
        {list.length === 0 ? <p className="muted">{t("earn.none")}</p> : (
          <ul className="earnlist">
            {list.map((b) => (
              <li key={b.id}>
                <Avatar name={b.owner_name} photo={b.owner_photo} size="md" />
                <span className="earnlist-who">
                  <strong>{b.owner_name}</strong>
                  <small>{t(`region.${b.trip.region}`)} · {shortDate(b.team!.start_date)} – {shortDate(b.team!.end_date)}{b.team!.hours ? ` · ${b.team!.hours}` : ""}</small>
                </span>
                <span className="earnlist-amount">
                  <strong>{won(b.team!.total_price)}</strong>
                  <span className={"earnbadge " + (b.team!.paid_at ? "paid" : "awaiting")}>{b.team!.paid_at ? `✓ ${t("earn.paid")}` : t("earn.awaitingShort")}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="footnote">{t("earn.note")}</p>
    </div>
  );
}
