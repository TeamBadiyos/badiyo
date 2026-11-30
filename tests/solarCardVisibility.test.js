import { describe, expect, it } from "bun:test";
import { isSolarCardVisible } from "../src/lib/solarCardVisibility.ts";

describe("Solar card visibility", () => {
  it("hides Solar when Command Center sets Coming Soon, even if visible is true", () => {
    expect(isSolarCardVisible({ status: "coming_soon", visible: true })).toBe(false);
    expect(isSolarCardVisible({ status: "live", visible: true })).toBe(true);
  });
  it("respects hidden and unavailable service state", () => {
    expect(isSolarCardVisible({ status: "hidden", visible: true })).toBe(false);
    expect(isSolarCardVisible({ status: "live", visible: false })).toBe(false);
    expect(isSolarCardVisible(null)).toBe(false);
  });
});