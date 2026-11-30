import { describe, expect, it } from "vitest";
import { dateRange, guideHours } from "./dates";

describe("dates", () => {
  it("shows a range with weekdays, and a single day once", () => {
    expect(dateRange("en-GB", "2026-11-30", "2026-12-02")).toBe("Mon 30 Nov – Wed 2 Dec");
    expect(dateRange("en-GB", "2026-11-30", "2026-11-30")).toBe("Mon 30 Nov");
  });
  it("gives the hours of short sessions, and null for full days", () => {
    expect(guideHours({ segments: [{ service_type: "MICRO", start_time: "10:00:00", end_time: "14:00:00" }] })).toBe("10:00–14:00");
    expect(guideHours({ segments: [{ service_type: "FULL_DAY" }] })).toBeNull();
  });
});
