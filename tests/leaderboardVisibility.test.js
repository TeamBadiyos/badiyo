import { describe, expect, it } from "bun:test";
import { LEADERBOARD_MAX_RANK, visibleLeaderboard } from "../src/lib/leaderboardVisibility.ts";

describe("full leaderboard top 250", () => {
  const rows = Array.from({ length: 300 }, (_, i) => ({ rank: i + 1, name: `User ${i + 1}`, referrals: 300 - i }));

  it("shows ranks 1–250 only without changing their data", () => {
    const result = visibleLeaderboard(rows, null);
    expect(LEADERBOARD_MAX_RANK).toBe(250);
    expect(result.rows).toEqual(rows.slice(0, 250));
    expect(result.rows.at(-1)?.rank).toBe(250);
    expect(rows.length).toBe(300);
  });

  it("hides the logged-in user when their rank is below 250", () => {
    expect(visibleLeaderboard(rows, { rank: 251, name: "You", referrals: 1 }).me).toBeNull();
  });

  it("keeps the logged-in user's row at rank 250 unchanged", () => {
    const me = { rank: 250, name: "You", referrals: 2 };
    expect(visibleLeaderboard(rows, me).me).toBe(me);
  });
});