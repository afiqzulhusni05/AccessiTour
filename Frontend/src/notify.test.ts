import { describe, expect, it } from "vitest";
import { changes, merge, snapshot } from "./notify";
import type { TeamBooking, TeamItinerarySummary } from "./teamApi";

const bk = (id: number, status: TeamBooking["status"], paid = false) => ({
  id, status, trip_id: 3, segment_id: 1, region: "SEOUL", service_type: "FULL_DAY", start_date: "2026-12-10", end_date: "2026-12-12",
  start_time: null, end_time: null, group_size: 1, total_price: 300000, paid_at: paid ? "x" : null, created_at: "",
  guide: { full_name: "Jun Riverside" }, tourist: { full_name: "Hana Moonlight" },
}) as unknown as TeamBooking;
const itin = (id: number, g: boolean, t: boolean) => ({
  id, booking_id: 1, trip_id: 3, region: "JEJU", start_date: "", end_date: "", tourist_name: "Hana Moonlight", guide_name: "Jun Riverside",
  stops: 1, approved_by_guide: g, approved_by_tourist: t,
}) as TeamItinerarySummary;
const NOW = "2026-12-01T10:00:00Z";
const kinds = (xs: { kind: string }[]) => xs.map((x) => x.kind);

describe("changes", () => {
  it("says nothing on the first check, so old news isn't shown as new", () => {
    expect(changes(null, [bk(1, "ACCEPTED")], [], "tourist", NOW)).toEqual([]);
  });
  it("tells a tourist about accepted, declined and cancelled bookings, and the guide's approvals", () => {
    const prev = snapshot([bk(1, "REQUESTED"), bk(2, "REQUESTED"), bk(3, "CONFIRMED")], [itin(7, false, false), itin(8, true, false)]);
    const out = changes(prev, [bk(1, "ACCEPTED"), bk(2, "DECLINED"), bk(3, "CANCELLED")], [itin(7, true, false), itin(8, true, true)], "tourist", NOW);
    expect(kinds(out)).toEqual(["accepted", "declined", "cancelled", "planApproved", "confirmed"]);
    expect(out[0]).toMatchObject({ params: { name: "Jun Riverside", city: "seoul" }, to: "/pay/1" });
  });
  it("tells a guide about new requests, cancellations, payments and the traveller's approval", () => {
    const prev = snapshot([bk(2, "REQUESTED"), bk(3, "ACCEPTED")], [itin(7, false, false)]);
    const out = changes(prev, [bk(1, "REQUESTED"), bk(2, "CANCELLED"), bk(3, "ACCEPTED", true)], [itin(7, false, true)], "guide", NOW);
    expect(kinds(out)).toEqual(["newRequest", "requestCancelled", "paid", "travellerApproved"]);
    expect(out[2]).toMatchObject({ params: { name: "Hana Moonlight", amount: (300000).toLocaleString() }, to: "/earnings" });
  });
  it("says nothing when nothing changed", () => {
    const list = [bk(1, "ACCEPTED", true)];
    expect(changes(snapshot(list, [itin(7, true, true)]), list, [itin(7, true, true)], "tourist", NOW)).toEqual([]);
  });
});

describe("merge", () => {
  it("puts new notices first, drops exact repeats and keeps at most the limit", () => {
    const n = (id: string, at = NOW) => ({ id, kind: "accepted" as const, params: {}, to: "/", at, read: false });
    expect(merge([n("a"), n("b")], [n("c"), n("a")], 3).map((x) => x.id)).toEqual(["a", "c", "b"]);
  });
});
