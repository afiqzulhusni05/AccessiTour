/** What the tourist home page shows: the next trip and what needs the tourist now. Pure functions, tested in home.test.ts. */
import { segmentCities } from "./multiCity";
import { cityRows } from "./tripsView";
import type { Booking, ItinerarySummary } from "./types";

const PHOTO_CITIES = ["seoul", "busan", "jeju"]; // cities with a photo in public/landing
/** Classes for a city's photo background (a plain crimson gradient for a city without a photo). */
export const cityPhotoClass = (city: string) => "cityphoto " + (PHOTO_CITIES.includes(city) ? `city-${city}` : "city-other");

/** The parts of a team trip the home page uses. */
export interface HomeTrip {
  id: number;
  title?: string | null; // may carry the chosen cities (see segmentCities)
  start_date: string;
  end_date: string;
  segments: { id: number; region: string; start_date: string; end_date: string }[];
}

const OPEN: Booking["status"][] = ["pending", "accepted", "completed"];
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/**
 * Trips that are confirmed: every city has a guide and an itinerary both sides approved (which, since the tourist
 * pays before approving, also means paid). Only these go in the big "next trip" card on the home page.
 */
export function confirmedTrips<T extends HomeTrip>(trips: T[], bookings: Booking[], itineraries: ItinerarySummary[]): T[] {
  return trips.filter((x) => x.segments.length > 0 && cityRows(x, bookings, itineraries).every((r) => r.stage === "final"));
}

/** Where a whole trip stands: the furthest-behind of its cities decides. */
export type TripStatus = "needsGuide" | "awaitingGuide" | "awaitingPayment" | "awaitingConfirmation" | "confirmed";
export function tripStatus(trip: HomeTrip, bookings: Booking[], itineraries: ItinerarySummary[]): TripStatus {
  const stages = cityRows(trip, bookings, itineraries).map((r) => r.stage);
  if (stages.length === 0 || stages.some((s) => s === "noGuide" || s === "turnedDown")) return "needsGuide";
  if (stages.includes("waiting")) return "awaitingGuide";
  if (stages.includes("pay")) return "awaitingPayment";
  if (stages.some((s) => s !== "final")) return "awaitingConfirmation";
  return "confirmed";
}

const PROGRESS: TripStatus[] = ["confirmed", "awaitingConfirmation", "awaitingPayment", "awaitingGuide", "needsGuide"];

/**
 * The trip for the big card: of the trips not over yet, the one furthest along (confirmed first, then awaiting
 * confirmation, payment, a guide's reply, and last a trip still needing a guide); among equals, the soonest.
 */
export function featuredTrip<T extends HomeTrip>(trips: T[], bookings: Booking[], itineraries: ItinerarySummary[], today: string): T | null {
  const rank = (x: T) => PROGRESS.indexOf(tripStatus(x, bookings, itineraries));
  return trips.filter((x) => x.end_date >= today)
    .sort((a, b) => rank(a) - rank(b) || a.start_date.localeCompare(b.start_date))[0] ?? null;
}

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
    // an unpaid booking shows "Pay" instead: the tourist pays before approving
    const unpaid = bookings.some((b) => b.itinerary_id === it.id && b.team && !b.team.paid_at);
    if (it.approved_by_guide && !it.approved_by_tourist && !unpaid && it.end_date >= today)
      out.push({ kind: "review", itinerary: it, city: it.region, to: `/trips/${it.id}` });
  }
  for (const trip of trips) {
    if (trip.end_date < today) continue;
    const cities = segmentCities(trip);
    trip.segments.forEach((s, i) => {
      const taken = bookings.some((b) => b.team?.segment_id === s.id && OPEN.includes(b.status));
      if (!taken && s.end_date >= today) out.push({ kind: "chooseGuide", tripId: trip.id, city: cities[i], to: `/t/${trip.id}` });
    });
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
  // "today's plan" only for a confirmed trip; one not confirmed yet still shows what it is waiting for
  if (now.kind === "on" && tripStatus(trip, bookings, itineraries) === "confirmed") {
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

// ---------- the guide's home

/** A booking both sides confirmed (itinerary approved by both, and so paid): the team API marks it CONFIRMED. */
const confirmedBooking = (b: Booking) => (b.team ? b.team.status === "CONFIRMED" || b.team.status === "COMPLETED" : b.status === "accepted");

/** Where one of the guide's bookings stands, for the badge on their home page's big card. */
export type GuideBookingStatus = "request" | "awaitingPayment" | "awaitingConfirmation" | "confirmed";
export function guideBookingStatus(b: Booking): GuideBookingStatus {
  if (b.status === "pending") return "request";
  if (confirmedBooking(b)) return "confirmed";
  if (b.team && !b.team.paid_at) return "awaitingPayment";
  return "awaitingConfirmation";
}

const GUIDE_PROGRESS: GuideBookingStatus[] = ["confirmed", "awaitingConfirmation", "awaitingPayment", "request"];

/**
 * The booking for the guide's big card: of those not over yet (requests included), the one furthest along
 * (confirmed first, a request still to answer last); among equals, the soonest.
 */
export function featuredBooking(bookings: Booking[], today: string): Booking | null {
  const rank = (b: Booking) => GUIDE_PROGRESS.indexOf(guideBookingStatus(b));
  const start = (b: Booking) => b.team?.start_date ?? b.trip.start_date;
  return bookings
    .filter((b) => (b.status === "pending" || b.status === "accepted" || b.status === "completed") && (b.team?.end_date ?? b.trip.end_date) >= today)
    .sort((a, b) => rank(a) - rank(b) || start(a).localeCompare(start(b)))[0] ?? null;
}

/** The guide's confirmed booking happening now, or else the soonest confirmed one still to come. */
export function nextBooking(bookings: Booking[], today: string): Booking | null {
  const live = bookings
    .filter((b) => (b.status === "accepted" || b.status === "completed") && confirmedBooking(b) && (b.team?.end_date ?? b.trip.end_date) >= today)
    .sort((a, b) => (a.team?.start_date ?? a.trip.start_date).localeCompare(b.team?.start_date ?? b.trip.start_date));
  return live[0] ?? null;
}

/** What needs the guide, most urgent first: answering requests, then itineraries waiting for their approval. */
export type GuideTask =
  | { kind: "answer"; booking: Booking; to: string }
  | { kind: "reviewPlan"; itinerary: ItinerarySummary; to: string };
export function guideTasks(bookings: Booking[], itineraries: ItinerarySummary[], today: string): GuideTask[] {
  const answer = bookings.filter((b) => b.status === "pending" && (b.team?.end_date ?? b.trip.end_date) >= today)
    .map((b): GuideTask => ({ kind: "answer", booking: b, to: "/bookings?status=pending" }));
  const review = itineraries.filter((x) => !x.approved_by_guide && x.end_date >= today)
    .map((x): GuideTask => ({ kind: "reviewPlan", itinerary: x, to: `/trips/${x.id}` }));
  return [...answer, ...review];
}

/** The next 7 days for the guide: booked (with whom and where), free (marked available), or neither. */
export type WeekDay = { date: string; booked: Booking | null; free: boolean };
export function week(bookings: Booking[], freeDays: string[], today: string): WeekDay[] {
  const free = new Set(freeDays);
  const out: WeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(`${today}T00:00`);
    d.setDate(d.getDate() + i);
    const date = d.toLocaleDateString("sv");
    const booked = bookings.find((b) => (b.status === "accepted" || b.status === "completed")
      && (b.team?.start_date ?? b.trip.start_date) <= date && (b.team?.end_date ?? b.trip.end_date) >= date) ?? null;
    out.push({ date, booked, free: free.has(date) });
  }
  return out;
}

/** Paid guide fees for trips starting this month, and trips guided so far (completed). */
export function guideStats(bookings: Booking[], today: string) {
  const month = today.slice(0, 7);
  const earned = bookings.filter((b) => b.team?.paid_at && b.team.start_date.slice(0, 7) === month)
    .reduce((sum, b) => sum + (b.team?.total_price ?? 0), 0);
  return { earned, guided: bookings.filter((b) => b.status === "completed").length };
}
