/** Poll results (A40). The only place votes are counted, so the pages, the API and AI tools always agree. */
export type PollKind = "single" | "multi" | "rank";
export interface PollTally { id: string; votes: number; points: number; average: number | null }

/**
 * Pick-one and pick-any polls: one point a vote. Ranked polls use Borda: with n options, first place gets n - 1 points
 * and last gets 0. `average` is the mean place among people who ranked it, so 1 is best. An option someone hasn't ranked gets nothing.
 */
export function tallyPoll(kind: PollKind, options: string[], ballots: string[][]): PollTally[] {
  return options.map((id) => {
    const places = ballots.map((b) => b.indexOf(id)).filter((i) => i >= 0);
    const points = kind === "rank" ? places.reduce((sum, i) => sum + options.length - 1 - i, 0) : places.length;
    const average = kind === "rank" && places.length ? Math.round((places.reduce((sum, i) => sum + i + 1, 0) / places.length) * 10) / 10 : null;
    return { id, votes: places.length, points, average };
  });
}

/** The option or options in front. Empty when nobody has voted. */
export function pollLeaders(tally: PollTally[]): string[] {
  const most = Math.max(0, ...tally.map((t) => t.points));
  return most ? tally.filter((t) => t.points === most).map((t) => t.id) : [];
}
