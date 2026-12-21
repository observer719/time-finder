import { describe, expect, it } from "vitest";
import { forecast, liveStart, liveStep } from "./demo";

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
      expect(winner.maybe).toHaveLength(1);
      expect(winner.busy).toHaveLength(1);
      expect(new Set([...winner.free, ...winner.maybe, ...winner.busy]).size).toBe(8);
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
          return Math.abs(e.free.length - example.entries[i].free.length) <= 2 && new Set(all).size === all.length;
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
