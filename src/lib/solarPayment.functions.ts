import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = z.object({
  solar_system_kw: z.number().positive().max(1000),
  coupon_code: z.string().max(40).nullable(),
  redeem_coins: z.boolean(),
  request_id: z.string().uuid().nullable(),
  receipt: z.string().min(1).max(40),
  city_id: z.string().uuid().nullable(),
  draft: z.object({
    address_id: z.string().uuid().nullable(),
    service_label: z.string().min(1).max(120),
    scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    scheduled_time_slot: z.string().min(1).max(80),
    booking_lat: z.number().nullable(),
    booking_lng: z.number().nullable(),
    customer_note: z.string().max(300).nullable(),
  }),
});

/** Creates the Razorpay order for a Clean Solar booking with the server-quoted price. */
export const createSolarPaymentOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data, context }) => {
    const { createSolarOrder } = await import("./solarPayment.server");
    const sb = context.supabase as unknown as { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };
    return createSolarOrder(data, context.userId, (fn, args) => sb.rpc(fn, args));
  });
