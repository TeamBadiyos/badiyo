import type { ServiceState } from "./serviceHours";

/** Coming Soon and hidden services must not appear in the Clean tab. */
export function isSolarCardVisible(state: Pick<ServiceState, "status" | "visible"> | null | undefined): boolean {
  return !!state && state.visible && state.status !== "coming_soon" && state.status !== "hidden";
}