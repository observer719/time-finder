/**
 * Scoring and ranking for Time Finder. The single source used by the API, the UI and the MCP tools.
 *
 * score(d) = Σ_p w(s_p,d), with w(free) = w_free (default 1), w(maybe) = w_maybe (default 0.5),
 * w(busy) = w(unknown) = 0.
 *
 * Ranking, highest first:
 *   1. Days with zero busy among must-come people.
 *   2. Highest score.
 *   3. Most free (fewer maybes wins a tie).
 *   4. Fewest unknowns.
 *   5. Earliest date.
 */
import { addDays, isWeekend, weekdayOf } from "./dates";

export type ScoreState = "free" | "maybe" | "busy";

export interface ScorePerson {
  id: string;
  name: string;
  must_come?: boolean;
}

export interface ScoreResponse {
  participant_id: string;
  date: string;
  state: ScoreState;
  /** A12: optional time window, 'HH:MM'. */
  from?: string | null;
  to?: string | null;
}

export interface ScoreWeights {
  free: number;
  maybe: number;
}

export interface DayStat {
  date: string;
  /** A48: the last day, on a run of days. Absent on a single day. */
  end?: string;
  score: number;
  free: number;
  maybe: number;
  busy: number;
  unknown: number;
  must_come_busy: number;
  meets_min: boolean;
  people: { free: string[]; maybe: string[]; busy: string[]; unknown: string[] };
  /**
   * A12: when everyone free that day has given times, the window they all share ('HH:MM'; to '24:00' = midnight),
   * or null when free people's times don't overlap. Absent when nobody free gave a time (all day).
   */
  shared_window?: { from: string; to: string } | null;
}

/** Overlap of the free people's windows on one day. Missing from = 00:00, missing to = 24:00. */
export function sharedWindow(windows: { from?: string | null; to?: string | null }[]): { from: string; to: string } | null | undefined {
  if (!windows.length || windows.every((w) => !w.from && !w.to)) return undefined;
  const from = windows.reduce((m, w) => (w.from && w.from > m ? w.from : m), "00:00");
  const to = windows.reduce((m, w) => (w.to && w.to < m ? w.to : m), "24:00");
  return from < to ? { from, to } : null;
}

export const DEFAULT_WEIGHTS: ScoreWeights = { free: 1, maybe: 0.5 };

export function weightOf(state: ScoreState | undefined, w: ScoreWeights): number {
  if (state === "free") return w.free;
  if (state === "maybe") return w.maybe;
  return 0;
}

/** Per-day statistics. `people` arrays hold participant ids, in the input order. */
export function dayStats(
  dates: string[],
  people: ScorePerson[],
  responses: ScoreResponse[],
  weights: ScoreWeights = DEFAULT_WEIGHTS,
  minPeople = 0,
): DayStat[] {
  const byKey = new Map<string, ScoreState>();
  const win = new Map<string, { from?: string | null; to?: string | null }>();
  for (const r of responses) {
    byKey.set(`${r.participant_id}|${r.date}`, r.state);
    if (r.from || r.to) win.set(`${r.participant_id}|${r.date}`, { from: r.from, to: r.to });
  }
  return dates.map((date) => {
    const stat: DayStat = {
      date, score: 0, free: 0, maybe: 0, busy: 0, unknown: 0, must_come_busy: 0, meets_min: false,
      people: { free: [], maybe: [], busy: [], unknown: [] },
    };
    for (const p of people) {
      const s = byKey.get(`${p.id}|${date}`);
      stat.score += weightOf(s, weights);
      const bucket = s ?? "unknown";
      stat[bucket] += 1;
      stat.people[bucket].push(p.id);
      if (p.must_come && s === "busy") stat.must_come_busy += 1;
    }
    stat.score = Math.round(stat.score * 1000) / 1000;
    const sw = sharedWindow(stat.people.free.map((id) => win.get(`${id}|${date}`) ?? {}));
    if (sw !== undefined) stat.shared_window = sw;
    stat.meets_min = stat.free >= minPeople;
    return stat;
  });
}

/**
 * A48: every run of `length` days in a row, as one entry each. A person is free for a run only if they're free on every
 * day of it. One busy day makes them busy, then one unanswered day makes them unanswered, then one maybe makes them maybe.
 * `startOn` (0 = Sunday) keeps only runs starting on that weekday.
 */
export function runStats(days: DayStat[], length: number, opts: { weights?: ScoreWeights; mustCome?: string[]; minPeople?: number; startOn?: number | null } = {}): DayStat[] {
  const w = opts.weights ?? DEFAULT_WEIGHTS, must = new Set(opts.mustCome ?? []), byDate = new Map(days.map((d) => [d.date, d]));
  return days.flatMap((first) => {
    if (opts.startOn != null && weekdayOf(first.date) !== opts.startOn) return [];
    const run = Array.from({ length }, (_, i) => byDate.get(addDays(first.date, i)));
    if (run.some((d) => !d)) return [];
    const people: DayStat["people"] = { free: [], maybe: [], busy: [], unknown: [] };
    const on = run.map((d) => ({ busy: new Set(d!.people.busy), unknown: new Set(d!.people.unknown), maybe: new Set(d!.people.maybe) }));
    const order = [...first.people.free, ...first.people.maybe, ...first.people.busy, ...first.people.unknown];
    for (const id of order) people[(["busy", "unknown", "maybe"] as const).find((k) => on.some((d) => d[k].has(id))) ?? "free"].push(id);
    const free = people.free.length, maybe = people.maybe.length;
    return [{
      date: first.date, end: addDays(first.date, length - 1), score: Math.round((free * w.free + maybe * w.maybe) * 1000) / 1000,
      free, maybe, busy: people.busy.length, unknown: people.unknown.length,
      must_come_busy: people.busy.filter((id) => must.has(id)).length, meets_min: free >= (opts.minPeople ?? 0), people,
    }];
  });
}

export function compareDays(a: DayStat, b: DayStat): number {
  const aClear = a.must_come_busy === 0 ? 0 : 1;
  const bClear = b.must_come_busy === 0 ? 0 : 1;
  if (aClear !== bClear) return aClear - bClear;
  if (a.end && b.end) {
    // A48: for a trip, people free the whole time matter most, then maybes, then the fewest who can't come.
    return b.free - a.free || b.maybe - a.maybe || a.busy - b.busy || a.date.localeCompare(b.date);
  }
  if (a.score !== b.score) return b.score - a.score;
  if (a.free !== b.free) return b.free - a.free;
  if (a.unknown !== b.unknown) return a.unknown - b.unknown;
  return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
}

export interface RankOptions {
  limit?: number;
  min?: number;
  weekendsOnly?: boolean;
  fromDate?: string;
  mustComeOnly?: boolean;
}

/** Ranked days. `min` drops days with fewer than `min` free people. */
export function rankDays(stats: DayStat[], opts: RankOptions = {}): DayStat[] {
  let list = stats.slice();
  if (opts.weekendsOnly) list = list.filter((d) => isWeekend(d.date) || (d.end !== undefined && (isWeekend(d.end) || addDays(d.date, 6) <= d.end || weekdayOf(d.date) > weekdayOf(d.end))));
  if (opts.fromDate) list = list.filter((d) => d.date >= opts.fromDate!);
  if (opts.min) list = list.filter((d) => d.free >= opts.min!);
  if (opts.mustComeOnly) list = list.filter((d) => d.must_come_busy === 0);
  list.sort(compareDays);
  return opts.limit ? list.slice(0, opts.limit) : list;
}

/** Convenience: stats + ranking in one call. */
export function bestDays(
  dates: string[],
  people: ScorePerson[],
  responses: ScoreResponse[],
  weights: ScoreWeights = DEFAULT_WEIGHTS,
  opts: RankOptions & { minPeople?: number } = {},
): DayStat[] {
  return rankDays(dayStats(dates, people, responses, weights, opts.minPeople ?? 0), opts);
}
