/**
 * Notifications without a server feed: each check compares the team API's bookings and itineraries with what the
 * app saw last time (kept on this device) and turns the differences into notices. Pure; tested in notify.test.ts.
 */
import type { TeamBooking, TeamItinerarySummary } from "./teamApi";

/** What is remembered about each booking and itinerary between checks. */
export type Snapshot = Record<string, string>; // "b12" -> "ACCEPTED|paid", "i7" -> "guide|tourist"

export type NoticeKind =
  | "accepted" | "declined" | "cancelled" | "planApproved" | "confirmed" // tourist
  | "newRequest" | "requestCancelled" | "bookingCancelled" | "paid" | "travellerApproved" | "guideConfirmed"; // guide

export interface Notice {
  id: string; // unique, so the same change is never added twice
  kind: NoticeKind;
  params: Record<string, string | number>; // for the translated text: name, city, dates, amount
  to: string; // where tapping it goes
  at: string; // ISO time it was noticed
  read: boolean;
}

export function snapshot(bookings: TeamBooking[], itineraries: TeamItinerarySummary[]): Snapshot {
  const s: Snapshot = {};
  for (const b of bookings) s[`b${b.id}`] = `${b.status}|${b.paid_at ? "paid" : ""}`;
  for (const i of itineraries) s[`i${i.id}`] = `${i.approved_by_guide ? "guide" : ""}|${i.approved_by_tourist ? "tourist" : ""}`;
  return s;
}

const CANCELLED = ["CANCELLED"];
const LIVE = ["ACCEPTED", "ITINERARY_DRAFT", "IN_REVIEW", "CONFIRMED", "COMPLETED"];

/** The notices for what changed between `prev` and now. With no `prev` (first check on this device), none. */
export function changes(
  prev: Snapshot | null, bookings: TeamBooking[], itineraries: TeamItinerarySummary[], role: "tourist" | "guide", now: string,
): Notice[] {
  if (!prev) return [];
  const out: Notice[] = [];
  const add = (kind: NoticeKind, key: string, params: Notice["params"], to: string) =>
    out.push({ id: `${kind}:${key}`, kind, params, to, at: now, read: false });

  for (const b of bookings) {
    const before = prev[`b${b.id}`];
    const [was, wasPaid] = before ? before.split("|") : [undefined, ""];
    const city = b.region.toLowerCase();
    if (role === "tourist") {
      const p = { name: b.guide.full_name, city };
      if (was === "REQUESTED" && LIVE.includes(b.status)) add("accepted", `b${b.id}`, p, `/pay/${b.id}`);
      if (was === "REQUESTED" && b.status === "DECLINED") add("declined", `b${b.id}`, p, `/t/${b.trip_id}`);
      if (was && LIVE.includes(was) && CANCELLED.includes(b.status)) add("cancelled", `b${b.id}`, p, `/t/${b.trip_id}`);
    } else {
      const p = { name: b.tourist.full_name, city, dates: `${b.start_date} – ${b.end_date}`, amount: b.total_price.toLocaleString() };
      if (!before && b.status === "REQUESTED") add("newRequest", `b${b.id}`, p, "/bookings?status=pending");
      if (was === "REQUESTED" && CANCELLED.includes(b.status)) add("requestCancelled", `b${b.id}`, p, "/bookings");
      if (was && LIVE.includes(was) && CANCELLED.includes(b.status)) add("bookingCancelled", `b${b.id}`, p, "/bookings");
      if (before && !wasPaid && b.paid_at) add("paid", `b${b.id}`, p, "/earnings");
    }
  }
  for (const i of itineraries) {
    const before = prev[`i${i.id}`];
    if (!before) continue; // a new itinerary comes with an accepted booking, which is already noticed
    const [byGuide, byTourist] = before.split("|").map(Boolean);
    const city = i.region.toLowerCase();
    const both = i.approved_by_guide && i.approved_by_tourist;
    if (both && !(byGuide && byTourist)) {
      add(role === "tourist" ? "confirmed" : "guideConfirmed", `i${i.id}`, { name: role === "tourist" ? i.guide_name : i.tourist_name, city }, `/trips/${i.id}`);
    } else if (role === "tourist" && i.approved_by_guide && !byGuide) {
      add("planApproved", `i${i.id}`, { name: i.guide_name, city }, `/trips/${i.id}`);
    } else if (role === "guide" && i.approved_by_tourist && !byTourist) {
      add("travellerApproved", `i${i.id}`, { name: i.tourist_name, city }, `/trips/${i.id}`);
    }
  }
  return out;
}

/** Newest first, no repeats, at most `max` kept. */
export function merge(old: Notice[], fresh: Notice[], max = 30): Notice[] {
  const seen = new Set<string>();
  return [...[...fresh].reverse(), ...old].filter((n) => (seen.has(n.id + n.at) ? false : (seen.add(n.id + n.at), true))).slice(0, max);
}
