import { describe, expect, it } from "vitest";
import { buildSegments, chainLegs, citiesTitle, formFromTrip, segmentCities, checkLegs, datesBetween, moveCity, moveLeg, stayDays, transferModes } from "./multiCity";

const leg = (region: string, start_date: string, end_date: string) => ({ region, start_date, end_date });
const trip = [leg("seoul", "2026-11-10", "2026-11-12"), leg("busan", "2026-11-13", "2026-11-14"), leg("jeju", "2026-11-15", "2026-11-17")];

describe("stayDays", () => {
  it("counts arrival and departure days", () => {
    expect(stayDays(trip[0])).toBe(3);
    expect(stayDays(leg("x", "2026-11-10", "2026-11-10"))).toBe(1);
  });
  it("is 0 for missing or reversed dates", () => {
    expect(stayDays(leg("x", "", "2026-11-10"))).toBe(0);
    expect(stayDays(leg("x", "2026-11-12", "2026-11-10"))).toBe(0);
  });
});

describe("checkLegs", () => {
  it("accepts cities in date order", () => {
    expect(checkLegs(trip, "2026-11-10", "2026-11-17")).toBeNull();
  });
  it("names the first city with a problem", () => {
    expect(checkLegs([trip[0], leg("busan", "", "")], "2026-11-10", "2026-11-17")).toEqual([1, "noDates"]);
    expect(checkLegs([leg("seoul", "2026-11-12", "2026-11-10")], "2026-11-10", "2026-11-17")).toEqual([0, "reversed"]);
    expect(checkLegs([trip[0], leg("busan", "2026-11-11", "2026-11-14")], "2026-11-10", "2026-11-17")).toEqual([1, "beforePrevious"]);
    // the team API refuses two cities on the same day
    expect(checkLegs([trip[0], leg("busan", "2026-11-12", "2026-11-14")], "2026-11-10", "2026-11-17")).toEqual([1, "beforePrevious"]);
    expect(checkLegs(trip, "2026-11-10", "2026-11-16")).toEqual([2, "outsideTrip"]);
    expect(checkLegs(trip, "2026-11-11", "2026-11-17")).toEqual([0, "outsideTrip"]);
  });
});

describe("chainLegs", () => {
  const dates = (xs: { start_date: string; end_date: string }[]) => xs.map((l) => [l.start_date, l.end_date]);
  it("starts and ends with the trip, and each city starts the day after the previous one ends", () => {
    const out = chainLegs([leg("seoul", "", "2026-11-12"), leg("busan", "2026-11-01", "2026-11-14"), leg("jeju", "", "")], "2026-11-10", "2026-11-17");
    expect(dates(out)).toEqual([["2026-11-10", "2026-11-12"], ["2026-11-13", "2026-11-14"], ["2026-11-15", "2026-11-17"]]);
    expect(checkLegs(out, "2026-11-10", "2026-11-17")).toBeNull();
  });
  it("shares the days evenly when no last day is chosen, and replaces ones that no longer fit", () => {
    expect(dates(chainLegs([leg("seoul", "", ""), leg("busan", "", ""), leg("jeju", "", "")], "2026-11-30", "2026-12-06")))
      .toEqual([["2026-11-30", "2026-12-01"], ["2026-12-02", "2026-12-04"], ["2026-12-05", "2026-12-06"]]);
    // Seoul can't take every day: Jeju needs at least the last one
    expect(dates(chainLegs([leg("seoul", "", "2026-12-04"), leg("jeju", "", "")], "2026-11-30", "2026-12-04")))
      .toEqual([["2026-11-30", "2026-12-02"], ["2026-12-03", "2026-12-04"]]);
  });
  it("gives every city a day of its own when the trip is just long enough", () => {
    const out = chainLegs([leg("seoul", "", ""), leg("busan", "", ""), leg("jeju", "", "")], "2026-11-30", "2026-12-02");
    expect(dates(out)).toEqual([["2026-11-30", "2026-11-30"], ["2026-12-01", "2026-12-01"], ["2026-12-02", "2026-12-02"]]);
    expect(checkLegs(out, "2026-11-30", "2026-12-02")).toBeNull();
  });
  it("leaves the dates empty until both trip dates are set", () => {
    expect(chainLegs([leg("seoul", "2026-11-10", "2026-11-12")], "2026-11-10", "")).toEqual([leg("seoul", "", "")]);
  });
});

describe("moveCity", () => {
  it("swaps the cities but keeps the dates in place", () => {
    expect(moveCity(trip, 0, 1).map((l) => [l.region, l.start_date])).toEqual([["busan", "2026-11-10"], ["seoul", "2026-11-13"], ["jeju", "2026-11-15"]]);
    expect(moveCity(trip, 2, 0).map((l) => [l.region, l.end_date])).toEqual([["jeju", "2026-11-12"], ["seoul", "2026-11-14"], ["busan", "2026-11-17"]]);
    expect(moveCity(trip, 0, 5)).toBe(trip);
  });
});

describe("moveLeg", () => {
  it("swaps a city with its neighbour and ignores moves off the ends", () => {
    expect(moveLeg(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveLeg(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveLeg(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveLeg(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});

describe("transferModes", () => {
  it("offers only flight or ferry to and from Jeju", () => {
    expect(transferModes("busan", "jeju")).toEqual(["flight", "ferry"]);
    expect(transferModes("seogwipo", "seoul")).toEqual(["flight", "ferry"]);
  });
  it("offers land travel on the mainland and within Jeju", () => {
    expect(transferModes("seoul", "busan")).toEqual(["train", "bus", "car", "flight"]);
    expect(transferModes("jeju", "seogwipo")).toEqual(["bus", "car"]);
  });
});

describe("buildSegments", () => {
  const stays = [leg("seoul", "2026-11-10", "2026-11-11"), leg("busan", "2026-11-12", "2026-11-12")];
  it("makes one full-day segment per city, budgeted for the whole stay", () => {
    expect(buildSegments(stays, { kind: "FULL_DAY" }, 2, ["FOOD"], 100000)).toEqual([
      { region: "SEOUL", service_type: "FULL_DAY", start_date: "2026-11-10", end_date: "2026-11-11", group_size: 2, attributes: ["FOOD"], budget: 200000 },
      { region: "BUSAN", service_type: "FULL_DAY", start_date: "2026-11-12", end_date: "2026-11-12", group_size: 2, attributes: ["FOOD"], budget: 100000 },
    ]);
  });
  it("makes one short session per day, each with the times and a day's budget", () => {
    const segs = buildSegments(stays, { kind: "MICRO", start: "10:00", end: "14:00" }, 1, [], 80000);
    expect(segs.map((s) => [s.region, s.start_date, s.end_date, s.start_time, s.end_time, s.budget])).toEqual([
      ["SEOUL", "2026-11-10", "2026-11-10", "10:00", "14:00", 80000],
      ["SEOUL", "2026-11-11", "2026-11-11", "10:00", "14:00", 80000],
      ["BUSAN", "2026-11-12", "2026-11-12", "10:00", "14:00", 80000],
    ]);
    expect(segs.every((s) => s.service_type === "MICRO")).toBe(true);
  });
  it("lists the dates of a stay, across a month end", () => {
    expect(datesBetween("2026-11-29", "2026-12-02")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(datesBetween("2026-11-02", "2026-11-01")).toEqual([]);
  });
});

describe("cities across Korea", () => {
  it("matches a city through its area and keeps the city in the title", () => {
    const stays = [leg("gyeongju", "2026-11-10", "2026-11-12"), leg("seoul", "2026-11-13", "2026-11-14")];
    const segs = buildSegments(stays, { kind: "FULL_DAY" }, 1, [], 100000);
    expect(segs.map((s) => s.region)).toEqual(["GYEONGBUK", "SEOUL"]);
    const title = citiesTitle(stays, { kind: "FULL_DAY" });
    expect(title).toBe("cities:gyeongju,seoul");
    expect(segmentCities({ title, segments: segs })).toEqual(["gyeongju", "seoul"]);
  });
  it("needs no title when every city is an area, and ignores a title that doesn't match", () => {
    expect(citiesTitle([leg("busan", "2026-11-10", "2026-11-12")], { kind: "FULL_DAY" })).toBeNull();
    expect(segmentCities({ title: "My holiday", segments: [{ region: "JEONBUK" }] })).toEqual(["jeonbuk"]);
    expect(segmentCities({ title: "cities:gyeongju", segments: [{ region: "JEONBUK" }] })).toEqual(["jeonbuk"]);
  });
  it("keeps one city per day for short sessions", () => {
    expect(citiesTitle([leg("jeonju", "2026-11-10", "2026-11-11")], { kind: "MICRO", start: "10:00", end: "12:00" })).toBe("cities:jeonju,jeonju");
  });
});

describe("formFromTrip", () => {
  it("turns a saved trip back into the form, with the chosen cities, budget per day and interests", () => {
    const stays = [leg("gyeongju", "2026-11-10", "2026-11-12"), leg("seoul", "2026-11-13", "2026-11-14")];
    const segments = buildSegments(stays, { kind: "FULL_DAY" }, 2, ["FOOD", "HISTORY"], 100000);
    const form = formFromTrip({ title: citiesTitle(stays, { kind: "FULL_DAY" }), start_date: "2026-11-10", end_date: "2026-11-14", segments: segments.map((x) => ({ ...x, budget: x.budget ?? null })) });
    expect(form).toMatchObject({ legs: stays, service: { kind: "FULL_DAY" }, party_size: 2, interests: ["food", "history"], budget_per_day: 100000 });
  });
  it("joins short sessions back into one stay per city and keeps their hours", () => {
    const stays = [leg("jeonju", "2026-11-10", "2026-11-11"), leg("busan", "2026-11-12", "2026-11-12")];
    const service = { kind: "MICRO" as const, start: "10:00", end: "14:00" };
    const segments = buildSegments(stays, service, 1, [], 50000);
    const form = formFromTrip({ title: citiesTitle(stays, service), start_date: "2026-11-10", end_date: "2026-11-12", segments: segments.map((x) => ({ ...x, budget: x.budget ?? null })) });
    expect(form).toMatchObject({ legs: stays, service, budget_per_day: 50000 });
  });
});
