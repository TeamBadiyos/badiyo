import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

const upTo3 = "51f2c484-cb70-4bfa-8d09-d8574a8e3ae1";
const above5 = "51f2c484-cb70-4bfa-8d09-d8574a8e3ae3";
let savedIntent;
let orderNotes;
let intentError;
let requestedKw;
const admin = {
  rpc: async (fn, args) => {
    if (fn === "app_solar_quote") {
      requestedKw = args._system_kw;
      return { data: { price: requestedKw === 3 ? 149 : 347, gst_rate: 18, price_option_id: requestedKw === 3 ? upTo3 : above5 }, error: null };
    }
    if (fn === "service_slot_allowed") return { data: { ok: true }, error: null };
    throw new Error(`Unexpected RPC ${fn}`);
  },
  from: (table) => {
    if (table === "service_price_options") return {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { estimated_minutes: 60, services: { category_id: "solar-category" } } }) }) }),
    };
    if (table === "payment_intents") return { insert: async (value) => { savedIntent = value; return { error: intentError }; } };
    throw new Error(`Unexpected table ${table}`);
  },
};
mock.module("../src/integrations/supabase/client.server.ts", () => ({ supabaseAdmin: admin }));
const { createSolarOrder } = await import("../src/lib/solarPayment.server.ts");
const originalFetch = globalThis.fetch;
const originalKeyId = process.env["RAZORPAY_KEY_ID"];
const originalKeySecret = process.env["RAZORPAY_KEY_SECRET"];
beforeEach(() => {
  savedIntent = null; orderNotes = null; intentError = null;
  process.env["RAZORPAY_KEY_ID"] = "test-fixture-key";
  process.env["RAZORPAY_KEY_SECRET"] = "test-fixture-secret";
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    orderNotes = body.notes;
    return Response.json({ id: "order_solar_fixture", amount: body.amount, currency: "INR" });
  };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalKeyId === undefined) delete process.env["RAZORPAY_KEY_ID"]; else process.env["RAZORPAY_KEY_ID"] = originalKeyId;
  if (originalKeySecret === undefined) delete process.env["RAZORPAY_KEY_SECRET"]; else process.env["RAZORPAY_KEY_SECRET"] = originalKeySecret;
});
const input = (kw) => ({
  solar_system_kw: kw, coupon_code: null, redeem_coins: false, request_id: null,
  receipt: "solar-fixture", city_id: null,
  draft: { address_id: null, service_label: "Clean Solar", scheduled_date: "2026-12-01", scheduled_time_slot: "10:00 AM (10:00 AM – 11:00 AM)", booking_lat: null, booking_lng: null, customer_note: null },
});
const unusedUserRpc = async () => { throw new Error("Wallet must not be used"); };
describe("Solar recovery details saved before checkout", () => {
  it("saves exact above-5 kW size and server-selected option in both stores", async () => {
    const result = await createSolarOrder(input(7), "fixture-user", unusedUserRpc);
    expect(result.ok).toBe(true);
    expect(savedIntent.payload.solar_system_kw).toBe(7);
    expect(savedIntent.payload.price_option_id).toBe(above5);
    expect(savedIntent.payload.base_price).toBe(347);
    expect(savedIntent.payload.gst_percent).toBe(18);
    expect(orderNotes.solar_system_kw).toBe("7");
    expect(orderNotes.price_option_id).toBe(above5);
    expect(savedIntent.amount).toBe(40900);
  });
  it("preserves the smaller tier without guessing from a recovered label", async () => {
    await createSolarOrder(input(3), "fixture-user", unusedUserRpc);
    expect(savedIntent.payload.solar_system_kw).toBe(3);
    expect(savedIntent.payload.price_option_id).toBe(upTo3);
    expect(orderNotes.price_option_id).toBe(upTo3);
  });
  it("does not allow payment to open when pending-order persistence fails", async () => {
    intentError = { message: "fixture save failure" };
    const result = await createSolarOrder(input(7), "fixture-user", unusedUserRpc);
    expect(result).toEqual({ ok: false, error: "FAILED" });
    expect(result.order_id).toBeUndefined();
  });
});