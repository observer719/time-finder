import { useState } from "preact/hooks";
import type { Day, Person, Resp } from "../lib/types";
import { PlanIcon } from "./PlannerArt";
import { Sticker } from "./Sticker";
import "../styles/large-events.css";

const fold = (text: string) => text.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[’']/g, "");

// Filter only the people already visible in this view. Never send a name to a search service.
export function useGuestSearch(total: number, options: Record<string, string>) {
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState("");
  const large = total >= 12;
  const filter = large && options[choice] ? choice : "";
  const words = large ? fold(query).split(/\s+/) : [];
  const matches = (name: string, ...tags: string[]) => {
    if (filter && !tags.includes(filter)) return false;
    if (!large || !query) return true;
    const key = fold(name);
    return words.every(word => key.includes(word));
  };
  const controls = (label: string, shown: number) => large && (
    <div class="guestSearch">
      <label><PlanIcon name="search" />
        <input type="search" aria-label={"Search " + label} placeholder="Find a guest" autoComplete="off"
          value={query} onInput={e => setQuery(e.currentTarget.value)} />
      </label>
      <select aria-label={"Filter " + label} value={filter} onChange={e => setChoice(e.currentTarget.value)}>
        <option value="">All guests</option>
        {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
      {(query || filter) && <div class="searchCount">
        <span role="status">{shown ? shown + " of " + total : "No matches"}</span>
        <button type="button" onClick={() => { setQuery(""); setChoice(""); }}>Reset</button>
      </div>}
    </div>
  );
  return { large, matches, controls };
}

export function useOrganiserSearch(people: Person[], label: string) {
  const search = useGuestSearch(people.length, { missing: "No replies", answered: "Answered", must: "Must come", out: "Declined" });
  const shown = people.filter(p => search.matches(p.name, p.answered ? "answered" : "missing",
    p.must_come ? "must" : "", p.declined ? "out" : ""));
  return { shown, controls: search.controls(label, shown.length) };
}

const answers = { free: "Free", maybe: "Maybe", busy: "Can’t make it", unknown: "Unanswered" };

export function DayReplies({ day, people, responses }: { day: Day; people: Map<string, Person>; responses: Resp[] }) {
  const replies = new Map(responses.filter(r => r.date === day.date).map(r => [r.participant_id, r]));
  // Hidden results contain the guest's own replies only. Never infer missing names from the full directory.
  const ids = day.people ? Object.values(day.people).flat() : [...replies.keys()];
  const search = useGuestSearch(ids.length, answers);
  const shown = ids.filter(id => search.matches(people.get(id)?.name ?? "", replies.get(id)?.state ?? "unknown"));
  return <div class="dayReplies">
    <p class="muted" style="margin:0">{day.free} free, {day.maybe} maybe, {day.busy} busy, {day.unknown} not answered</p>
    {day.shared_window !== undefined && <p class="small" style="margin:0">{day.shared_window ? <>Everyone free can do <strong>{winText(day.shared_window.from, day.shared_window.to === "24:00" ? null : day.shared_window.to)}</strong></> : "Free people's times don't overlap"}</p>}
    {search.controls("date replies", shown.length)}
    <div class={search.large ? "replyGroups longRoster" : "replyGroups"}
      {...(search.large && shown.length ? { role: "region", "aria-label": "Guest replies", tabIndex: 0 } : {})}>
      {Object.entries(answers).map(([state, label]) => {
        const group = shown.filter(id => (replies.get(id)?.state ?? "unknown") === state);
        return group.length > 0 && <div key={state}>
          <strong class="small">{label}{search.large && " · " + group.length}</strong>
          <ul class="list">{group.map(id => {
            const person = people.get(id), r = replies.get(id);
            return person && <li key={id}>
              <Sticker p={person} size="sm" state={r?.state}/><span>{person.name}</span>
              {(r?.from || r?.to) && <span class="small">{winText(r.from, r.to)}</span>}
              {r?.note && <span class="muted small">“{r.note}”</span>}
            </li>;
          })}</ul>
        </div>;
      })}
    </div>
  </div>;
}

function winText(from?: string | null, to?: string | null) {
  const t = (v: string) => { const [h, m] = v.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
  if (from && to) return `${t(from)} to ${t(to)}`;
  if (from) return `after ${t(from)}`;
  if (to) return `before ${t(to)}`;
  return "all day";
}
