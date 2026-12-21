import { describe, expect, it } from "vitest";
import { pollVotes } from "../src/db/schema";
import { client, organiser, setup } from "./helpers";

async function plan(extra = {}) {
  const t = setup(), org = await organiser(t.app);
  const slug = (await org.post("/api/v1/plans", { title: "Beach day", start: "2027-01-01", end: "2027-01-05", ...extra })).data.slug, base = `/api/v1/plans/${slug}`;
  const guest = async (name: string) => { const c = client(t.app); const id = (await c.post(`${base}/participants`, { name })).data.participant.id as string; return { c, id }; };
  const add = async (kind: string, options = ["Pizza", "Thai", "Tacos"], question = "Dinner?") => {
    const r = await org.post(`${base}/polls`, { question, kind, options });
    expect(r.status).toBe(201);
    const p = (await org.get(base)).data.polls.find((x: any) => x.id === r.data.id);
    return { id: p.id as string, o: p.options.map((x: any) => x.id) as string[] };
  };
  const vote = (who: { c: any; id: string }, poll: string, choice: string[]) => who.c.put(`${base}/polls/${poll}/vote`, { participant_id: who.id, choice });
  const poll = async (id: string, c: any = org) => (await c.get(base)).data.polls.find((x: any) => x.id === id);
  return { ...t, org, base, guest, add, vote, poll };
}

describe("A40: polls", () => {
  it("has none to start with, and only the organiser makes, edits or deletes them", async () => {
    const w = await plan(), sam = await w.guest("Sam");
    expect((await sam.c.get(w.base)).data.polls).toEqual([]);
    const { id } = await w.add("single");
    for (const r of [await sam.c.post(`${w.base}/polls`, { question: "x", kind: "single", options: ["a", "b"] }), await sam.c.patch(`${w.base}/polls/${id}`, { closed: true }), await sam.c.del(`${w.base}/polls/${id}`)]) expect(r.status).toBe(403);
    for (const bad of [{ options: ["a"] }, { options: ["a", "A"] }, { options: Array.from({ length: 13 }, (_, i) => `${i}`) }, { question: "" }, { question: "x".repeat(141) }, { kind: "maths" }, { options: ["a", "x".repeat(61)] }])
      expect((await w.org.post(`${w.base}/polls`, { question: "x", kind: "single", options: ["a", "b"], ...bad })).status).toBe(400);
    expect((await w.org.del(`${w.base}/polls/${id}`)).status).toBe(200);
    expect((await sam.c.get(w.base)).data.polls).toEqual([]);
  });

  it("takes one, any or ranked votes, lets people change them, and stops when closed", async () => {
    const w = await plan(), sam = await w.guest("Sam"), alex = await w.guest("Alex");
    const one = await w.add("single"), any = await w.add("multi"), rank = await w.add("rank");
    const [a, b, c] = one.o;
    expect((await w.vote(sam, one.id, [a, b])).status).toBe(400);
    expect((await w.vote(sam, one.id, [any.o[0]])).status).toBe(400);
    await w.vote(sam, one.id, [a]); await w.vote(sam, one.id, [b]); await w.vote(alex, one.id, [b]);
    expect(await w.poll(one.id)).toMatchObject({ voters: 2, leaders: [b], options: [{ votes: 0 }, { votes: 2 }, { votes: 0 }] });
    await w.vote(alex, one.id, []);
    expect((await w.poll(one.id)).voters).toBe(1);
    expect((await w.vote(sam, any.id, [any.o[0], any.o[0]])).status).toBe(400);
    expect((await w.vote(sam, any.id, [any.o[0], any.o[2]])).status).toBe(200);
    expect((await w.vote(sam, rank.id, rank.o.slice(0, 2))).status).toBe(400);
    await w.vote(sam, rank.id, rank.o); await w.vote(alex, rank.id, [rank.o[0], rank.o[2], rank.o[1]]);
    expect(await w.poll(rank.id)).toMatchObject({ leaders: [rank.o[0]], options: [{ points: 4, average: 1 }, { points: 1, average: 2.5 }, { points: 1, average: 2.5 }] });
    // Nobody votes for someone else.
    expect((await alex.c.put(`${w.base}/polls/${one.id}/vote`, { participant_id: sam.id, choice: [c] })).status).toBe(403);
    await w.org.patch(`${w.base}/polls/${one.id}`, { closed: true });
    expect((await w.vote(sam, one.id, [a])).status).toBe(423);
    await w.org.patch(`${w.base}/polls/${one.id}`, { closed: false });
    expect((await w.vote(sam, one.id, [a])).status).toBe(200);
    // A closed or locked plan takes no votes either, whatever the page shows.
    for (const off of [{ lock_edits: true }, { lock_edits: false, close_on: "2020-01-01" }]) {
      expect((await w.org.patch(w.base, off)).status).toBe(200);
      expect((await w.vote(sam, one.id, [b])).status).toBe(423);
    }
    expect((await w.poll(one.id)).leaders).toEqual([a]);
  });

  it("keeps votes when an option is reworded, and drops them when it's taken out", async () => {
    const w = await plan(), sam = await w.guest("Sam"), alex = await w.guest("Alex"), p = await w.add("multi");
    await w.vote(sam, p.id, [p.o[0], p.o[1]]); await w.vote(alex, p.id, [p.o[1]]);
    expect((await w.org.patch(`${w.base}/polls/${p.id}`, { options: [{ id: p.o[0], text: "Pizza bar" }, { text: "Sushi" }] })).status).toBe(200);
    expect(await w.poll(p.id)).toMatchObject({ voters: 1, options: [{ text: "Pizza bar", votes: 1 }, { text: "Sushi", votes: 0 }] });
    const other = await w.add("single", ["x", "y"], "Other");
    expect((await w.org.patch(`${w.base}/polls/${p.id}`, { options: [{ id: other.o[0], text: "stolen" }, { text: "b" }] })).status).toBe(400);
  });

  it("hides who voted when answers are hidden, and forgets people who leave", async () => {
    const w = await plan({ show_results: false }), sam = await w.guest("Sam"), alex = await w.guest("Alex"), kim = await w.guest("Kim"), p = await w.add("single");
    for (const x of [sam, alex, kim]) await w.vote(x, p.id, [p.o[0]]);
    expect((await w.poll(p.id, sam.c)).votes).toEqual([{ participant_id: sam.id, choice: [p.o[0]] }]);
    expect((await w.poll(p.id, sam.c)).options[0].votes).toBe(3);
    expect((await w.poll(p.id)).votes).toHaveLength(3);
    await alex.c.patch(`${w.base}/participants/${alex.id}`, { declined: true });
    expect((await w.poll(p.id)).voters).toBe(2);
    expect((await w.vote(alex, p.id, [p.o[0]])).status).toBe(400);
    await w.org.del(`${w.base}/participants/${kim.id}?block=1`);
    expect((await w.poll(p.id)).voters).toBe(1);
    await w.org.del(w.base);
    expect(w.db.select().from(pollVotes).all()).toEqual([]);
  });

  it("is behind the plan's password, and survives merging two profiles", async () => {
    const w = await plan(), sam = await w.guest("Sam"), sammy = await w.guest("Sammy"), p = await w.add("single"), q = await w.add("single", ["x", "y"], "Second");
    await w.vote(sam, p.id, [p.o[0]]); await w.vote(sammy, p.id, [p.o[1]]); await w.vote(sammy, q.id, [q.o[1]]);
    await w.org.post(`${w.base}/participants/merge`, { keep_id: sam.id, merge_id: sammy.id });
    expect((await w.poll(p.id)).votes).toEqual([{ participant_id: sam.id, choice: [p.o[0]] }]);
    expect((await w.poll(q.id)).votes).toEqual([{ participant_id: sam.id, choice: [q.o[1]] }]);
    await w.org.put(`${w.base}/password`, { password: "prawns" });
    expect((await client(w.app).put(`${w.base}/polls/${p.id}/vote`, { participant_id: sam.id, choice: [p.o[0]] })).error.code).toBe("password_needed");
  });
});
