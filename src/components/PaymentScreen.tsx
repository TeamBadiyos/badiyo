import { withCity } from "@/lib/customerCity";
import { getAuthUser } from "@/lib/authUser";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, XCircle, Loader2, ArrowLeft, AlertCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { SelectedService, SelectedSlot } from "@/lib/bookingTypes";
import type { SelectedAddress } from "./BookingSummaryScreen";
import { getErrorMessage } from "@/lib/errorMessage";
import { useT } from "@/i18n";
import { hapticImpact } from "@/lib/haptics";
import { billBreakdown } from "@/lib/gst";
import { fetchAppFullySlots, useBookingGstPercent, useSolarQuote } from "@/lib/serviceSettings";
import { createSolarPaymentOrder } from "@/lib/solarPayment.functions";
import { getCustomerCityId } from "@/lib/customerCity";
import type { AppliedCoupon } from "@/lib/coupons";
import { releaseMyCoins, releaseMyCoupon } from "@/lib/coins";

import { payWithRazorpay, toPaymentError } from "@/lib/razorpayCheckout";
import { getPaymentPrefill } from "@/lib/paymentPrefill";
import {
  paymentErrorKey,
  paymentRefId,
  type RazorpayErrorCategory,
} from "@/lib/paymentError";
import { logPaymentFailure } from "@/lib/paymentLog.functions";
import { toast } from "sonner";
import { readLangOutsideReact, translateCatalog } from "@/lib/catalogI18n";
import { formatClockLabel } from "@/lib/serviceHours";
import { isHourBookable } from "@/lib/hourSlots";


type Status = "loading" | "success" | "failed";

type BookingRow = {
  id: string;
  service_label: string;
  service_duration_minutes: number;
  price: number;
  total_amount?: number | null;
  gst_percent?: number | null;
  gst_amount?: number | null;
  slot_type: string;
  scheduled_date: string | null;
  scheduled_time_slot: string | null;
  razorpay_payment_id: string | null;
};

export function PaymentScreen({
  service,
  slot,
  address,
  coupon,
  redeemCoins = false,
  onBack,
  onSlotUnavailable,
  onDone,
  onTrackBooking,
  onOpenHelp,
  note = "",
}: {
  note?: string;
  service: SelectedService;
  slot: SelectedSlot;
  address: SelectedAddress;
  coupon?: AppliedCoupon | null;
  redeemCoins?: boolean;
  onBack: () => void;
  /** Slot/Book Now became unavailable — go back to the booking page. */
  onSlotUnavailable?: () => void;
  onDone: () => void;
  onTrackBooking: (bookingId: string | null) => void;
  onOpenHelp?: () => void;
}) {
  const t = useT();
  const isSolar = slot.serviceKey === "solar";
  const solarKw = isSolar ? slot.solarKw ?? null : null;
  const baseGst = useBookingGstPercent(service.id);
  const { data: solarQuote } = useSolarQuote(solarKw);
  const gstPercent = isSolar ? (solarQuote?.gst_rate ?? baseGst) : baseGst;
  const [status, setStatus] = useState<Status>("loading");
  const [errCategory, setErrCategory] = useState<RazorpayErrorCategory>("unknown");
  const [refId, setRefId] = useState<string | null>(null);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [booking, setBooking] = useState<BookingRow | null>(null);
  const [bookingLoadError, setBookingLoadError] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const startedRef = useRef(false);
  const walletRequestRef = useRef<string | null>(null);
  const paymentRef = useRef<{ paymentId: string; orderId: string } | null>(null);

  

  async function createBooking(paymentId: string | null, orderId: string) {
    setSaveFailed(false);
    try {
      const { data: userData } = await getAuthUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Not authenticated");

      const scheduled_date =
        slot.mode === "later" ? new Date(slot.day).toISOString().slice(0, 10) : null;
      const scheduled_time_slot =
        slot.mode === "later" ? `${slot.slotLabel} (${slot.slotRange})` : null;

      let booking_lat = address.latitude ?? null;
      let booking_lng = address.longitude ?? null;
      let coordSource: "address" | "address-refetch" | "gps" | "none" = "address";

      // Safety net #1: cached address may lack coords. Re-fetch fresh from DB.
      if ((booking_lat == null || booking_lng == null) && address.id) {
        console.warn(
          `[booking] Selected address ${address.id} missing coords in-memory; re-fetching from DB`,
        );
        const { data: freshAddr } = await supabase
          .from("addresses")
          .select("latitude, longitude")
          .eq("id", address.id)
          .maybeSingle();
        if (freshAddr?.latitude != null && freshAddr?.longitude != null) {
          booking_lat = freshAddr.latitude;
          booking_lng = freshAddr.longitude;
          coordSource = "address-refetch";
        }
      }

      // No GPS fallback: the address must carry coords from the trusted map pin.

      if (booking_lat == null || booking_lng == null) {
        throw new Error(
          "We couldn't confirm your address location — please try selecting your address again.",
        );
      }

      console.info(
        `[booking] Creating booking with coords from ${coordSource} (${booking_lat}, ${booking_lng})`,
      );

      const { data, error } = await supabase
        .from("bookings")
        .insert({
          user_id: uid,
          address_id: address.id,
          price_option_id: service.id,
          service_duration_minutes: service.duration_minutes,
          service_label: service.duration_label,
          price: service.price,
          slot_type: slot.mode === "now" ? "now" : "scheduled",
          scheduled_date,
          scheduled_time_slot,
          status: "confirmed",
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId || null,
          booking_lat,
          booking_lng,
          customer_note: note.trim().slice(0, 300) || null,
          ...(isSolar ? { solar_system_kw: solarKw, service_category_id: service.service_category_id ?? null } : {}),
        } as never)
        .select(
          "id, service_label, service_duration_minutes, price, slot_type, scheduled_date, scheduled_time_slot, razorpay_payment_id",
        )
        .single();


      if (error) {
        const msg = (error.message || "").toLowerCase();
        if (msg.includes("booking_lat") || msg.includes("booking_lng") || msg.includes("coord")) {
          throw new Error(
            "We couldn't confirm your address location — please try selecting your address again.",
          );
        }
        throw error;
      }

      setBookingId(data.id);
      setBooking(data as BookingRow);

      // Referral reward is credited automatically by the database trigger
      // when the booking reaches 'completed'. No client call needed.



      // Auto-advance from 'confirmed' -> 'accepted' so the expert broadcast
      // fires without a manual staff Accept in Command Center. The RPC writes
      // both audit_logs rows atomically (system_payment_confirmed +
      // system_auto_accept). If it fails, the booking stays in 'confirmed'
      // and staff can still Accept manually as a fallback.
      const { error: acceptErr } = await supabase.rpc(
        "system_accept_booking_after_payment",
        { _booking_id: data.id },
      );
      if (acceptErr) {
        console.error(
          "[booking] Auto-accept after payment failed; booking left in 'confirmed' for staff fallback:",
          acceptErr,
        );
      }

      setSaveFailed(false);
    } catch (e) {
      console.error("Failed to create booking record:", e);
      // The server-side webhook safety net may already have created the
      // booking for this payment (which also makes our insert fail on the
      // unique order id). Look it up before showing an error.
      const recovered = await findBookingForPayment(orderId, paymentId ?? "");
      if (recovered) {
        setBookingId(recovered.id);
        setBooking(recovered);
        setBookingLoadError(null);
        setSaveFailed(false);
        return;
      }
      setBookingLoadError(null);
      setSaveFailed(true);
    }
  }

  /** Find a booking already created for this payment (client insert race or webhook). */
  async function findBookingForPayment(orderId: string, paymentId: string) {
    const filter = paymentId
      ? `razorpay_order_id.eq.${orderId},razorpay_payment_id.eq.${paymentId}`
      : `razorpay_order_id.eq.${orderId}`;
    const { data, error } = await supabase
      .from("bookings")
      .select(
        "id, service_label, service_duration_minutes, price, slot_type, scheduled_date, scheduled_time_slot, razorpay_payment_id",
      )
      .or(filter)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.error("Booking lookup by payment failed:", error);
      return null;
    }
    return (data as BookingRow | null) ?? null;
  }

  async function retrySaveBooking() {
    const p = paymentRef.current;
    if (!p || retrying) return;
    setRetrying(true);
    try {
      await createBooking(p.paymentId, p.orderId);
    } finally {
      setRetrying(false);
    }
  }

  async function startCheckout() {
    setStatus("loading");
    setErrCategory("unknown");
    setRefId(null);
    setBookingLoadError(null);
    let rzpOrderId: string | null = null;
    let solarOrder: Awaited<ReturnType<typeof createSolarPaymentOrder>> | null = null;
    const svcKey = slot.serviceKey ?? "clean";
    try {
      const receipt = `bk_${Date.now()}`;

      // Re-check opening hours right before payment: the customer may have
      // waited on this screen. Instant jobs must finish before closing time.
      if (slot.mode === "now") {
        const { data: gate, error: gateErr } = await supabase.rpc(
          "service_instant_allowed" as never,
          withCity({ _service_key: svcKey, _duration_minutes: Number(service.duration_minutes) || 60 }) as never,
        );
        const g = gate as { ok?: boolean; close_time?: string | null } | null;
        if (!gateErr && g && g.ok === false) {
          const close = formatClockLabel(g.close_time) ?? "";
          toast(
            close
              ? `Service ${close} tak hi available hai. Kripya aage ka slot schedule karein.`
              : "Abhi service band hai. Kripya aage ka slot schedule karein.",
            { position: "top-center" },
          );
          (onSlotUnavailable ?? onBack)();
          return;
        }
      }

      // Final gate right before Razorpay: Book Now paused / slot Fully Booked.
      {
        const lang = readLangOutsideReact();
        if (slot.mode === "now") {
          const { data: on, error: onErr } = await supabase.rpc(
            "app_book_now_allowed" as never,
            { _service_key: svcKey, _city_id: getCustomerCityId() } as never,
          );
          if (!onErr && (on as { allowed?: boolean } | null)?.allowed === false) {
            toast(
              lang === "mr"
                ? "सध्या इन्स्टंट बुकिंग पूर्ण भरले आहेत. कृपया पुढील वेळ निवडा."
                : "High demand ki wajah se Book Now abhi band hai. Kripya aage ka time schedule karein.",
              { position: "top-center" },
            );
            (onSlotUnavailable ?? onBack)();
            return;
          }
        } else {
          const day = new Date(slot.day).toISOString().slice(0, 10);
          const mins = Number(slot.slotId); // minutes since midnight
          if (!Number.isFinite(mins) || !isHourBookable(day, mins)) {
            toast(lang === "mr" ? "कृपया पुढील उपलब्ध वेळ निवडा." : "Please select a later available slot.");
            (onSlotUnavailable ?? onBack)();
            return;
          }
          const full = await fetchAppFullySlots(svcKey, day, day);
          if (
            Number.isFinite(mins) &&
            full.has(`${day}|${mins}`)
          ) {
            toast(
              lang === "mr"
                ? "हा स्लॉट पूर्ण भरला आहे. कृपया दुसरा स्लॉट निवडा."
                : "This slot is fully booked. Please select another slot.",
              { position: "top-center" },
            );
            (onSlotUnavailable ?? onBack)();
            return;
          }
        }
      }

      // Wallet covers the whole bill: pay from wallet on the server, no Razorpay.
      if (redeemCoins || (coupon?.discount ?? 0) >= service.price) {
        walletRequestRef.current ??= crypto.randomUUID();
        const { data: w, error: wErr } = await supabase.rpc("app_create_booking_wallet" as never, {
          _payload: {
            request_id: walletRequestRef.current,
            address_id: address.id ?? null,
            price_option_id: service.id,
            service_category_id: service.service_category_id ?? null,
            service_label: service.duration_label,
            slot_type: slot.mode === "now" ? "now" : "scheduled",
            scheduled_date: slot.mode === "later" ? new Date(slot.day).toISOString().slice(0, 10) : null,
            scheduled_time_slot: slot.mode === "later" ? `${slot.slotLabel} (${slot.slotRange})` : null,
            booking_lat: address.latitude ?? null,
            booking_lng: address.longitude ?? null,
            city_id: getCustomerCityId(),
            coupon_code: coupon?.code ?? null,
            customer_note: note.trim().slice(0, 300) || null,
            ...(isSolar ? { solar_system_kw: solarKw } : {}),
          },
        } as never);
        const wid = (w as { booking_id?: string } | null)?.booking_id;
        if (!wErr && wid) {
          void supabase.rpc("system_accept_booking_after_payment", { _booking_id: wid });
          onTrackBooking(wid);
          return;
        }
        if (wErr && !/INSUFFICIENT_BALANCE/i.test(wErr.message)) throw new Error(wErr.message);
        if (!wErr) throw new Error("Booking could not be confirmed. Please retry.");
        // Not enough in the wallet: partial wallet through Razorpay as before.
      }

      // Clean Solar: price depends on the system size, so the order is quoted on our server.
      if (isSolar) {
        if (solarKw == null || slot.mode !== "later") throw new Error("Please choose your solar system size and a slot.");
        const r = await createSolarPaymentOrder({
          data: {
            solar_system_kw: solarKw,
            coupon_code: coupon?.code ?? null,
            redeem_coins: redeemCoins === true,
            request_id: walletRequestRef.current,
            receipt,
            city_id: getCustomerCityId() ?? null,
            draft: {
              address_id: address.id ?? null,
              service_label: service.duration_label,
              scheduled_date: new Date(slot.day).toISOString().slice(0, 10),
              scheduled_time_slot: `${slot.slotLabel} (${slot.slotRange})`,
              booking_lat: address.latitude ?? null,
              booking_lng: address.longitude ?? null,
              customer_note: note.trim().slice(0, 300) || null,
            },
          },
        });
        if (!r.ok) {
          if (r.error === "SERVICE_CLOSED") {
            const lang = readLangOutsideReact();
            toast((lang === "mr" ? r.message_mr : r.message_en) ||
              (lang === "mr" ? "ही वेळ उपलब्ध नाही. कृपया दुसरी वेळ निवडा." : "This time is not available. Please select another slot."), { position: "top-center" });
            (onSlotUnavailable ?? onBack)();
            return;
          }
          throw new Error("Could not start the payment. Please retry.");
        }
        solarOrder = r;
      }
      const { data, error } = solarOrder
        ? { data: solarOrder as Record<string, unknown> & { order_id?: string; key_id?: string; free?: boolean; amount?: number; booking_id?: string }, error: null }
        : await supabase.functions.invoke(
        "create-razorpay-order",
        {
          body: {
            item_id: service.id ?? null,
            service_duration_minutes: service.duration_minutes,
            currency: "INR",
            receipt,
            purpose: "booking",
            coupon_code: coupon?.code ?? null,
            redeem_coins: redeemCoins === true,
            request_id: walletRequestRef.current,
            // Saved server-side so the booking can be recovered automatically
            // if this device fails to write it after a successful payment.
            booking_draft: {
              address_id: address.id ?? null,
              price_option_id: service.id,
              service_duration_minutes: service.duration_minutes,
              service_label: service.duration_label,
              slot_type: slot.mode === "now" ? "now" : "scheduled",
              scheduled_date:
                slot.mode === "later"
                  ? new Date(slot.day).toISOString().slice(0, 10)
                  : null,
              scheduled_time_slot:
                slot.mode === "later"
                  ? `${slot.slotLabel} (${slot.slotRange})`
                  : null,
              booking_lat: address.latitude ?? null,
              booking_lng: address.longitude ?? null,
              customer_note: note.trim().slice(0, 300) || null,
            },
          },
        },
      );
      if (error) {
        // Slot / service closed on the server: send the customer back to pick
        // another time instead of a generic "Payment failed" loop.
        let body: { error?: string; reason_code?: string; message_en?: string | null; message_mr?: string | null } | null = null;
        try {
          const ctx = (error as { context?: Response }).context;
          if (ctx && typeof ctx.clone === "function") body = await ctx.clone().json();
        } catch {
          /* not JSON */
        }
        if (body?.error === "SERVICE_CLOSED") {
          const lang = readLangOutsideReact();
          const msg =
            body.reason_code === "slot_full"
              ? lang === "mr"
                ? "हा स्लॉट नुकताच पूर्ण भरला. कृपया पुढील वेळ निवडा. पैसे कापले गेले नाहीत."
                : "This slot just got fully booked. Please select a later slot. No money was charged."
              : (lang === "mr" ? body.message_mr : body.message_en) ||
                (lang === "mr" ? "ही वेळ उपलब्ध नाही. कृपया दुसरी वेळ निवडा." : "This time is not available. Please select another slot.");
          toast(msg, { position: "top-center" });
          (onSlotUnavailable ?? onBack)();
          return;
        }
        throw new Error(error.message);
      }
      if (!data?.order_id || (!data?.key_id && data?.free !== true)) {
        throw new Error("Invalid order response");
      }

      rzpOrderId = data.order_id as string;

      // Fully discounted bill (₹0): skip the payment gateway entirely, but
      // still record a payment reference so the order counts as paid
      // (dispatch, Command Center board, tracking).
      if (data.free === true || Number(data.amount) === 0) {
        if (typeof data.booking_id === "string") {
          onTrackBooking(data.booking_id);
          return;
        }
        paymentRef.current = { paymentId: rzpOrderId, orderId: rzpOrderId };
        setStatus("success");
        void createBooking(rzpOrderId, rzpOrderId);
        return;
      }

      const prefill = await getPaymentPrefill();

      const resp = await payWithRazorpay({
        key: data.key_id,
        order_id: data.order_id,
        amount: data.amount,
        currency: data.currency,
        description: service.duration_label,
        contact: prefill.contact,
        email: prefill.email,
        customerName: prefill.name,
      });

      paymentRef.current = {
        paymentId: resp.razorpay_payment_id,
        orderId: resp.razorpay_order_id,
      };
      setStatus("success");
      void createBooking(resp.razorpay_payment_id, resp.razorpay_order_id);
    } catch (e) {
      const err = toPaymentError(e);
      // Raw detail: console + server log only, never the screen.
      console.error("Razorpay checkout error", err.category, err.parsed, e);
      void logPaymentFailure({
        data: {
          razorpay_order_id: rzpOrderId,
          purpose: "booking",
          category: err.category,
          raw: err.parsed.raw,
          parsed: { ...err.parsed } as Record<string, unknown>,
        },
      }).catch(() => {});

      // Payment did not go through — give any held coins and coupon back
      // straight away, so the customer can retry with the same coupon.
      await releaseMyCoins(rzpOrderId);
      await releaseMyCoupon(rzpOrderId);

      if (err.category === "cancelled") {
        toast(t("payment.cancelledToast"));
        onBack();
        return;
      }
      setErrCategory(err.category);
      setRefId(paymentRefId(rzpOrderId));
      setStatus("failed");
    }
  }


  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    startCheckout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-navigate to tracking only once the booking actually exists.
  useEffect(() => {
    if (status !== "success" || !bookingId) return;
    const t = setTimeout(() => onTrackBooking(bookingId), 3000);
    return () => clearTimeout(t);
  }, [status, bookingId, onTrackBooking]);

  // If the client-side save failed, keep polling for the booking the payment
  // webhook creates server-side, so the customer still lands on tracking.
  useEffect(() => {
    if (status !== "success" || bookingId || !saveFailed) return;
    const p = paymentRef.current;
    if (!p) return;
    let cancelled = false;
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      if (tries > 20) {
        clearInterval(timer);
        return;
      }
      const found = await findBookingForPayment(p.orderId, p.paymentId);
      if (cancelled || !found) return;
      clearInterval(timer);
      setBookingId(found.id);
      setBooking(found);
      setSaveFailed(false);
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, bookingId, saveFailed]);

  // Re-fetch booking by id (supports refresh scenarios in-session)
  useEffect(() => {
    if (!bookingId) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select(
          "id, service_label, service_duration_minutes, price, slot_type, scheduled_date, scheduled_time_slot, razorpay_payment_id",
        )
        .eq("id", bookingId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        console.error("Failed to fetch booking:", error);
        setBookingLoadError(
          "Booking save ho gayi hai, par details load nahi ho payi — 'My Bookings' mein dekhein.",
        );
        return;
      }
      if (data) setBooking(data as BookingRow);
    })();
    return () => {
      cancelled = true;
    };
  }, [bookingId]);

  const displayLabel = translateCatalog(
    booking?.service_label ?? service.duration_label,
    readLangOutsideReact(),
  );
  const displayPrice =
    booking?.total_amount && Number(booking.total_amount) > 0
      ? Number(booking.total_amount)
      : billBreakdown(
          Number(booking?.price ?? service.price),
          gstPercent,
          coupon?.discount ?? 0,
        ).total;
  const displayWhen = booking
    ? booking.slot_type === "now"
      ? t("payment.nowArriving")
      : `${booking.scheduled_date ?? ""} · ${booking.scheduled_time_slot ?? ""}`
    : slot.mode === "now"
      ? t("payment.nowArriving")
      : `${slot.day} · ${slot.slotLabel} (${slot.slotRange})`;
  const displayPaymentId =
    booking?.razorpay_payment_id ?? paymentRef.current?.paymentId ?? null;

  return (
    <main className="min-h-screen w-full bg-background">
      <div className="mx-auto w-full max-w-md px-5 pt-6">
        {status !== "success" && (
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              aria-label={t("common.back")}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card"
            >
              <ArrowLeft className="h-5 w-5 text-foreground" />
            </button>
            <h1 className="text-base font-bold text-foreground">{t("payment.title")}</h1>
          </div>
        )}

        {status === "loading" && (
          <div className="mt-24 flex flex-col items-center gap-4">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">
              {t("payment.opening")}
            </p>
          </div>
        )}

        {status === "success" && (
          <div className="mt-16 flex flex-col items-center text-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-primary/10 animate-logo-in">
              <CheckCircle2 className="h-16 w-16 text-primary" />
            </div>
            <h2 className="mt-6 text-2xl font-bold text-foreground">
              {t("payment.confirmed")}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("payment.success")}
            </p>
            {displayPaymentId && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("payment.paymentId", { id: displayPaymentId })}
              </p>
            )}
            {bookingId && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("payment.bookingId", { id: bookingId.slice(0, 8) })}
              </p>
            )}

            {bookingLoadError && (
              <div className="mt-4 flex w-full items-start gap-2 rounded-[14px] border border-border bg-card p-3 text-left">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <p className="text-xs text-muted-foreground">
                  {bookingLoadError}
                </p>
              </div>
            )}

            {saveFailed && !bookingId && (
              <div className="mt-4 w-full rounded-[14px] border border-destructive/40 bg-destructive/5 p-4 text-left">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <div>
                    <p className="text-sm font-bold text-foreground">
                      {t("payment.saveFailedTitle")}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("payment.saveFailedSub")}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => { void hapticImpact("medium"); void retrySaveBooking(); }}
                  disabled={retrying}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-[12px] bg-primary px-4 py-3 text-sm font-bold text-primary-foreground transition active:scale-[0.99] disabled:opacity-60"
                >
                  {retrying && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t("payment.saveRetry")}
                </button>
              </div>
            )}

            <section className="mt-8 w-full rounded-[18px] border border-border bg-card p-5 text-left">
              <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                {t("payment.service")}
              </div>
              <div className="mt-1 text-base font-bold text-foreground">
                {displayLabel}
              </div>
              {service.subtitle && (
                <div className="text-xs text-muted-foreground">
                  {service.subtitle}
                </div>
              )}

              <div className="mt-4 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                {t("common.when")}
              </div>
              <div className="mt-1 text-sm text-foreground">{displayWhen}</div>

              <div className="mt-4 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                {t("common.address")}
              </div>
              <div className="mt-1 text-sm text-foreground">
                {address.label || t("address.fallbackLabel")}
              </div>
              <div className="text-xs text-muted-foreground">
                {address.full_address}
              </div>

              <div className="my-4 h-px bg-border" />
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-foreground">
                  {t("payment.totalPaid")}
                </span>
                <span className="text-sm font-bold text-foreground">
                  {t("common.rupees", { amount: displayPrice })}
                </span>
              </div>
            </section>

            <button
              onClick={onDone}
              className="mt-8 w-full rounded-[14px] bg-primary px-4 py-3.5 text-sm font-bold text-primary-foreground transition active:scale-[0.99]"
            >
              {t("common.done")}
            </button>
          </div>
        )}

        {status === "failed" && (
          <div className="mt-16 flex flex-col items-center text-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-destructive/10">
              <XCircle className="h-16 w-16 text-destructive" />
            </div>
            <h2 className="mt-6 text-2xl font-bold text-foreground">
              {t("payment.failed")}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {t(paymentErrorKey(errCategory))}
            </p>
            {refId && (
              <p className="mt-2 text-xs text-muted-foreground/70">
                {t("payment.refId", { id: refId })}
              </p>
            )}
            <button
              onClick={() => { void hapticImpact("medium"); startCheckout(); }}
              className="mt-8 w-full rounded-[14px] bg-primary px-4 py-3.5 text-sm font-bold text-primary-foreground transition active:scale-[0.99]"
            >
              {t("payment.tryAgain")}
            </button>
            <button
              onClick={onBack}
              className="mt-3 w-full rounded-[14px] border border-border bg-card px-4 py-3.5 text-sm font-bold text-foreground"
            >
              {t("payment.backToSummary")}
            </button>
            {onOpenHelp && (
              <button
                onClick={onOpenHelp}
                className="mt-4 text-sm font-semibold text-primary underline-offset-2 hover:underline"
              >
                {t("payment.helpSupport")}
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
