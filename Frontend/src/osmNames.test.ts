import { describe, expect, it } from "vitest";

describe("nameIn (map place names in the app's language)", () => {
  it("uses the Korean name for Korean, the English one for English, and the main name otherwise", async () => {
    (globalThis as { document?: unknown }).document ??= { documentElement: {} }; // i18n sets the page language on load
    const { nameIn } = await import("./osm");
    const tags = { name: "할랄 부산집", "name:en": "Halal Busan Jib" };
    expect(nameIn(tags, "ko")).toBe("할랄 부산집");
    expect(nameIn(tags, "en")).toBe("Halal Busan Jib");
    expect(nameIn(tags, "ms")).toBe("Halal Busan Jib"); // no Malay name: English is the most readable
    expect(nameIn({ name: "할랄킹(HALAL KING)" }, "en")).toBe("할랄킹(HALAL KING)");
    expect(nameIn({ name: "경복궁", "name:ko": "경복궁", "name:ms": "Istana Gyeongbok" }, "ms")).toBe("Istana Gyeongbok");
  });
});

describe("meal suggestions follow the language after the search", () => {
  it("shows the text in the language in use when it is read, and a copy keeps that language", async () => {
    (globalThis as { document?: unknown }).document ??= { documentElement: {} };
    const i18n = (await import("./i18n")).default;
    await i18n.changeLanguage("en");
    (globalThis as { fetch: unknown }).fetch = async () => new Response(JSON.stringify({ elements: [
      { type: "node", lat: 37.571, lon: 126.981, tags: { name: "복성각", amenity: "restaurant", cuisine: "chinese" } },
    ] }), { status: 200, headers: { "Content-Type": "application/json" } });
    const { mealOptions } = await import("./osm");
    const it2 = { id: 1, days: 1, trip: { region: "seoul", start_date: "2026-12-07", end_date: "2026-12-07", languages: ["en"], mobility: "normal", interests: [], dietary: [] },
      items: [{ id: 1, day_number: 1, start_time: "10:00", duration_min: 60, place_name: "X", lat: 37.57, lng: 126.98 }] } as never;
    const [place] = (await mealOptions(it2, 1, "lunch", [], [], undefined)).places;
    expect(place.activity).toBe("Lunch: Chinese");     // searched in English
    await i18n.changeLanguage("ko");
    expect(place.activity).toBe("점심: 중식");            // then switched to Korean: the list follows
    const added = { ...place };                         // adding the stop copies the text now
    await i18n.changeLanguage("en");
    expect(added.activity).toBe("점심: 중식");
  });
});
