import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { publishedWinnerLists } from "@/lib/luckyDrawWinners";

// Guest (signed-out) read of the public contest info only: campaign, prizes,
// enrolled count (if shown) and published winners with masked names.
// The customer RPCs are not executable without a user session, so this
// builds the same public shape server-side. No personal data is returned.
export const guestLuckyDrawStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: c, error } = await db
    .from("lucky_draw_campaigns")
    .select("*")
    .eq("is_active", true)
    .maybeSingle();
  if (error) {
    console.error("[guest contest]", error.message);
    throw new Error("Could not load the contest");
  }
  if (!c) return JSON.stringify(null);
  const [{ count }, { data: prizes }] = await Promise.all([
    db.from("lucky_draw_enrolments").select("id", { count: "exact", head: true }).eq("campaign_id", c.id),
    db
      .from("lucky_draw_prizes")
      .select("id, prize_type, name, photo_url, value_inr, quantity, rank_from, rank_to, sort_no")
      .eq("campaign_id", c.id)
      .order("prize_type")
      .order("sort_no")
      .order("rank_from"),
  ]);
  const winners = publishedWinnerLists(c.published_winners, c.winners_published === true).winners;
  return JSON.stringify({
    id: c.id,
    title: c.title,
    description: c.description,
    banner_url: c.banner_url,
    start_at: c.start_at,
    end_at: c.end_at,
    enrolment_target: c.enrolment_target,
    enrolled_count: c.show_enrolled_count ? count ?? 0 : null,
    show_leaderboard: c.show_leaderboard,
    referral_bonus_enabled: c.referral_bonus_enabled,
    winners_published: c.winners_published,
    my: null,
    prizes: (prizes ?? []).map((p: any) => ({
      type: p.prize_type,
      name: p.name,
      photo_url: p.photo_url,
      value_inr: p.value_inr,
      quantity: p.quantity,
      rank_from: p.rank_from,
      rank_to: p.rank_to,
    })),
    winners,
  });
});

// Leaderboard needs a signed-in view; guests see an empty list.
export const guestLuckyDrawLeaderboard = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ limit: z.number().int().min(1).max(200) }).parse(d))
  .handler(async () => JSON.stringify([]));
