/** All selected addresses must keep their map pin, including newly saved ones. */
export const ADDRESS_SELECTION_FIELDS = "id, label, full_address, area, city, is_default, latitude, longitude";

type Coordinates = { latitude?: number | null; longitude?: number | null };

export function hasAddressCoordinates<T extends Coordinates>(address: T | null | undefined): address is T & { latitude: number; longitude: number } {
  return typeof address?.latitude === "number" && Number.isFinite(address.latitude) && Math.abs(address.latitude) <= 90 &&
    typeof address.longitude === "number" && Number.isFinite(address.longitude) && Math.abs(address.longitude) <= 180;
}

export function temporaryAddress(input: { label: string; full_address: string; area: string | null; city: string | null; latitude: number; longitude: number }, id: string) {
  return { id: `temporary:${id}`, label: input.label, full_address: input.full_address, area: input.area, city: input.city,
    is_default: false, latitude: input.latitude, longitude: input.longitude };
}

export function nextStopKey(stops: { key: string; type: "pickup" | "drop" }[], type: "pickup" | "drop") {
  const max = Math.max(0, ...stops.filter((stop) => stop.type === type).map((stop) => Number(stop.key.slice(1)) || 0));
  return `${type === "pickup" ? "P" : "D"}${max + 1}`;
}