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
