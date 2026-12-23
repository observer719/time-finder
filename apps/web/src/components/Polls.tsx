import { useEffect, useRef, useState } from "preact/hooks";
import { api, type ApiErr } from "../lib/api";
import type { Person, Poll } from "../lib/types";
import { PlanIcon } from "./PlannerArt";
import "../styles/polls.css";

/** A40: polls. Guests vote; the organiser makes, closes and deletes them. Nothing shows to guests when there are none. */
type Act = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
const KINDS = { single: "Pick one", multi: "Pick any", rank: "Put in order" } as const;

export function Polls({ polls, slug, people, me, showJoinHint = false, act, organiser = false }: {
  polls: Poll[]; slug: string; people: Map<string, Person>; me: string | null; showJoinHint?: boolean; act: Act; organiser?: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null); // a poll's id, or "new"
  if (!polls.length && !organiser) return null;
  const url = `/plans/${slug}/polls`;
  return (
    <section id="polls" tabIndex={-1} class="card stack" aria-labelledby="polls-h">
      <div class="spread"><h2 id="polls-h"><PlanIcon name="chart" />Polls</h2>
        {organiser && editing !== "new" && <button class="btn small" onClick={() => setEditing("new")}>Add poll</button>}
      </div>
      {organiser && !polls.length && editing !== "new" && <p class="muted" style="margin:0">Ask the group anything, like where to eat or what to play.</p>}
      {editing === "new" && <PollForm onCancel={() => setEditing(null)} onSave={async (b) => { await api("POST", url, b); await act(async () => {}, "Poll added"); setEditing(null); }} />}
      {polls.map((p) => editing === p.id
        ? <PollForm key={p.id} poll={p} onCancel={() => setEditing(null)} onSave={async (b) => { await api("PATCH", `${url}/${p.id}`, { question: b.question, options: b.options }); await act(async () => {}, "Poll saved"); setEditing(null); }} />
        : <PollCard key={p.id} poll={p} people={people} me={me} showJoinHint={showJoinHint}
            onVote={(choice) => act(() => api("PUT", `${url}/${p.id}/vote`, { participant_id: me, choice }), choice.length ? "Vote saved" : "Vote removed")}>
            {organiser && <div class="row">
              <button class="btn small" onClick={() => setEditing(p.id)}>Edit</button>
              <button class="btn small" onClick={() => act(() => api("PATCH", `${url}/${p.id}`, { closed: !p.closed }), p.closed ? "Poll open again" : "Poll closed")}>{p.closed ? "Open again" : "Close poll"}</button>
              <button class="btn small danger" onClick={() => { if (confirm("Delete this poll and its votes? This can't be undone.")) act(() => api("DELETE", `${url}/${p.id}`), "Poll deleted"); }}>Delete</button>
            </div>}
          </PollCard>)}
    </section>
  );
}

function PollCard({ poll: p, people, me, showJoinHint, onVote, children }: { poll: Poll; people: Map<string, Person>; me: string | null; showJoinHint: boolean; onVote: (choice: string[]) => Promise<void>; children?: preact.ComponentChildren }) {
  // A vote shows straight away, and votes save one after another so quick ticks can't overtake each other.
  const [picked, setPicked] = useState<string[] | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve()), latest = useRef(0);
  const saved = picked ?? p.votes.find((v) => v.participant_id === me)?.choice ?? [];
  const vote = (choice: string[]) => {
    const n = ++latest.current;
    setPicked(choice);
    queue.current = queue.current.then(() => onVote(choice)).catch(() => {}).then(() => { if (n === latest.current) setPicked(null); });
  };
  const voting = !!me && !p.closed;
  const ids = p.options.map((o) => o.id);
  // Ranking is arranged here first, then saved in one go. Options added since the last save go to the end.
  const start = [...saved, ...ids.filter((id) => !saved.includes(id))];
  const [order, setOrder] = useState<string[] | null>(null);
  useEffect(() => setOrder(null), [me, ids.join(), saved.join()]);
  const shown = p.kind === "rank" && voting ? (order ?? start).map((id) => p.options.find((o) => o.id === id)!) : p.options;
  const most = Math.max(1, ...p.options.map((o) => o.points));
  const names = (id: string) => p.kind === "rank" ? [] : p.votes.filter((v) => v.choice.includes(id)).map((v) => people.get(v.participant_id)?.name).filter(Boolean);
  const move = (i: number, by: number) => { const next = [...(order ?? start)]; [next[i], next[i + by]] = [next[i + by], next[i]]; setOrder(next); };
  const List = p.kind === "rank" && voting ? "ol" : "ul";
  return (
    <fieldset class="poll">
      <legend>{p.question}</legend>
      <p class="small muted" style="margin:0">{KINDS[p.kind]} · {p.voters === 1 ? "1 person has" : `${p.voters} people have`} voted{p.closed ? " · closed" : ""}</p>
      <List>
        {shown.map((o, i) => {
          const who = names(o.id), lead = p.leaders.includes(o.id);
          const body = <>
            <span class="bar" style={{ width: `${(o.points / most) * 100}%` }} aria-hidden="true" />
            {voting && p.kind !== "rank" && <input type={p.kind === "single" ? "radio" : "checkbox"} name={`poll-${p.id}`} checked={saved.includes(o.id)}
              onChange={(e) => vote(p.kind === "single" ? [o.id] : e.currentTarget.checked ? [...saved, o.id] : saved.filter((x) => x !== o.id))} />}
            {voting && p.kind === "rank" && <strong>{i + 1}.</strong>}
            <span class="what">{o.text}{who.length > 0 && <small class="muted">{who.join(", ")}</small>}</span>
            <span class="count">{lead && <span title="In front">★ </span>}{p.kind === "rank" ? (o.average ? `average ${o.average}` : "–") : o.votes}</span>
          </>;
          return <li key={o.id}>{voting && p.kind !== "rank"
            ? <label class={`pollOption ${lead ? "lead" : ""}`}>{body}</label>
            : <div class={`pollOption ${lead ? "lead" : ""}`}>{body}{voting && <span class="move">
                <button type="button" class="btn small" disabled={i === 0} aria-label={`Move ${o.text} up`} onClick={() => move(i, -1)}>↑</button>
                <button type="button" class="btn small" disabled={i === shown.length - 1} aria-label={`Move ${o.text} down`} onClick={() => move(i, 1)}>↓</button>
              </span>}</div>}</li>;
        })}
      </List>
      {p.kind === "rank" && p.voters > 0 && <p class="small muted" style="margin:0 0 8px">Average place: 1 is everyone's favourite.</p>}
      {voting && <div class="row">
        {p.kind === "rank" && <button type="button" class="btn small primary" disabled={saved.length === ids.length && !order} onClick={() => vote(order ?? start)}>{saved.length ? "Save my new order" : "Save my order"}</button>}
        {saved.length > 0 && <button type="button" class="btn small ghost" onClick={() => vote([])}>Remove my vote</button>}
      </div>}
      {showJoinHint && !p.closed && <p class="small" style="margin:0">Add your name above to vote.</p>}
      {children}
    </fieldset>
  );
}

function PollForm({ poll, onSave, onCancel }: { poll?: Poll; onSave: (b: { question: string; kind: string; options: unknown[] }) => Promise<void>; onCancel: () => void }) {
  const [question, setQuestion] = useState(poll?.question ?? "");
  const [kind, setKind] = useState<Poll["kind"]>(poll?.kind ?? "single");
  const [options, setOptions] = useState<{ id?: string; text: string }[]>(poll?.options.map(({ id, text }) => ({ id, text })) ?? [{ text: "" }, { text: "" }]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form class="poll stack" aria-label={poll ? "Edit poll" : "New poll"} onSubmit={async (e) => {
      e.preventDefault();
      const filled = options.filter((o) => o.text.trim());
      setBusy(true); setErr(null);
      try { await onSave({ question, kind, options: poll ? filled : filled.map((o) => o.text) }); }
      catch (x) { setErr((x as ApiErr).message); setBusy(false); }
    }}>
      <label class="field"><span>Question</span><input required maxLength={140} value={question} onInput={(e) => setQuestion(e.currentTarget.value)} placeholder="Where should we eat?" /></label>
      {!poll && <label class="field"><span>How people vote</span><select value={kind} onChange={(e) => setKind(e.currentTarget.value as Poll["kind"])}>{Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>}
      {options.map((o, i) => (
        <div class="row" style="flex-wrap:nowrap;align-items:end" key={o.id ?? `n${i}`}>
          <label class="field" style="flex:1"><span>Option {i + 1}</span><input maxLength={60} value={o.text} onInput={(e) => setOptions(options.map((x, k) => (k === i ? { ...x, text: e.currentTarget.value } : x)))} /></label>
          {options.length > 2 && <button type="button" class="btn small ghost" aria-label={`Remove option ${i + 1}`} onClick={() => setOptions(options.filter((_, k) => k !== i))}>✕</button>}
        </div>
      ))}
      {options.length < 12 && <div><button type="button" class="btn small" onClick={() => setOptions([...options, { text: "" }])}>Add option</button></div>}
      {poll && <p class="small muted" style="margin:0">Removing an option also removes it from people's votes.</p>}
      {err && <p class="error" role="alert">{err}</p>}
      <div class="row"><button class="btn primary small" disabled={busy}>{poll ? "Save poll" : "Add poll"}</button><button type="button" class="btn ghost small" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
