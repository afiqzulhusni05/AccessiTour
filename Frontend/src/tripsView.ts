/** "My trips": where each trip and each of its cities stands, and the one thing to do next. Tested in tripsView.test.ts. */
import { segmentCities } from "./multiCity";
import type { HomeTrip } from "./home";
import type { Booking, ItinerarySummary } from "./types";

const OPEN: Booking["status"][] = ["pending", "accepted", "completed"];

/** Where one city of a trip stands, from first step to last. */
export type Stage = "noGuide" | "turnedDown" | "waiting" | "pay" | "planning" | "review" | "waitingGuide" | "final";

export interface CityRow {
  segmentId: number;
  city: string; // city id (or area id, for a trip saved without its cities)
  start_date: string;
  end_date: string;
  stage: Stage;
  booking: Booking | null; // the open booking for this city, if any
  itinerary: ItinerarySummary | null;
  to: string; // where its button goes
}

/** Each city of a trip with its stage. A city shared between guides shows its first open booking. */
export function cityRows(trip: HomeTrip, bookings: Booking[], itineraries: ItinerarySummary[]): CityRow[] {
  const cities = segmentCities(trip);
  return trip.segments.map((s, i) => {
    const mine = bookings.filter((b) => b.team?.segment_id === s.id);
    const open = mine.filter((b) => OPEN.includes(b.status)).sort((a, b) => (a.team?.start_date ?? "").localeCompare(b.team?.start_date ?? ""))[0] ?? null;
    const it = open?.itinerary_id ? itineraries.find((x) => x.id === open.itinerary_id) ?? null : null;
    const row = { segmentId: s.id, city: cities[i], start_date: s.start_date, end_date: s.end_date, booking: open, itinerary: it };
    if (!open) return { ...row, stage: mine.length ? "turnedDown" : "noGuide", to: `/t/${trip.id}` } as CityRow;
    if (open.status === "pending") return { ...row, stage: "waiting", to: `/t/${trip.id}` } as CityRow;
    if (open.team && !open.team.paid_at) return { ...row, stage: "pay", to: `/pay/${open.id}` } as CityRow;
    const toPlan = it ? `/trips/${it.id}` : open.itinerary_id ? `/trips/${open.itinerary_id}` : `/t/${trip.id}`;
    if (!it) return { ...row, stage: "planning", to: toPlan } as CityRow;
    const stage: Stage = it.approved_by_tourist && it.approved_by_guide ? "final"
      : it.approved_by_guide ? "review" : it.approved_by_tourist ? "waitingGuide" : "planning";
    return { ...row, stage, to: toPlan } as CityRow;
  });
}

/** Stages where the tourist has something to do. */
export const NEEDS_TOURIST: Stage[] = ["noGuide", "turnedDown", "pay", "review"];

/** Trips split into happening now, upcoming (soonest first) and past (latest first). */
export function groupTrips<T extends HomeTrip>(trips: T[], today: string) {
  const byStart = [...trips].sort((a, b) => a.start_date.localeCompare(b.start_date));
  return {
    now: byStart.filter((x) => x.start_date <= today && x.end_date >= today),
    upcoming: byStart.filter((x) => x.start_date > today),
    past: byStart.filter((x) => x.end_date < today).reverse(),
  };
}

/** A guide's itineraries, split into: waiting for the guide's approval, others still to come, and past. */
export function groupGuideTrips(itineraries: ItinerarySummary[], today: string) {
  const byStart = [...itineraries].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const live = byStart.filter((x) => x.end_date >= today);
  return {
    review: live.filter((x) => !x.approved_by_guide),
    upcoming: live.filter((x) => x.approved_by_guide),
    past: byStart.filter((x) => x.end_date < today).reverse(),
  };
}
