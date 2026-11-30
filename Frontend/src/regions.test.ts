import { describe, expect, it } from "vitest";
import { areaOf, searchCities } from "./regions";

const ids = (text: string, exclude: string[] = []) => searchCities(text, exclude).map((c) => c.id);

describe("searchCities", () => {
  it("finds cities by the start of their English or Korean name", () => {
    expect(ids("yeo")).toEqual(expect.arrayContaining(["yeosu", "yeoju"]));
    expect(ids("여수")[0]).toBe("yeosu");
    expect(ids("YEOSU")[0]).toBe("yeosu");
  });
  it("puts names that start with the text before names that only contain it", () => {
    expect(searchCities("su", [], 20).map((c) => c.id)).toEqual(["suncheon", "suwon", "yeosu"]);
  });
  it("lists a province's cities when its name is typed", () => {
    expect(ids("gyeonggi")).toEqual(expect.arrayContaining(["gwangju-gyeonggi"]));
    expect(searchCities("south jeolla").map((c) => areaOf(c.id))).toEqual(Array(5).fill("jeonnam"));
  });
  it("shows popular cities when empty and leaves out cities already in the trip", () => {
    expect(ids("")).toContain("yeosu");
    expect(ids("", ["seoul"])).not.toContain("seoul");
    expect(ids("xyzzy")).toEqual([]);
  });
});
