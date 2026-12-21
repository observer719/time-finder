import { addDays } from "@timefinder/shared";
import { nextWeekends } from "../lib/weekends";
/** The sample month on the landing page, by Astra. Everything here is made up. */
const dayMs = 86_400_000;

// Use the visitor's calendar day, independent of the server time zone.
export function localDay(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

const events = [
  ["Beach day", "Cronulla Beach", "Cronulla NSW 2230"],
  ["Park picnic", "Centennial Park", "Centennial Park NSW 2021"],
  ["Weekend BBQ", "Bicentennial Park", "Sydney Olympic Park NSW 2127"],
  ["Games night", "Green Square", "Zetland NSW 2017"],
  ["Birthday lunch", "Darling Harbour", "Sydney NSW 2000"],
];
export function forecast(start: string) {
  // Daily deterministic shuffle so the illustration, agent example and planner agree.
  let seed = Math.imul(Math.floor(Date.parse(start) / dayMs), 2654435761) >>> 0;
  const next = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * max);
  };
  const [title, place, address] = events[next(events.length)];
  const weekends = nextWeekends(start);
  const best = weekends[next(weekends.length)];
  const entries = weekends.map((date) => {
    const ids = Array.from({ length: 8 }, (_, i) => i);
    for (let n = 7; n > 0; n--) {
      const j = next(n + 1);
      [ids[n], ids[j]] = [ids[j], ids[n]];
    }
    const count = date === best ? 6 : 2 + next(4);
    return {
      date,
      free: ids.slice(0, count),
      maybe: date === best || next(3) === 0 ? [ids[count]] : [],
      busy: next(4) === 0 ? [ids[7]] : [],
    };
  });
  return { title, place, address, start, end: addDays(start, 29), best, entries };
}

type Entry = ReturnType<typeof forecast>["entries"][number];
export interface Live { entries: Entry[]; best: string; changed: { date: string; person: number } | null }
export const liveStart = (example: ReturnType<typeof forecast>): Live => ({ entries: example.entries, best: example.best, changed: null });

/**
 * One made-up friend changes their mind about one day. No day moves more than 2 away from where it started,
 * so the month never fills up or empties. The highlight moves only when another day clearly wins.
 */
export function liveStep(now: Live, base: Entry[], random: () => number = Math.random): Live {
  const pick = (n: number) => Math.min(n - 1, Math.floor(random() * n));
  const i = pick(now.entries.length), day = now.entries[i], drift = day.free.length - base[i].free.length;
  const others = [...Array(8).keys()].filter((p) => !day.free.includes(p));
  const join = others.length > 0 && (drift <= -2 || day.free.length === 0 || (drift < 2 && random() < 0.5 - drift * 0.15));
  const from = join ? others : day.free.slice(0, 3); // the three you can see
  const person = from[pick(from.length)], without = (l: number[]) => l.filter((p) => p !== person);
  const next = { ...day, free: without(day.free), maybe: without(day.maybe), busy: without(day.busy) };
  if (join) next.free = [person, ...next.free];
  else if (random() < 0.6) next.maybe = [...next.maybe, person];
  else next.busy = [...next.busy, person];
  const entries = now.entries.map((e, k) => (k === i ? next : e));
  const count = (d: string) => entries.find((e) => e.date === d)!.free.length;
  const top = entries.reduce((a, b) => (b.free.length > a.free.length ? b : a));
  return { entries, best: top.free.length > count(now.best) ? top.date : now.best, changed: { date: day.date, person } };
}
