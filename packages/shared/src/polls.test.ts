import { describe, expect, it } from "vitest";
import { pollLeaders, tallyPoll } from "./polls";

describe("poll results", () => {
  it("counts votes, and shows ties", () => {
    const t = tallyPoll("multi", ["a", "b", "c"], [["a", "b"], ["b"], ["a"]]);
    expect(t.map((x) => [x.votes, x.points, x.average])).toEqual([[2, 2, null], [2, 2, null], [0, 0, null]]);
    expect(pollLeaders(t)).toEqual(["a", "b"]);
    expect(pollLeaders(tallyPoll("single", ["a"], []))).toEqual([]);
  });
  it("scores ranked votes by place, and copes with an option added later", () => {
    const t = tallyPoll("rank", ["a", "b", "c"], [["a", "b", "c"], ["b", "a", "c"], ["a", "b"]]);
    expect(t).toEqual([{ id: "a", votes: 3, points: 5, average: 1.3 }, { id: "b", votes: 3, points: 4, average: 1.7 }, { id: "c", votes: 2, points: 0, average: 3 }]);
    expect(pollLeaders(t)).toEqual(["a"]);
  });
});
