import { describe, expect, it } from "vitest";
import { cityRows, groupGuideTrips, groupTrips } from "./tripsView";
import type { HomeTrip } from "./home";
import type { Booking, ItinerarySummary } from "./types";

const trip: HomeTrip = { id: 1, start_date: "2026-12-10", end_date: "2026-12-15", title: "cities:gyeongju,seoul,busan,jeju,incheon,daegu",
  segments: [11, 12, 13, 14, 15, 16].map((id, i) => ({ id, region: ["GYEONGBUK", "SEOUL", "BUSAN", "JEJU", "INCHEON", "DAEGU"][i], start_date: "2026-12-10", end_date: "2026-12-10" })) };
const b = (id: number, seg: number, status: Booking["status"], paid = false, itinerary: number | null = null): Booking => ({
  id, status, owner_name: "T", guide_id: 1, guide_name: "G", guide_name_ko: "", score: null, created_at: "", itinerary_id: itinerary,
  trip: { region: "seoul" } as Booking["trip"],
  team: { trip_id: 1, segment_id: seg, total_price: 1, start_date: "2026-12-10", end_date: "2026-12-10", status: "", hours: null, paid_at: paid ? "x" : null },
});
const itin = (id: number, byGuide: boolean, byTourist: boolean): ItinerarySummary => ({
  id, plan_id: null, trip_id: 1, guide_name: "G", guide_name_ko: "", owner_name: "T", region: "seoul", start_date: "2026-12-10", end_date: "2026-12-10", stops: 4, approved_by_guide: byGuide, approved_by_tourist: byTourist,
});

describe("cityRows", () => {
  it("gives each city its stage, its chosen city name and the right button", () => {
    const rows = cityRows(trip, [
      b(1, 12, "pending"), b(2, 13, "accepted"), b(3, 14, "accepted", true, 70), b(4, 15, "accepted", true, 71), b(5, 16, "declined"),
    ], [itin(70, true, false), itin(71, true, true)]);
    expect(rows.map((r) => [r.city, r.stage, r.to])).toEqual([
      ["gyeongju", "noGuide", "/t/1"], ["seoul", "waiting", "/t/1"], ["busan", "pay", "/pay/2"],
      ["jeju", "review", "/trips/70"], ["incheon", "final", "/trips/71"], ["daegu", "turnedDown", "/t/1"],
    ]);
  });
});

describe("grouping", () => {
  const t = (id: number, s: string, e: string): HomeTrip => ({ id, start_date: s, end_date: e, segments: [] });
  it("splits trips into now, upcoming (soonest first) and past (latest first)", () => {
    const g = groupTrips([t(1, "2026-10-01", "2026-10-03"), t(2, "2026-12-20", "2026-12-22"), t(3, "2026-11-30", "2026-12-02"), t(4, "2026-12-05", "2026-12-06"), t(5, "2026-11-01", "2026-11-02")], "2026-12-01");
    expect([g.now, g.upcoming, g.past].map((xs) => xs.map((x) => x.id))).toEqual([[3], [4, 2], [5, 1]]);
  });
  it("puts a guide's itineraries waiting for their approval first", () => {
    const g = groupGuideTrips([itin(1, false, true), itin(2, true, false), { ...itin(3, true, true), end_date: "2026-11-01" }], "2026-12-01");
    expect([g.review, g.upcoming, g.past].map((xs) => xs.map((x) => x.id))).toEqual([[1], [2], [3]]);
  });
});
