import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Public map-pin check: exposes serviceability only, never customer or zone data. */
export const checkPublicCourierLocation = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    lat: z.number().finite().min(-90).max(90),
    lng: z.number().finite().min(-180).max(180),
  }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("courier_check_serviceability" as never, {
      _lat: data.lat, _lng: data.lng,
    } as never);
    if (error) throw new Error("Couldn't check the parcel service area. Please try again.");
    return { serviceable: (result as { serviceable?: boolean } | null)?.serviceable === true };
  });