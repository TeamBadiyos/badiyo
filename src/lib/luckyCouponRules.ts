/** Pure Lucky Draw prize-coupon rules (no app imports, testable). */
export type LuckyCouponStatus = "active" | "used" | "expired";
export type LuckyCoupon = { couponId: string; code: string; expiresAt: string | null; status: LuckyCouponStatus };

/** Minimum Home Maid booking length for the prize coupon; the server enforces the same rule. */
export const LUCKY_MIN_MINUTES = 120;

export const isLuckyHourCode = (code: string | null | undefined) => /^BDYHOUR/i.test((code ?? "").trim());

type CouponBooking = { id?: string | null; service_category_id?: string | null; duration_minutes: number; price: number };

/** An applied prize quote belongs to these booking inputs, not to the next edited booking. */
export function shouldResetLuckyCoupon(code: string | null | undefined, previous: CouponBooking | null, next: CouponBooking): boolean {
  return isLuckyHourCode(code) && (!previous ||
    previous.id !== next.id || previous.service_category_id !== next.service_category_id ||
    previous.duration_minutes !== next.duration_minutes || previous.price !== next.price);
}

/** Map the server status to what the customer sees. Cancelled prizes are hidden (null). */
export function luckyStatus(raw: string, expiresAt: string | null, now = Date.now()): LuckyCouponStatus | null {
  if (raw === "Cancelled") return null;
  if (raw === "Used") return "used";
  if (raw === "Expired" || (expiresAt && new Date(expiresAt).getTime() <= now)) return "expired";
  return "active";
}

/** Reason shown when a prize coupon is refused at checkout. */
export function luckyRefusal(reason: string | null | undefined, durationMinutes: number | null | undefined): "min_duration" | null {
  if (reason === "not_applicable" && Number(durationMinutes ?? 0) < LUCKY_MIN_MINUTES) return "min_duration";
  return null;
}

