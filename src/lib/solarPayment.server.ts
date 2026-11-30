// Server-only: Clean Solar payment order. Price always comes from app_solar_quote (Command Center),
// never from the client, because the >5 kW tier depends on the customer's system size.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type SolarOrderInput = {
  solar_system_kw: number;
  coupon_code: string | null;
  redeem_coins: boolean;
  request_id: string | null;
  receipt: string;
  city_id: string | null;
  draft: {
    address_id: string | null;
    service_label: string;
    scheduled_date: string;
    scheduled_time_slot: string;
    booking_lat: number | null;
    booking_lng: number | null;
    customer_note: string | null;
  };
};

export type SolarOrderResult =
  | { ok: true; free: true; booking_id: string; order_id: string; amount: 0; currency: string; key_id: string }
  | { ok: true; free: false; order_id: string; amount: number; currency: string; key_id: string }
  | { ok: false; error: "SERVICE_CLOSED" | "INVALID" | "FAILED"; reason_code?: string; message_en?: string | null; message_mr?: string | null };

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

export async function createSolarOrder(
  input: SolarOrderInput,
  userId: string,
  userRpc: Rpc,
): Promise<SolarOrderResult> {
  const keyId = process.env["RAZORPAY_KEY_ID"];
  const keySecret = process.env["RAZORPAY_KEY_SECRET"];
  if (!keyId || !keySecret) return { ok: false, error: "FAILED" };
  const admin = supabaseAdmin as unknown as { rpc: Rpc; from: (t: string) => any };
  const currency = "INR";

  const { data: q, error: qErr } = await admin.rpc("app_solar_quote", { _city_id: input.city_id, _system_kw: input.solar_system_kw });
  if (qErr || !q) return { ok: false, error: "INVALID" };
  const quote = q as { price: number; gst_rate: number; price_option_id: string };
  const price = Number(quote.price);
  const gstPercent = Number(quote.gst_rate) || 0;
  const optionId = String(quote.price_option_id);

  const { data: opt } = await admin.from("service_price_options")
    .select("estimated_minutes, duration_minutes, services(category_id)").eq("id", optionId).maybeSingle();
  const minutes = Number(opt?.estimated_minutes ?? opt?.duration_minutes ?? 60) || 60;
  const categoryId: string | null = (opt?.services as { category_id?: string } | null)?.category_id ?? null;

  // Scheduled-only slot check against Solar hours/capacity.
  const { data: slotOk, error: slotErr } = await admin.rpc("service_slot_allowed", {
    _service_key: "solar", _date: input.draft.scheduled_date, _slot: input.draft.scheduled_time_slot,
    _duration_minutes: minutes, _city_id: input.city_id,
  });
  if (!slotErr && (slotOk as { ok?: boolean } | null)?.ok === false) {
    const r = slotOk as { reason_code?: string; message_en?: string; message_mr?: string };
    return { ok: false, error: "SERVICE_CLOSED", reason_code: r.reason_code ?? "closed", message_en: r.message_en ?? null, message_mr: r.message_mr ?? null };
  }

  const couponCode = input.coupon_code?.trim().toUpperCase() || null;
  let discount = 0;
  if (couponCode) {
    const { data: cq } = await admin.rpc("coupon_quote", {
      _user_id: userId, _code: couponCode, _base_amount: price, _duration_minutes: minutes, _category_id: categoryId,
    });
    if ((cq as { ok?: boolean } | null)?.ok === true) discount = Number((cq as { discount?: number }).discount ?? 0);
  }

  const basePaise = Math.round(price * 100);
  const discountPaise = Math.min(Math.max(Math.round(discount * 100), 0), basePaise);
  const taxablePaise = basePaise - discountPaise;
  // Travel fee: same rule as the bookings_travel_fee trigger (Solar uses the 'clean' list).
  let travelPaise = 0;
  const { booking_lat: lat, booking_lng: lng } = input.draft;
  if (lat != null && lng != null) {
    const { data: z } = await admin.rpc("resolve_zone", { _lat: lat, _lng: lng });
    const zone = z as { zone_type?: string; travel_fee?: number; travel_fee_services?: string[] } | null;
    if (zone?.zone_type === "outer" && Array.isArray(zone.travel_fee_services) && zone.travel_fee_services.includes("clean")) {
      const fee = Number(zone.travel_fee ?? 0);
      if (fee > 0) travelPaise = Math.round(fee * 100) + Math.round(fee * gstPercent);
    }
  }
  const gross = Math.round((taxablePaise + (taxablePaise * gstPercent) / 100 + travelPaise) / 100) * 100;

  let coins = 0;
  if (input.redeem_coins) {
    const { data: bal } = await admin.from("customer_wallets").select("cash_balance, bonus_balance").eq("user_id", userId).maybeSingle();
    const b = Math.max(0, Math.floor(Number(bal?.cash_balance ?? 0) + Number(bal?.bonus_balance ?? 0)));
    coins = Math.min(b, Math.floor(gross / 100));
  }
  const amount = gross - coins * 100;

  const bookingDraft = {
    ...input.draft, price_option_id: optionId, service_category_id: categoryId, service_duration_minutes: minutes,
    slot_type: "scheduled", solar_system_kw: input.solar_system_kw, city_id: input.city_id,
  };

  if (amount === 0) {
    const requestId = input.request_id ?? crypto.randomUUID();
    const { data: booked, error } = await userRpc("app_create_booking_wallet", {
      _payload: { ...bookingDraft, request_id: requestId, coupon_code: couponCode },
    });
    const bid = (booked as { booking_id?: string } | null)?.booking_id;
    if (error || !bid) { console.error("solar free booking failed", error); return { ok: false, error: "FAILED" }; }
    return { ok: true, free: true, booking_id: bid, order_id: `wallet_${requestId}`, amount: 0, currency, key_id: keyId };
  }

  const auth = btoa(`${keyId}:${keySecret}`);
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount, currency, receipt: input.receipt,
      notes: { purpose: "booking", service: "solar", solar_system_kw: String(input.solar_system_kw), price_option_id: optionId, item_id: optionId, gst_percent: String(gstPercent), base_price: String(price),
        ...(discountPaise > 0 && couponCode ? { coupon_code: couponCode, discount: String(discountPaise / 100) } : {}),
        ...(coins > 0 ? { coins_redeemed: String(coins) } : {}) },
    }),
  });
  if (!res.ok) { console.error("solar razorpay order failed", res.status, await res.text()); return { ok: false, error: "FAILED" }; }
  const order = (await res.json()) as { id: string; amount: number; currency: string };

  const { error: intentErr } = await admin.from("payment_intents").insert({
    user_id: userId, razorpay_order_id: order.id, amount: order.amount, currency: order.currency,
    payload: { ...bookingDraft, item_id: optionId, base_price: price, gst_percent: gstPercent },
  });
  // Never open Checkout without the durable recovery payload, even though
  // Razorpay created an unpaid order. The customer can safely retry.
  if (intentErr) {
    console.error("solar payment intent failed", intentErr);
    return { ok: false, error: "FAILED" };
  }
  if (discountPaise > 0 && couponCode) {
    await admin.rpc("system_coupon_reserve", { _user_id: userId, _code: couponCode, _order_id: order.id, _base_amount: price, _duration_minutes: minutes, _category_id: categoryId });
  }
  if (coins > 0) await admin.rpc("system_coins_reserve", { _user_id: userId, _order_id: order.id, _coins: coins });

  return { ok: true, free: false, order_id: order.id, amount: order.amount, currency: order.currency, key_id: keyId };
}
