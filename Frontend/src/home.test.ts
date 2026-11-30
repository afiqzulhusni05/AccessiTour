import { describe, expect, it } from "vitest";
import { confirmedTrips, featuredBooking, featuredTrip, guideBookingStatus, tripStatus, guideStats, guideTasks, nextBooking, nextStep, nextTrip, tasks, week, when, type HomeTrip } from "./home";
import type { Booking, ItinerarySummary } from "./types";

const trip = (id: number, start: string, end: string, regions = ["SEOUL"]): HomeTrip => ({
  id, start_date: start, end_date: end,
  segments: regions.map((region, i) => ({ id: id * 10 + i, region, start_date: start, end_date: end })),
});
const booking = (id: number, tripId: number, segmentId: number, status: Booking["status"], paid = false): Booking => ({
  id, status, owner_name: "T", guide_id: 1, guide_name: "Guide " + id, guide_name_ko: "", score: null, created_at: "", itinerary_id: null,
  trip: { region: "seoul" } as Booking["trip"],
  team: { trip_id: tripId, segment_id: segmentId, total_price: 1, start_date: "2026-12-10", end_date: "2026-12-12", status: "", hours: null, paid_at: paid ? "x" : null },
});
const itin = (id: number, tripId: number, byGuide: boolean, byTourist: boolean): ItinerarySummary => ({
  id, plan_id: null, trip_id: tripId, guide_name: "G", guide_name_ko: "", owner_name: "T", region: "seoul",
  start_date: "2026-12-10", end_date: "2026-12-12", stops: 3, approved_by_guide: byGuide, approved_by_tourist: byTourist,
});
const TODAY = "2026-12-01";

describe("nextTrip / when", () => {
  it("picks the trip on now, else the soonest one to come, skipping finished trips", () => {
    const trips = [trip(1, "2026-11-01", "2026-11-05"), trip(2, "2026-12-20", "2026-12-22"), trip(3, "2026-12-10", "2026-12-12")];
    expect(nextTrip(trips, TODAY)?.id).toBe(3);
    expect(nextTrip([trip(1, "2026-11-01", "2026-11-05")], TODAY)).toBeNull();
  });
  it("counts days to go, or the day of the trip", () => {
    expect(when(trip(1, "2026-12-06", "2026-12-08"), TODAY)).toEqual({ kind: "soon", days: 5 });
    expect(when(trip(1, "2026-11-30", "2026-12-02"), TODAY)).toEqual({ kind: "on", day: 2, of: 3 });
  });
});

describe("tasks", () => {
  it("lists paying, then reviewing, then choosing a guide", () => {
    const trips = [trip(1, "2026-12-10", "2026-12-12", ["SEOUL", "JEJU"])];
    const out = tasks(trips, [booking(5, 1, 10, "accepted")], [itin(7, 1, true, false)], TODAY);
    expect(out.map((x) => x.kind)).toEqual(["pay", "review", "chooseGuide"]);
    expect(out[2]).toMatchObject({ city: "jeju", to: "/t/1" });
  });
  it("leaves out paid bookings, itineraries the guide hasn't finished, and finished trips", () => {
    const trips = [trip(1, "2026-11-01", "2026-11-03")];
    expect(tasks(trips, [booking(5, 1, 10, "accepted", true)], [itin(7, 1, false, false)], TODAY)).toEqual([]);
  });
});

describe("nextStep", () => {
  const t1 = trip(1, "2026-12-10", "2026-12-12");
  it("asks to choose a guide, then waits, then asks to pay, then to review", () => {
    expect(nextStep(t1, [], [], TODAY).kind).toBe("chooseGuide");
    expect(nextStep(t1, [booking(5, 1, 10, "pending")], [], TODAY)).toMatchObject({ kind: "waiting", guide: "Guide 5" });
    expect(nextStep(t1, [booking(5, 1, 10, "accepted")], [], TODAY)).toMatchObject({ kind: "pay", to: "/pay/5" });
    expect(nextStep(t1, [booking(5, 1, 10, "accepted", true)], [itin(7, 1, true, false)], TODAY)).toMatchObject({ kind: "review", to: "/trips/7" });
  });
  it("says where the whole trip stands, and only opens today's plan once it is confirmed", () => {
    expect(tripStatus(t1, [], [])).toBe("needsGuide");
    expect(tripStatus(t1, [booking(5, 1, 10, "pending")], [])).toBe("awaitingGuide");
    expect(tripStatus(t1, [booking(5, 1, 10, "accepted")], [])).toBe("awaitingPayment");
    expect(tripStatus(t1, [{ ...booking(5, 1, 10, "accepted", true), itinerary_id: 7 }], [itin(7, 1, true, false)])).toBe("awaitingConfirmation");
    expect(nextStep(t1, [], [], "2026-12-11").kind).toBe("chooseGuide"); // on now, but no guide yet
  });
  it("opens today's plan while the trip is on", () => {
    const paid = { ...booking(5, 1, 10, "accepted", true), itinerary_id: 7 };
    expect(tripStatus(t1, [paid], [itin(7, 1, true, true)])).toBe("confirmed");
    expect(nextStep(t1, [paid], [itin(7, 1, true, true)], "2026-12-11")).toEqual({ kind: "today", to: "/trips/7" });
  });
});

describe("guide home", () => {
  const b = (id: number, status: Booking["status"], start: string, end: string, paid = false): Booking => ({
    ...booking(id, 1, 10, status, paid), team: { trip_id: 1, segment_id: 10, total_price: 100000, start_date: start, end_date: end, status: "", hours: null, paid_at: paid ? "x" : null },
  });
  it("finds the next confirmed booking, skipping requests, finished ones and ones not confirmed yet", () => {
    const conf = (x: Booking): Booking => ({ ...x, team: { ...x.team!, status: "CONFIRMED" } });
    const list = [conf(b(1, "pending", "2026-12-02", "2026-12-03")), conf(b(2, "accepted", "2026-12-20", "2026-12-21")),
      b(5, "accepted", "2026-12-04", "2026-12-04"), // accepted, itinerary not agreed yet
      conf(b(3, "accepted", "2026-12-05", "2026-12-06")), conf(b(4, "accepted", "2026-11-01", "2026-11-02"))];
    expect(nextBooking(list, TODAY)?.id).toBe(3);
  });
  it("lists requests to answer before itineraries to approve", () => {
    expect(guideTasks([b(1, "pending", "2026-12-02", "2026-12-03")], [itin(7, 1, false, true)], TODAY).map((x) => x.kind)).toEqual(["answer", "reviewPlan"]);
  });
  it("marks each of the next 7 days as booked, free or neither", () => {
    const days = week([b(3, "accepted", "2026-12-02", "2026-12-03")], ["2026-12-01", "2026-12-05"], TODAY);
    expect(days.map((d) => (d.booked ? "B" : d.free ? "F" : "-")).join("")).toBe("FBB-F--");
  });
  it("adds up paid fees for this month and counts completed trips", () => {
    expect(guideStats([b(1, "accepted", "2026-12-10", "2026-12-11", true), b(2, "completed", "2026-11-10", "2026-11-11", true), b(3, "accepted", "2026-12-12", "2026-12-13")], TODAY))
      .toEqual({ earned: 100000, guided: 1 });
  });
});

describe("confirmedTrips", () => {
  it("keeps only trips whose every city has a final itinerary", () => {
    const t2 = trip(2, "2026-12-10", "2026-12-12", ["SEOUL", "JEJU"]); // segments 20, 21
    const t3 = trip(3, "2026-12-20", "2026-12-22");                    // segment 30
    const bk = (id: number, tripId: number, seg: number, it: number): Booking => ({ ...booking(id, tripId, seg, "accepted", true), itinerary_id: it });
    const its = [itin(70, 2, true, true), itin(71, 2, true, false), itin(72, 3, true, true)];
    expect(confirmedTrips([t2, t3], [bk(1, 2, 20, 70), bk(2, 2, 21, 71), bk(3, 3, 30, 72)], its).map((x) => x.id)).toEqual([3]);
    expect(confirmedTrips([t2], [bk(1, 2, 20, 70)], its)).toEqual([]); // Jeju has no guide yet
  });
});

describe("tasks and paying first", () => {
  it("asks to pay, not to review, while the booking with that itinerary is unpaid", () => {
    const unpaid = { ...booking(5, 1, 10, "accepted"), itinerary_id: 7 };
    expect(tasks([], [unpaid], [itin(7, 1, true, false)], TODAY).map((x) => x.kind)).toEqual(["pay"]);
  });
});

describe("featuredTrip", () => {
  it("prefers the trip furthest along over the soonest one, and the soonest among equals", () => {
    const soonNoGuide = trip(1, "2026-12-02", "2026-12-03");             // segment 10, nobody booked
    const laterAccepted = trip(2, "2026-12-20", "2026-12-21");           // segment 20, accepted, unpaid
    const laterPending = trip(3, "2026-12-10", "2026-12-11");            // segment 30, request sent
    const past = trip(4, "2026-11-01", "2026-11-02");
    const bks = [booking(5, 2, 20, "accepted"), booking(6, 3, 30, "pending")];
    expect(featuredTrip([soonNoGuide, laterAccepted, laterPending, past], bks, [], TODAY)?.id).toBe(2);
    expect(featuredTrip([soonNoGuide, trip(9, "2026-12-01", "2026-12-01")], [], [], TODAY)?.id).toBe(9);
    expect(featuredTrip([past], [], [], TODAY)).toBeNull();
  });
});

describe("featuredBooking (guide)", () => {
  const g = (id: number, status: Booking["status"], start: string, opts: { paid?: boolean; confirmed?: boolean } = {}): Booking => {
    const x = booking(id, 1, 10, status, opts.paid);
    return { ...x, team: { ...x.team!, start_date: start, end_date: start, status: opts.confirmed ? "CONFIRMED" : status === "pending" ? "REQUESTED" : "ACCEPTED" } };
  };
  it("shows a booking even before it is confirmed, preferring the one furthest along", () => {
    const req = g(1, "pending", "2026-12-02"), unpaid = g(2, "accepted", "2026-12-03"), agreeing = g(3, "accepted", "2026-12-20", { paid: true });
    expect([req, unpaid, agreeing].map(guideBookingStatus)).toEqual(["request", "awaitingPayment", "awaitingConfirmation"]);
    expect(featuredBooking([req, unpaid], TODAY)?.id).toBe(2);
    expect(featuredBooking([req, unpaid, agreeing], TODAY)?.id).toBe(3);
    expect(featuredBooking([agreeing, g(4, "accepted", "2026-12-25", { paid: true, confirmed: true })], TODAY)?.id).toBe(4);
    expect(featuredBooking([req], TODAY)?.id).toBe(1); // only a request: still worth the big card
  });
});
