/** Lucky Draw "Free 1 hour Booking" prize coupons (issued by Command Center). Browser-safe helpers. */
import { supabase } from "@/integrations/supabase/client";

import { luckyStatus, type LuckyCoupon } from "./luckyCouponRules";
export * from "./luckyCouponRules";

export async function fetchLuckyCoupons(): Promise<LuckyCoupon[]> {
  // Offline winners: pick up prizes held for this phone number first.
  await (supabase.rpc as unknown as (n: string) => Promise<unknown>)("my_coupon_claim_phone_grants").then(() => null, () => null);
  const { data, error } = await supabase.rpc("app_lucky_draw_coupons" as never);
  if (error) throw error;
  const rows = (Array.isArray(data) ? data : []) as Array<Record<string, unknown>>;
  return rows.flatMap((r) => {
    const expiresAt = (r.expires_at as string | null) ?? null;
    const status = luckyStatus(String(r.status ?? ""), expiresAt);
    return status ? [{ couponId: String(r.coupon_id), code: String(r.code), expiresAt, status }] : [];
  });
}
