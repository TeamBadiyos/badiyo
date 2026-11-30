import { hasAddressCoordinates } from "@/lib/addressSelection";
import type { ParcelAddr, ParcelDraft, ParcelStop } from "./parcelDraft";

export function parcelOrderingAllowed(state: { can_order: boolean } | null | undefined): boolean {
  return state?.can_order !== false;
}

export function parcelStopComplete(stop: ParcelStop | undefined): boolean {
  return !!stop && hasAddressCoordinates(stop.addr) && stop.name.trim().length > 0 && stop.phone.replace(/\D/g, "").slice(-10).length === 10;
}

export function parcelLocationsComplete(stops: ParcelStop[]): boolean {
  return stops.length >= 2 && stops.some((stop) => stop.type === "pickup") && stops.some((stop) => stop.type === "drop") && stops.every((stop) => hasAddressCoordinates(stop.addr));
}

/** Header changes replace pickup, not receiver/contact selections; remembers changes across tab remounts. */
export function syncParcelHeader(draft: ParcelDraft, address: ParcelAddr | null): ParcelDraft {
  const headerPickupId = address?.id ?? null;
  const changed = draft.headerPickupId !== undefined && draft.headerPickupId !== headerPickupId;
  return { ...draft, headerPickupId, stops: changed && hasAddressCoordinates(address)
    ? draft.stops.map((stop) => stop.key === "P1" ? { ...stop, addr: address, flat: "" } : stop)
    : draft.stops };
}