import { describe, expect, it } from "bun:test";
import { ADDRESS_SELECTION_FIELDS, hasAddressCoordinates, nextStopKey, temporaryAddress } from "../src/lib/addressSelection.ts";
import { parcelLocationsComplete, parcelOrderingAllowed, parcelStopComplete, syncParcelHeader } from "../src/components/parcel/parcelFlowModel.ts";

describe("parcel address selection", () => {
  it("requests both coordinates when a saved address is read back", () => {
    expect(ADDRESS_SELECTION_FIELDS.split(", ")).toContain("latitude");
    expect(ADDRESS_SELECTION_FIELDS.split(", ")).toContain("longitude");
  });
  it("keeps the exact selected pin and address for a guest", () => {
    const input = { label: "Work", full_address: "203, Main Road, Latur", area: "Main Road", city: "Latur", latitude: 18.4088, longitude: 76.5604 };
    const selected = temporaryAddress(input, "guest-1");
    expect(selected).toEqual({ ...input, id: "temporary:guest-1", is_default: false });
    expect(hasAddressCoordinates(selected)).toBe(true);
  });
  it("requires repairing addresses with missing or invalid coordinates", () => {
    for (const address of [null, {}, { latitude: 18.4, longitude: null }, { latitude: NaN, longitude: 76.5 }, { latitude: 91, longitude: 76.5 }, { latitude: 18.4, longitude: 181 }]) {
      expect(hasAddressCoordinates(address)).toBe(false);
    }
    expect(hasAddressCoordinates({ latitude: 0, longitude: 0 })).toBe(true);
  });
  it("never reuses an existing drop key after removing an intermediate stop", () => {
    expect(nextStopKey([{ key: "P1", type: "pickup" }, { key: "D1", type: "drop" }, { key: "D3", type: "drop" }], "drop")).toBe("D4");
  });
  it("never reuses an existing pickup key after removing an intermediate stop", () => {
    expect(nextStopKey([{ key: "P1", type: "pickup" }, { key: "P3", type: "pickup" }, { key: "D1", type: "drop" }], "pickup")).toBe("P4");
  });
});

const address = { id: "home-1", label: "Home", full_address: "Main Road, Latur", area: "Main Road", city: "Latur", latitude: 18.4088, longitude: 76.5604 };
const pickupStop = { key: "P1", type: "pickup", addr: address, name: "Sender", phone: "9000000000", flat: "203" };
const dropStop = { key: "D1", type: "drop", addr: { ...address, id: "receiver" }, name: "Receiver", phone: "9000000001" };
const draft = { headerPickupId: "home-1", mode: "single", stops: [pickupStop, dropStop], vehicleId: null, typeId: null, note: "", coupon: null, useWallet: false };

describe("parcel flow state", () => {
  it("blocks continuation before checkout when parcel ordering is closed", () => {
    expect(parcelOrderingAllowed({ can_order: false })).toBe(false);
    expect(parcelOrderingAllowed({ can_order: true })).toBe(true);
  });
  it("requires both a pickup and drop with valid locations", () => {
    expect(parcelLocationsComplete([])).toBe(false);
    expect(parcelLocationsComplete([pickupStop])).toBe(false);
    expect(parcelLocationsComplete([pickupStop, { ...dropStop, addr: null }])).toBe(false);
    expect(parcelLocationsComplete([pickupStop, dropStop])).toBe(true);
  });
  it("requires sender and receiver contact completion", () => {
    expect(parcelStopComplete({ ...pickupStop, phone: "900" })).toBe(false);
    expect(parcelStopComplete({ ...pickupStop, name: " " })).toBe(false);
    expect(parcelStopComplete(pickupStop)).toBe(true);
  });
  it("applies a changed header pickup across tab remounts, retaining contacts and the drop", () => {
    const next = syncParcelHeader(draft, { ...address, id: "home-2", latitude: 18.41 });
    expect(next.stops[0]?.addr?.id).toBe("home-2");
    expect(next.stops[0]?.name).toBe("Sender");
    expect(next.stops[0]?.phone).toBe("9000000000");
    expect(next.stops[0]?.flat).toBe("");
    expect(next.stops[1]).toEqual(dropStop);
  });
  it("keeps an intentionally selected pickup when the header has not changed", () => {
    const custom = { ...draft, stops: [{ ...pickupStop, addr: { ...address, id: "custom-pickup" } }, dropStop] };
    expect(syncParcelHeader(custom, address).stops[0]?.addr?.id).toBe("custom-pickup");
  });
});