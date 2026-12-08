import { test, expect } from "bun:test";
import { isServiceVisible, visibleTabs, showBottomNav, safeTab } from "../src/lib/appVisibilityRules.ts";

const vis = {
  show_contest_in_rewards: false,
  services: [
    { service_key: "clean", city: "Latur", status: "live", visible: true },
    { service_key: "wash", city: "Latur", status: "hidden", visible: false },
    { service_key: "store", city: "Latur", status: "hidden", visible: false },
    { service_key: "food", city: "Latur", status: "hidden", visible: false },
    { service_key: "courier", city: "Latur", status: "hidden", visible: false },
  ],
};

test("hidden services are not visible", () => {
  expect(isServiceVisible(vis, "wash", "Latur")).toBe(false);
  expect(isServiceVisible(vis, "clean", "Latur")).toBe(true);
});

test("only Clean live → Clean home and no bottom nav; hidden tab falls back to Clean", () => {
  const tabs = visibleTabs(vis, "Latur");
  expect(tabs).toEqual(["clean"]);
  expect(showBottomNav(tabs)).toBe(false);
  expect(safeTab("store", tabs)).toBe("clean");
});

test("a service set Live again brings its tab and the nav back", () => {
  const v2 = { ...vis, services: vis.services.map((s) => (s.service_key === "store" ? { ...s, visible: true } : s)) };
  const tabs = visibleTabs(v2, "Latur");
  expect(tabs).toEqual(["clean", "store"]);
  expect(showBottomNav(tabs)).toBe(true);
});
