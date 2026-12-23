import { describe, expect, it } from "vitest";
import { eventCount, forecast, guests, liveStart, liveStep } from "./demo";

describe("A39: the homepage's moving calendar", () => {
  it("offers four full future weekends across month and year boundaries", () => {
    for (const start of ["2027-12-31", "2028-01-01", "2028-01-02", "2028-02-29"]) {
      const { entries, best, end } = forecast(start);
      expect(entries).toHaveLength(8);
      expect(entries[0].date > start && entries[7].date <= end).toBe(true);
      entries.forEach(({date}, index) => {
        expect(new Date(date).getUTCDay()).toBe(index % 2 ? 0 : 6);
        if (index) expect(Date.parse(date) - Date.parse(entries[index-1].date)).toBe((index % 2 ? 1 : 6) * 86400000);
      });
      const winner = entries.find(entry => entry.date === best)!;
      expect(winner.maybe.length).toBeGreaterThan(0);
      expect(winner.busy.length).toBeGreaterThan(0);
    }
  });
  it("shows every guest exactly once per date for each different outing", () => {
    const all = Array.from({ length: eventCount }, (_, i) => forecast("2028-02-29", i));
    expect(new Set(guests).size).toBeGreaterThanOrEqual(10);
    expect(new Set(all.map(e => e.title)).size).toBe(eventCount);
    expect(new Set(all.map(e => JSON.stringify(e.entries))).size).toBe(eventCount);
    for (const example of all) for (const day of example.entries) {
      const ids = [...day.free, ...day.maybe, ...day.busy];
      expect(ids).toHaveLength(guests.length);
      expect(ids.sort((a,b) => a-b)).toEqual(guests.map((_,i) => i));
    }
  });
  it("changes one friend at a time, stays near where it started and keeps the highlight honest", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const start of ["2026-12-20", "2027-02-01", "2027-06-15"]) {
      const example = forecast(start), bests = new Set<string>();
      let live = liveStart(example);
      for (let n = 0; n < 5000; n++) {
        const before = live;
        live = liveStep(live, example.entries, random);
        expect(live.entries.filter((e, i) => e !== before.entries[i])).toHaveLength(1);
        const ok = live.entries.every((e, i) => {
          const all = [...e.free, ...e.maybe, ...e.busy];
          return Math.abs(e.free.length - example.entries[i].free.length) <= 2 && new Set(all).size === all.length && all.length === guests.length;
        });
        expect(ok).toBe(true);
        const most = Math.max(...live.entries.map((e) => e.free.length));
        expect(live.entries.find((e) => e.date === live.best)!.free.length).toBe(most);
        bests.add(live.best);
      }
      expect(bests.size).toBeGreaterThan(1);
    }
  });
});
