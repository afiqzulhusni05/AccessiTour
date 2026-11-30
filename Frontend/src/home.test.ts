import { describe, expect, it } from "vitest";
import { nextStep, nextTrip, tasks, when, type HomeTrip } from "./home";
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
  it("opens today's plan while the trip is on", () => {
    expect(nextStep(t1, [booking(5, 1, 10, "accepted", true)], [itin(7, 1, true, true)], "2026-12-11")).toEqual({ kind: "today", to: "/trips/7" });
  });
});
