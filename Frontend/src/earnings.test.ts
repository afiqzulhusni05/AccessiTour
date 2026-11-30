import { describe, expect, it } from "vitest";
import { bookingsIn, earningsSummary, lastMonths, monthlyTotals } from "./earnings";
import type { Booking } from "./types";

const b = (id: number, status: Booking["status"], start: string, price: number, paid: boolean): Booking => ({
  id, status, owner_name: "T", guide_id: 1, guide_name: "G", guide_name_ko: "", score: null, created_at: "", itinerary_id: null,
  trip: { region: "seoul", start_date: start } as Booking["trip"],
  team: { trip_id: 1, segment_id: 1, total_price: price, start_date: start, end_date: start, status: "", hours: null, paid_at: paid ? "x" : null },
});
const list = [
  b(1, "accepted", "2026-12-05", 300000, true),
  b(2, "completed", "2026-11-10", 200000, true),
  b(3, "accepted", "2026-12-20", 150000, false),
  b(4, "pending", "2026-12-07", 999000, false),   // a request: not earnings
  b(5, "cancelled", "2026-12-08", 999000, true),  // cancelled: not earnings
];

describe("earnings", () => {
  it("lists the last months, oldest first, across a year change", () => {
    expect(lastMonths("2027-02-14", 4)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
  it("adds up paid and awaiting amounts per month, leaving out requests and cancelled bookings", () => {
    expect(monthlyTotals(list, ["2026-11", "2026-12"])).toEqual([
      { month: "2026-11", paid: 200000, awaiting: 0 },
      { month: "2026-12", paid: 300000, awaiting: 150000 },
    ]);
  });
  it("gives this month, all time and what is still to be paid", () => {
    expect(earningsSummary(list, "2026-12-01")).toEqual({ thisMonth: 300000, allTime: 500000, awaiting: 150000, awaitingCount: 1 });
  });
  it("lists a month's bookings in date order", () => {
    expect(bookingsIn(list, "2026-12").map((x) => x.id)).toEqual([1, 3]);
  });
});
