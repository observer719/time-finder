import { describe, expect, it } from "vitest";
import { buildDates, formatRun, runStarts } from "./dates";
import { dayStats, rankDays, runStats, type ScoreResponse, type ScoreState } from "./score";

const people = ["a", "b", "c"].map((id) => ({ id, name: id, must_come: id === "c" }));
/** One letter a day: f free, m maybe, b busy, . not answered. */
const answers = (dates: string[], rows: Record<string, string>): ScoreResponse[] =>
  Object.entries(rows).flatMap(([id, row]) => [...row].flatMap((x, i) => (x === "." ? [] : [{ participant_id: id, date: dates[i], state: ({ f: "free", m: "maybe", b: "busy" } as Record<string, ScoreState>)[x] }])));
const runs = (dates: string[], rows: Record<string, string>, length: number, opts = {}) => runStats(dayStats(dates, people, answers(dates, rows)), length, { mustCome: ["c"], ...opts });

describe("A48 runs of days", () => {
  const week = buildDates("2027-01-29", "2027-02-04");

  it("crosses a month end, and stops at the edge of the plan", () => {
    const r = runs(week, { a: "fffffff" }, 3);
    expect(r.map((x) => [x.date, x.end])).toEqual([["2027-01-29", "2027-01-31"], ["2027-01-30", "2027-02-01"], ["2027-01-31", "2027-02-02"], ["2027-02-01", "2027-02-03"], ["2027-02-02", "2027-02-04"]]);
    expect(runs(week, {}, 7)).toHaveLength(1);
    expect(runs(week, {}, 8)).toEqual([]);
  });

  it("counts a person as free only if they're free the whole time", () => {
    const [r] = runs(buildDates("2027-01-01", "2027-01-03"), { a: "fff", b: "fmf", c: "ff." }, 3);
    expect(r.people).toEqual({ free: ["a"], maybe: ["b"], busy: [], unknown: ["c"] });
    const [worst] = runs(buildDates("2027-01-01", "2027-01-03"), { a: "fb.", b: "m.f", c: "bbb" }, 3);
    expect(worst.people).toEqual({ free: [], maybe: [], busy: ["a", "c"], unknown: ["b"] });
    expect(worst.must_come_busy).toBe(1);
  });

  it("ranks by free the whole time, then maybes, then fewest busy", () => {
    const d = buildDates("2027-01-01", "2027-01-04");
    // Fri: a free, b+c busy. Sat: nobody fully free, three maybes. Sun: a free, b maybe.
    const r = rankDays(runs(d, { a: "ffff", b: "bmmm", c: "mmmm" }, 2).map((x) => ({ ...x, must_come_busy: 0 })));
    expect(r.map((x) => x.date)).toEqual(["2027-01-02", "2027-01-03", "2027-01-01"]);
    const free = runs(d, { a: "ff..", b: "..mm", c: "..mm" }, 2);
    expect(rankDays(free)[0]).toMatchObject({ date: "2027-01-01", free: 1 }); // one sure thing beats two maybes
  });

  it("still ranks when nobody is free the whole time", () => {
    const r = rankDays(runs(buildDates("2027-01-01", "2027-01-04"), { a: "fbfm", b: "bfbf" }, 2));
    expect(r[0]).toMatchObject({ date: "2027-01-03", free: 0, maybe: 1 });
  });

  it("skips gaps, and keeps to the weekday it starts on", () => {
    const gap = ["2027-01-01", "2027-01-02", "2027-01-04", "2027-01-05"];
    expect(runs(gap, {}, 2).map((x) => x.date)).toEqual(["2027-01-01", "2027-01-04"]);
    const month = buildDates("2027-01-01", "2027-01-31");
    expect(runs(month, {}, 3, { startOn: 5 }).map((x) => x.date)).toEqual(["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"]);
    expect(runStarts(month, 3, 5)).toEqual(runs(month, {}, 3, { startOn: 5 }).map((x) => x.date));
    expect(rankDays(runs(buildDates("2027-01-03", "2027-01-09"), {}, 2), { weekendsOnly: true }).map((x) => x.date)).toEqual(["2027-01-03", "2027-01-08"]);
  });

  it("gives the same people for a run of one as for the day", () => {
    const d = buildDates("2027-01-01", "2027-01-03"), rows = { a: "fmb", b: "f.f", c: "bmf" };
    const days = dayStats(d, people, answers(d, rows));
    expect(runs(d, rows, 1).map((x) => [x.date, x.free, x.maybe, x.busy, x.unknown, x.score])).toEqual(days.map((x) => [x.date, x.free, x.maybe, x.busy, x.unknown, x.score]));
  });

  it("writes a run the short way", () => {
    expect([formatRun("2027-01-02"), formatRun("2027-01-01", "2027-01-03"), formatRun("2027-01-30", "2027-02-01"), formatRun("2026-12-31", "2027-01-02")])
      .toEqual(["Sat 2 Jan", "Fri 1 to Sun 3 Jan", "Sat 30 Jan to Mon 1 Feb", "Thu 31 Dec 2026 to Sat 2 Jan 2027"]);
  });
});
