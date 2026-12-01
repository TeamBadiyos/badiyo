import { describe, expect, it } from "bun:test";
import { isLuckyHourCode, luckyRefusal, luckyStatus } from "../src/lib/luckyCouponRules.ts";

describe("Lucky Draw Free 1 Hour coupon", () => {
  it("needs a Home Maid booking of at least 2 hours", () => {
    expect(luckyRefusal("not_applicable", 60)).toBe("min_duration");
    expect(luckyRefusal("not_applicable", 119)).toBe("min_duration");
    expect(luckyRefusal("not_applicable", 120)).toBe(null);
  });
  it("shows Active, Used or Expired and hides cancelled prizes", () => {
    const now = Date.parse("2026-12-01T00:00:00Z");
    expect(luckyStatus("Issued", "2026-12-31T00:00:00Z", now)).toBe("active");
    expect(luckyStatus("Issued", "2026-11-30T00:00:00Z", now)).toBe("expired");
    expect(luckyStatus("Expired", null, now)).toBe("expired");
    expect(luckyStatus("Used", null, now)).toBe("used");
    expect(luckyStatus("Cancelled", null, now)).toBe(null);
  });
  it("recognises prize codes only", () => {
    expect(isLuckyHourCode("BDYHOURabc")).toBe(true);
    expect(isLuckyHourCode("NEW50")).toBe(false);
  });
});
