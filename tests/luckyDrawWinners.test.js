import { describe, expect, it } from "bun:test";
import { publishedWinnerLists, maskWinnerPhone } from "../src/lib/luckyDrawWinners.ts";

describe("published winner separation", () => {
  const raw = [
    ...Array.from({ length: 100 }, (_, i) => ({ prize_type: "lucky_draw", name: `Draw ${i}`, ticket_no: `BDY-${i}`, phone: "9423232396" })),
    ...Array.from({ length: 10 }, (_, i) => ({ prize_type: "leaderboard", name: `Leader ${i}`, rank: i + 1, prize_name: "Prize", phone: "9423232396" })),
  ];
  it("keeps all 100 lucky draw winners separate from 10 leaderboard winners", () => {
    const lists = publishedWinnerLists(raw, true);
    expect(lists.draw.length).toBe(100);
    expect(lists.leaderboard.length).toBe(10);
    expect(lists.draw.every(w => w.prizeType === "lucky_draw")).toBe(true);
    expect(lists.leaderboard[0]?.rank).toBe(1);
    expect(lists.leaderboard[0]?.prize).toBe("Prize");
  });
  it("never shows unpublished or unclassified winners", () => {
    expect(publishedWinnerLists(raw, false).winners).toEqual([]);
    expect(publishedWinnerLists([{ name: "Unknown" }], true).winners).toEqual([]);
  });
  it("keeps phones masked for both lists", () => {
    expect(maskWinnerPhone("+91 94232 32396")).toBe("******2396");
    expect(maskWinnerPhone("******2396")).toBe("******2396");
    expect(publishedWinnerLists(raw, true).winners.every(w => w.phone === "******2396")).toBe(true);
  });
});