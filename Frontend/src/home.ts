/** What the tourist home page shows: the next trip and what needs the tourist now. Pure functions, tested in home.test.ts. */
import type { Booking, ItinerarySummary } from "./types";

/** The parts of a team trip the home page uses. */
export interface HomeTrip {
  id: number;
  start_date: string;
  end_date: string;
  segments: { id: number; region: string; start_date: string; end_date: string }[];
}

const OPEN: Booking["status"][] = ["pending", "accepted", "completed"];
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** The trip happening now, or else the soonest one still to come; null when every trip is over. */
export function nextTrip<T extends HomeTrip>(trips: T[], today: string): T | null {
  const live = trips.filter((x) => x.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date));
  return live[0] ?? null;
}

/** Where the trip stands in time: days to go, or which day of the trip today is. */
export type When = { kind: "soon"; days: number } | { kind: "on"; day: number; of: number };
export function when(trip: HomeTrip, today: string): When {
  if (today < trip.start_date) return { kind: "soon", days: daysBetween(today, trip.start_date) };
  return { kind: "on", day: daysBetween(trip.start_date, today) + 1, of: daysBetween(trip.start_date, trip.end_date) + 1 };
}

/** One thing the tourist should do, with where to do it. `city` is a region id for the label. */
export type Task =
  | { kind: "pay"; booking: Booking; city: string; to: string }
  | { kind: "review"; itinerary: ItinerarySummary; city: string; to: string }
  | { kind: "chooseGuide"; tripId: number; city: string; to: string };

/**
 * What needs the tourist, most urgent first: paying an accepted guide, approving an itinerary the guide has
 * finished, then choosing a guide for a city still without one (trips not yet over only).
 */
export function tasks(trips: HomeTrip[], bookings: Booking[], itineraries: ItinerarySummary[], today: string): Task[] {
  const out: Task[] = [];
  for (const b of bookings) {
    if (b.team && !b.team.paid_at && (b.status === "accepted" || b.status === "completed") && b.team.end_date >= today)
      out.push({ kind: "pay", booking: b, city: b.trip.region, to: `/pay/${b.id}` });
  }
  for (const it of itineraries) {
    if (it.approved_by_guide && !it.approved_by_tourist && it.end_date >= today)
      out.push({ kind: "review", itinerary: it, city: it.region, to: `/trips/${it.id}` });
  }
  for (const trip of trips) {
    if (trip.end_date < today) continue;
    for (const s of trip.segments) {
      const taken = bookings.some((b) => b.team?.segment_id === s.id && OPEN.includes(b.status));
      if (!taken && s.end_date >= today) out.push({ kind: "chooseGuide", tripId: trip.id, city: s.region.toLowerCase(), to: `/t/${trip.id}` });
    }
  }
  return out;
}

/** The main thing to do for the next trip, for the big button on its card. */
export type NextStep =
  | { kind: "today"; to: string }
  | { kind: "pay"; to: string; guide: string }
  | { kind: "review"; to: string }
  | { kind: "waiting"; to: string; guide: string }
  | { kind: "chooseGuide"; to: string }
  | { kind: "open"; to: string };
export function nextStep(trip: HomeTrip, bookings: Booking[], itineraries: ItinerarySummary[], today: string): NextStep {
  const mine = bookings.filter((b) => b.team?.trip_id === trip.id && OPEN.includes(b.status));
  const its = itineraries.filter((x) => x.trip_id === trip.id);
  const now = when(trip, today);
  if (now.kind === "on") {
    const it = its.find((x) => x.start_date <= today && x.end_date >= today) ?? its[0];
    return { kind: "today", to: it ? `/trips/${it.id}` : `/t/${trip.id}` };
  }
  const unpaid = mine.find((b) => b.team && !b.team.paid_at && b.status === "accepted");
  if (unpaid) return { kind: "pay", to: `/pay/${unpaid.id}`, guide: unpaid.guide_name };
  const review = its.find((x) => x.approved_by_guide && !x.approved_by_tourist);
  if (review) return { kind: "review", to: `/trips/${review.id}` };
  if (trip.segments.some((s) => !mine.some((b) => b.team?.segment_id === s.id))) return { kind: "chooseGuide", to: `/t/${trip.id}` };
  const pending = mine.find((b) => b.status === "pending");
  if (pending) return { kind: "waiting", to: `/t/${trip.id}`, guide: pending.guide_name };
  return { kind: "open", to: its[0] ? `/trips/${its[0].id}` : `/t/${trip.id}` };
}

/** The guide for the next trip's first booked city, for the face on its card. */
export const tripGuide = (trip: HomeTrip, bookings: Booking[]) =>
  bookings.filter((b) => b.team?.trip_id === trip.id && OPEN.includes(b.status))
    .sort((a, b) => a.team!.start_date.localeCompare(b.team!.start_date))[0] ?? null;
