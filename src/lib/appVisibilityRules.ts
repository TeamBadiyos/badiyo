/** Browser-safe rules for Command Center service visibility (per city). */
import type { HomeTab } from "./homeTab";

export type VisibilityService = { service_key: string; city: string; status: string; visible: boolean };
export type AppVisibility = { show_contest_in_rewards: boolean; services: VisibilityService[] };

/** Command Center key behind each Home tab. */
export const TAB_SERVICE: Record<HomeTab, string> = { clean: "clean", store: "store", food: "food", parcel: "courier" };

/**
 * Is a service visible? Uses the customer's city row; when the city is unknown,
 * visible if any city shows it. No data yet → visible (fail-open until loaded).
 */
export function isServiceVisible(vis: AppVisibility | null | undefined, key: string, cityName: string | null): boolean {
  if (!vis) return true;
  const rows = vis.services.filter((s) => s.service_key === key);
  if (rows.length === 0) return false;
  const c = (cityName ?? "").trim().toLowerCase();
  const own = c ? rows.find((r) => r.city.trim().toLowerCase() === c) : undefined;
  return own ? own.visible : rows.some((r) => r.visible);
}

/** Home tabs to offer, in nav order. Clean always stays as the fallback Home. */
export function visibleTabs(vis: AppVisibility | null | undefined, cityName: string | null): HomeTab[] {
  const order: HomeTab[] = ["clean", "store", "food", "parcel"];
  const list = order.filter((t) => isServiceVisible(vis, TAB_SERVICE[t], cityName));
  return list.includes("clean") ? list : ["clean", ...list];
}

/** Bottom navigation only appears when more than one service tab is live. */
export function showBottomNav(tabs: HomeTab[]): boolean {
  return tabs.length > 1;
}

export function safeTab(tab: HomeTab, tabs: HomeTab[]): HomeTab {
  return tabs.includes(tab) ? tab : "clean";
}
