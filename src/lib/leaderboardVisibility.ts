export const LEADERBOARD_MAX_RANK = 250;

/** Presentation only: preserve server ranks and hide rows outside the top 250. */
export function visibleLeaderboard<T extends { rank: number }>(rows: T[], me: T | null | undefined) {
  const visible = (row: T) => row.rank >= 1 && row.rank <= LEADERBOARD_MAX_RANK;
  return {
    rows: rows.filter(visible),
    me: me && visible(me) ? me : null,
  };
}