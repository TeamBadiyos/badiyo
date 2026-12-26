import { describe, expect, it } from "bun:test";
import { isLuckyHourCode, luckyRefusal, luckyStatus, shouldResetLuckyCoupon } from "../src/lib/luckyCouponRules.ts";

describe("Lucky Draw Free 1 Hour coupon", () => {
  const twoHours = { id: "two", service_category_id: "maid", duration_minutes: 120, price: 200 };
  it("clears the applied prize when editing two hours to one hour", () => {
    expect(shouldResetLuckyCoupon("BDYHOURabc", twoHours, { ...twoHours, id: "one", duration_minutes: 60, price: 100 })).toBe(true);
  });
  it("requires a fresh prize quote when size, price or service changes", () => {
    expect(shouldResetLuckyCoupon("BDYHOURabc", twoHours, { ...twoHours, duration_minutes: 180 })).toBe(true);
    expect(shouldResetLuckyCoupon("BDYHOURabc", twoHours, { ...twoHours, price: 250 })).toBe(true);
    expect(shouldResetLuckyCoupon("BDYHOURabc", twoHours, { ...twoHours, service_category_id: "wash" })).toBe(true);
  });
  it("keeps the prize for an unchanged booking and leaves other coupons alone", () => {
    expect(shouldResetLuckyCoupon("BDYHOURabc", twoHours, { ...twoHours })).toBe(false);
    expect(shouldResetLuckyCoupon("NORMAL50", twoHours, { ...twoHours, duration_minutes: 60 })).toBe(false);
  });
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
