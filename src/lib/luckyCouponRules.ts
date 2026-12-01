/** Pure Lucky Draw prize-coupon rules (no app imports, testable). */
export type LuckyCouponStatus = "active" | "used" | "expired";
export type LuckyCoupon = { couponId: string; code: string; expiresAt: string | null; status: LuckyCouponStatus };

/** Minimum Home Maid booking length for the prize coupon; the server enforces the same rule. */
export const LUCKY_MIN_MINUTES = 120;

export const isLuckyHourCode = (code: string | null | undefined) => /^BDYHOUR/i.test((code ?? "").trim());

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

