import { describe, expect, it } from "vitest";
import { bestDays, dayStats, rankDays } from "./score";
import { buildDates } from "./dates";

const people = [
  { id: "a", name: "Alex" },
  { id: "b", name: "Bea" },
  { id: "c", name: "Cam", must_come: true },
];
const r = (participant_id: string, date: string, state: "free" | "maybe" | "busy") => ({ participant_id, date, state });

describe("CL-06 scoring and best days", () => {
  it("scores free 1, maybe 0.5, busy and unknown 0", () => {
    const s = dayStats(["2027-01-01"], people, [r("a", "2027-01-01", "free"), r("b", "2027-01-01", "maybe"), r("c", "2027-01-01", "busy")]);
    expect(s[0]).toMatchObject({ score: 1.5, free: 1, maybe: 1, busy: 1, unknown: 0, must_come_busy: 1 });
    expect(s[0].people).toEqual({ free: ["a"], maybe: ["b"], busy: ["c"], unknown: [] });
  });

  it("uses per-plan weights", () => {
    const s = dayStats(["d1"], people, [r("a", "d1", "maybe"), r("b", "d1", "maybe")], { free: 1, maybe: 0.3 });
    expect(s[0].score).toBe(0.6);
  });

  it("rule 1: zero busy among must-come beats a higher score", () => {
    const out = bestDays(["d1", "d2"], people, [
      r("a", "d1", "free"), r("b", "d1", "free"), r("c", "d1", "busy"),
      r("a", "d2", "free"),
    ]);
    expect(out.map((d) => d.date)).toEqual(["d2", "d1"]);
  });

  it("rule 2: higher score first", () => {
    const out = bestDays(["d1", "d2"], people, [r("a", "d1", "free"), r("a", "d2", "free"), r("b", "d2", "maybe")]);
    expect(out[0].date).toBe("d2");
  });

  it("rule 3: same score, more free (fewer maybes) wins", () => {
    // d1: 1 free = 1.0; d2: 2 maybe = 1.0
    const out = bestDays(["d1", "d2"], people, [r("a", "d1", "free"), r("a", "d2", "maybe"), r("b", "d2", "maybe")]);
    expect(out.map((d) => d.date)).toEqual(["d1", "d2"]);
  });

  it("rule 4: same score and free, fewer unknowns wins", () => {
    const out = bestDays(["d1", "d2"], people, [r("a", "d1", "free"), r("a", "d2", "free"), r("b", "d2", "busy")]);
    expect(out.map((d) => d.date)).toEqual(["d2", "d1"]);
  });

  it("rule 5: full tie, earliest date wins", () => {
    const out = bestDays(["2027-01-09", "2027-01-02"], people, [r("a", "2027-01-09", "free"), r("a", "2027-01-02", "free")]);
    expect(out.map((d) => d.date)).toEqual(["2027-01-02", "2027-01-09"]);
  });

  it("min people, weekends only and limit", () => {
    const dates = buildDates("2027-01-01", "2027-01-10");
    const resp = dates.flatMap((d) => [r("a", d, "free"), ...(d === "2027-01-04" || d === "2027-01-09" ? [r("b", d, "free")] : [])]);
    const stats = dayStats(dates, people, resp, undefined, 2);
    expect(stats.filter((d) => d.meets_min).map((d) => d.date)).toEqual(["2027-01-04", "2027-01-09"]);
    expect(rankDays(stats, { min: 2 }).map((d) => d.date)).toEqual(["2027-01-04", "2027-01-09"]);
    expect(rankDays(stats, { weekendsOnly: true, limit: 1 }).map((d) => d.date)).toEqual(["2027-01-09"]);
    expect(rankDays(stats, { limit: 3 })).toHaveLength(3);
  });

  it("buildDates honours the weekday filter and the 120-day cap", () => {
    expect(buildDates("2027-01-01", "2027-01-31", [6])).toEqual(["2027-01-02", "2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30"]);
    expect(() => buildDates("2027-01-01", "2027-05-01")).toThrow("too_many_dates");
  });
});
