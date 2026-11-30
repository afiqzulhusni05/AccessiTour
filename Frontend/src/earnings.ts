/** A guide's earnings: what has been paid, by the month the trip starts, and what is still to come. Tested in earnings.test.ts. */
import type { Booking } from "./types";

/** Bookings that bring the guide money: accepted (or finished) team bookings. Requests and cancelled ones don't count. */
const counts = (b: Booking) => Boolean(b.team) && (b.status === "accepted" || b.status === "completed");
const price = (b: Booking) => b.team?.total_price ?? 0;
const monthOf = (b: Booking) => (b.team?.start_date ?? b.trip.start_date).slice(0, 7); // "2026-12"

/** The `n` months up to and including today's, oldest first, as "YYYY-MM". */
export function lastMonths(today: string, n = 6): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(y, m - 1 - (n - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
}

/** Paid and awaiting-payment totals for each month (by the month the trip starts). */
export function monthlyTotals(bookings: Booking[], months: string[]) {
  return months.map((month) => {
    const mine = bookings.filter((b) => counts(b) && monthOf(b) === month);
    return {
      month,
      paid: mine.filter((b) => b.team!.paid_at).reduce((s, b) => s + price(b), 0),
      awaiting: mine.filter((b) => !b.team!.paid_at).reduce((s, b) => s + price(b), 0),
    };
  });
}

/** The headline numbers: paid this month, paid ever, and accepted trips not paid yet. */
export function earningsSummary(bookings: Booking[], today: string) {
  const month = today.slice(0, 7);
  const mine = bookings.filter(counts);
  const sum = (xs: Booking[]) => xs.reduce((s, b) => s + price(b), 0);
  return {
    thisMonth: sum(mine.filter((b) => b.team!.paid_at && monthOf(b) === month)),
    allTime: sum(mine.filter((b) => b.team!.paid_at)),
    awaiting: sum(mine.filter((b) => !b.team!.paid_at)),
    awaitingCount: mine.filter((b) => !b.team!.paid_at).length,
  };
}

/** The bookings behind one month's bar, earliest first. */
export const bookingsIn = (bookings: Booking[], month: string) =>
  bookings.filter((b) => counts(b) && monthOf(b) === month)
    .sort((a, b) => (a.team?.start_date ?? "").localeCompare(b.team?.start_date ?? ""));
