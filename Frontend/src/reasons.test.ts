import { describe, expect, it } from "vitest";
import { translateReason } from "./reasons";

// a stand-in translator that shows which key and values were used
const t = (k: string, o?: Record<string, unknown>) => {
  if (k.startsWith("lang.") || k.startsWith("interest.") || k.startsWith("region.")) return k.split(".")[1].toUpperCase();
  return o ? `${k}${JSON.stringify(Object.fromEntries(Object.entries(o).filter(([x]) => x !== "defaultValue")))}` : k;
};

describe("translateReason", () => {
  it("recognises each of the matcher's sentences", () => {
    expect(translateReason("Speaks your preferred language (en)", t)).toBe('mreason.prefLang{"lang":"EN"}');
    expect(translateReason("Shares ko, ms, not your preferred language", t)).toBe('mreason.sharesLang{"langs":"KO, MS"}');
    expect(translateReason("Free on 2 of 3 days", t)).toBe('mreason.freeSome{"free":"2","of":"3"}');
    expect(translateReason("Free for the whole time requested", t)).toBe("mreason.freeAll");
    expect(translateReason("Wheelchair support, not a female guide", t)).toBe("mreason.need.wheelchair_support, mreason.need.not_a_female_guide");
    expect(translateReason("Male guide", t)).toBe("mreason.need.male_guide");
    expect(translateReason("Matches Food, Cafe", t)).toBe('mreason.matches{"what":"FOOD, CAFE"}');
    expect(translateReason("500,000 won, within budget", t)).toBe('mreason.priceWithin{"price":"500,000"}');
    expect(translateReason("700,000 won, well over budget", t)).toBe('mreason.priceWellOver{"price":"700,000"}');
    expect(translateReason("4.6 from 99 reviews", t)).toBe('mreason.reviews{"avg":"4.6","count":99}');
    expect(translateReason("No reviews yet", t)).toBe("mreason.noReviews");
    expect(translateReason("Does not work in Seoul", t)).toBe('mreason.notInRegion{"region":"SEOUL"}');
    expect(translateReason("Takes groups of up to 4, requested 6", t)).toBe('mreason.groupSize{"max":"4","asked":"6"}');
    expect(translateReason("Not free for a full day (6+ hours) on the requested dates", t)).toBe('mreason.notFreeDay{"hours":"6"}');
  });
  it("leaves a sentence it doesn't know as it came", () => {
    expect(translateReason("Something new from the server", t)).toBe("Something new from the server");
  });
});
