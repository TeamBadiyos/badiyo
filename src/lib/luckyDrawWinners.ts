export type LdWinner = {
  name: string;
  phone: string | null;
  prize: string | null;
  rank: number | null;
  ticketNo: string | null;
  prizeType: "lucky_draw" | "leaderboard";
};

/** Never pass an unmasked phone into a public winner card or response. */
export function maskWinnerPhone(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 ? `******${digits.slice(-4)}` : "**********";
}

export function publishedWinnerLists(raw: unknown, published: boolean) {
  const winners: LdWinner[] = [];
  if (published && Array.isArray(raw)) {
    for (const value of raw) {
      if (!value || typeof value !== "object") continue;
      const w = value as Record<string, unknown>;
      const type = w['prize_type'] ?? w['prizeType'] ?? w['type'];
      if (type !== "lucky_draw" && type !== "leaderboard") continue;
      const text = (v: unknown) => typeof v === "string" && v.trim() ? v : null;
      const name = (text(w['display_name']) ?? text(w['name']) ?? "Badiyos user")
        .replace(/[+\d]{6,}/g, "").trim().split(/\s+/);
      const first = name[0] || "Badiyos user";
      const last = name.length > 1 ? name[name.length - 1]?.charAt(0) : null;
      const rank = w['rank'] === null || w['rank'] === undefined ? null : Number(w['rank']);
      winners.push({
        prizeType: type,
        name: last ? `${first} ${last}.` : first,
        phone: maskWinnerPhone(w['masked_phone'] ?? w['phone_masked'] ?? w['phone']),
        prize: text(w['prize_name']) ?? text(w['prize']),
        rank: rank !== null && Number.isFinite(rank) ? rank : null,
        ticketNo: text(w['ticket_no']) ?? text(w['ticketNo']),
      });
    }
  }
  return {
    winners,
    draw: winners.filter(w => w.prizeType === "lucky_draw"),
    leaderboard: winners.filter(w => w.prizeType === "leaderboard"),
  };
}