import { DayReplies, useOrganiserSearch } from "../components/GuestSearch";
import { Invitation } from "../components/Invitation";
import { LengthPicker } from "../components/LengthPicker";
import { linkName, formatRun } from "@timefinder/shared";
import { PreviewPicker, uploadPicture } from "../components/PreviewPicker";
import { CalendarPeople } from "../components/CalendarPeople";
import { PageLoading } from "../components/Brand";
import { Proposals } from "../components/Proposals";
import { PlanContents, PlanIcon, PlanNav } from "../components/PlannerArt";
import { useState } from "preact/hooks";
import { formatDay, formatRange, isWeekend, rankDays, LIMITS, weekdayOf } from "@timefinder/shared";
import { neededFirst } from "../components/BringLists";
import { api, ApiErr, copyText, href, reducedMotion } from "../lib/api";
import { usePlan } from "../lib/usePlan";
import type { Day, Item, Person } from "../lib/types";
import { Sticker } from "../components/Sticker";
import { HeatMap } from "../components/HeatMap";
import { Sheet, Toast } from "../components/Sheet";
import { PasswordSettings, RemovePerson } from "../components/PlanLock";
import { Polls } from "../components/Polls";
import { AgentSwitch } from "../components/MyAgent";
import { AiAccess } from "../components/AiAccess";
import { CarpoolCard } from "../components/Carpool";
import { ResponseCounts } from "../components/MostFree";
import { Crowd } from "../components/Crowd";
import { PlaceField } from "../components/PlaceField";
import { PlanActions } from "../components/PlanActions";
import { FeaturePicker } from "./Admin";

function confetti() {
  if (reducedMotion()) return;
  const box = document.createElement("div");
  box.className = "confetti";
  const colours = ["#f6b89c", "#9fdcc4", "#a9c8ef", "#cdb8ef", "#f3b3c8", "#f4e08e"];
  for (let i = 0; i < 80; i++) {
    const p = document.createElement("i");
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colours[i % colours.length];
    p.style.animationDelay = `${Math.random() * 0.5}s`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  window.setTimeout(() => box.remove(), 2400);
}

export function AdminPlanPage({ slug, onPickDays }: { slug: string; onPickDays: () => void }) {
  const { view, error, reload } = usePlan(slug, () => false);
  const [order, setOrder] = useState("score");
  const [filters, setFilters] = useState({ weekends: false, mustCome: false, hidePast: true });
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | { t: "day"; date: string } | { t: "link"; name: string; link: string } | { t: "person"; id: string }>(null);
  const say = (t: string) => { setToast(t); window.setTimeout(() => setToast(null), 2600); };
  const act = async (fn: () => Promise<unknown>, okText?: string) => {
    try { await fn(); if (okText) say(okText); await reload(); } catch (e) { say((e as ApiErr).message); }
  };

  const matrix = useOrganiserSearch(view?.participants ?? [], "answer table");
  if (error && !view) return <div class="wrap"><h1>Hmm.</h1><p>{error.status === 404 ? "No plan here." : error.message}</p><p><a href={href("/admin")}>Go to your plans</a></p></div>;
  if (!view) return <PageLoading />;
  if (!view.admin) return <div class="wrap"><h1>Organiser only</h1><p><a href={href("/admin")}>Sign in</a> to organise this plan.</p></div>;

  const { plan } = view;
  const people = new Map(view.participants.map((p) => [p.id, p]));
  const publicLink = `${location.origin}${href(`/p/${linkName({ slug: plan.slug, title: plan.title, locked: plan.has_password })}`)}`;
  const ranked = rankDays((view.runs ?? view.days) as any, { weekendsOnly: filters.weekends, mustComeOnly: filters.mustCome, fromDate: filters.hidePast || order === "date" ? plan.today : undefined }) as Day[];
  if (order !== "score") ranked.sort((a,b) => (order === "free" ? b.free - a.free : 0) || a.date.localeCompare(b.date));
  const missing = view.participants.filter((p) => !p.answered);
  const declined = view.participants.filter((p) => p.declined);
  const nudge = `Hey! Chuck your sticker on the days you're free for ${plan.title}: ${publicLink}`;
  const shownDates = plan.dates.filter((d) => (!filters.weekends || isWeekend(d)) && (!filters.hidePast || d >= plan.today));
  const state = new Map(view.responses.map((r) => [`${r.participant_id}|${r.date}`, r.state]));
  const trip = plan.length_days > 1;
  const runEnd = (d: string) => view.runs?.find((r) => r.date === d)?.end;
  const pick = (d: string | null) => act(async () => { await api("PATCH", `/plans/${slug}`, { chosen_date: d }); if (d) confetti(); }, d ? `Picked ${formatRun(d, runEnd(d))}!` : "Cleared");

  return (
    <div class={`wrap eventPage ${plan.features.bring_list ? "rails" : ""}`}>
      <PlanContents view={view} organiser />
      <main class="rail-main stack">
      <header id="overview" tabIndex={-1} class="top">
        <div style="min-width:0;flex:1 1 260px">
          <p class="small"><a href={href("/admin")}>← All plans</a></p>
          <h1>{plan.title}</h1>
          <p class="sub">{plan.dates.length ? formatRange(plan.dates[0], plan.dates[plan.dates.length - 1]) : ""} · {view.participants.length} {view.participants.length === 1 ? "person" : "people"}, {view.participants.length - missing.length} answered{declined.length ? `, ${declined.length} can't make it` : ""}</p>
        </div>
        <div class="stack" style="flex:1 1 300px">
          <div class="linkbox"><code>{publicLink}</code><button class="btn small primary" onClick={async () => say((await copyText(publicLink)) ? "Copied" : "Couldn't copy")}>Copy</button></div>
          <div class="row">
            <Invitation key={slug} slug={slug}/>
            {"share" in navigator && <button class="btn small" onClick={() => navigator.share({ title: plan.title, text: "Who's keen?", url: publicLink }).catch(() => {})}>Share…</button>}
            <a class="btn small" href={href(`/api/v1/plans/${slug}/export.csv`)} onClick={(e) => { e.preventDefault(); downloadCsv(slug); }}>Export CSV</a>
          </div>
        </div>
      </header>
      {/* A41: this page only shows everyone's answers, so point the organiser to where they give their own. */}
      {!view.me.participant_ids.length && !view.me.saved_ids.length && !plan.closed && <section class="card hl spread" aria-label="Your days">
        <div><strong>Coming along too?</strong><p class="small muted" style="margin:0">You're not on this event yet. Pick the days that suit you.</p></div>
        <button class="btn primary" onClick={onPickDays}>Pick my days</button>
      </section>}
      <div class="eventTools">
      <PlanActions slug={slug} place={[plan.location_name, plan.location_address].filter(Boolean).join(", ")} pin={plan.location_pinned ? plan.location_point : null} chosen={plan.chosen_date} calendar={plan.features.calendar} feedKey={plan.feed_key} />
      <PlanNav rides={plan.features.transport || plan.features.map} supplies={plan.features.bring_list} organiser />
      </div>

      {plan.chosen_date && <div class="banner"><strong>🎉 {trip ? "Final dates" : "Final day"}: {formatRun(plan.chosen_date, plan.chosen_end, true)}</strong> <button class="btn small ghost" onClick={() => pick(null)}>Unfinalise</button></div>}

      <div class="stack cal-first">
      <section class="card">
        <div class="spread"><h2><PlanIcon name="dates"/>Best days</h2>
          <div class="row">
            <select class="dayOrder" aria-label="Sort dates" value={order} onChange={e => setOrder(e.currentTarget.value)}>
              <option value="score">{trip ? "Best dates" : "Best score"}</option>
              <option value="free">Most free first</option>
              <option value="date">Upcoming dates</option>
            </select>
            <label class="check small"><input type="checkbox" checked={filters.weekends} onChange={(e) => setFilters({ ...filters, weekends: (e.target as HTMLInputElement).checked })} /> Weekends only</label>
            <label class="check small"><input type="checkbox" checked={filters.mustCome} onChange={(e) => setFilters({ ...filters, mustCome: (e.target as HTMLInputElement).checked })} /> Must-come free</label>
            <label class="check small"><input type="checkbox" disabled={order === "date"} checked={order === "date" || filters.hidePast} onChange={(e) => setFilters({ ...filters, hidePast: (e.target as HTMLInputElement).checked })} /> Hide past days</label>
          </div>
        </div>
        <div key={order} class="bestcards" style="margin-top:10px">
          {ranked.map((d) => (
            <div class={`card ${d.meets_min || !plan.min_people ? "" : "dim"} ${d.date === plan.chosen_date ? "hl" : ""}`} key={d.date} style="box-shadow:none">
              <div class="spread"><strong>{formatRun(d.date, d.end)}</strong>{!trip && <span class="small muted">score {d.score}</span>}</div>
              <ResponseCounts day={d} />
              <Crowd day={d} people={people} />
              <div class="row best-foot"><button class="btn small" onClick={() => pick(d.date)}>{trip ? "Finalise these dates" : "Finalise this day"}</button><button class="btn small ghost" aria-label={`Who's free on ${formatRun(d.date, d.end)}`} onClick={() => setSheet({ t: "day", date: d.date })}>Who?</button></div>
            </div>
          ))}
          {!ranked.length && <p class="muted">No answers yet.</p>}
        </div>
      </section>
      <section id="dates" tabIndex={-1} class="card cal-main">
        <Proposals view={view} act={act}/>
        <CalendarPeople view={view} renderCalendar={() => <>
        <h2><PlanIcon name="chart"/>Heat map</h2>
        <p class="small muted">Darker = more people free.{plan.min_people > 0 ? ` A dot means at least ${plan.min_people} free.` : ""} Tap a day to see who.</p>
        <HeatMap today={plan.today} min={plan.min_people} days={view.days} total={view.participants.length} chosen={plan.chosen_date} chosenEnd={plan.chosen_end} onPick={(d) => setSheet({ t: "day", date: d })} />
        </>} />
      </section>
      <section class="card">
        <h2><PlanIcon name="list"/>Everyone's answers</h2>
        {matrix.controls}
        <div class="matrix" style="margin-top:8px" tabIndex={0} role="region" aria-label="Everyone's answers, scrolls sideways">
          <table>
            <thead><tr><th class="name">Name</th>{shownDates.map((d) => <th key={d} scope="col">{formatDay(d).replace(" ", "\u00a0")}</th>)}</tr></thead>
            <tbody>
              {matrix.shown.map((p) => (
                <tr key={p.id}><th class="name" scope="row">{p.must_come ? "★ " : ""}{p.name}</th>
                  {shownDates.map((d) => { const s = state.get(`${p.id}|${d}`); return <td key={d} class={s ?? ""}>{s === "free" ? "✓" : s === "maybe" ? "?" : s === "busy" ? "✕" : ""}</td>; })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Polls polls={view.polls} slug={slug} people={people} me={null} act={act} organiser />
      <section class="card">
        <div class="spread"><h2>Who hasn't answered</h2><button class="btn small" onClick={async () => say((await copyText(nudge)) ? "Nudge copied. Paste it in the chat" : "Couldn't copy")}>Copy a nudge</button></div>
        <p>{missing.length ? missing.map((p) => p.name).join(", ") : "Everyone's in!"}{plan.guests_waiting.length ? ` · Not joined yet: ${plan.guests_waiting.join(", ")}` : ""}</p>
        {declined.length > 0 && <p class="small"><strong>Can't make it:</strong> {declined.map((p) => p.name).join(", ")}</p>}
      </section>
      </div>

      {(plan.features.transport || plan.features.map) && <CarpoolCard slug={slug} features={plan.features} organiser carpool={view.carpool} people={people} activeId={null} editable={new Set(people.keys())} readOnly={false} showPeople
        onHop={(d, r) => act(() => api("PUT", `/plans/${slug}/carpool/${d}`, { rider_id: r }), "Seat saved")} onChange={() => {}}
        onLeave={(d, r) => act(() => api("DELETE", `/plans/${slug}/carpool/${d}/riders/${r}`), "Done")} />}

      <PeopleCard people={view.participants} slug={slug} hasPassword={plan.has_password} act={act} onLink={(name, link) => setSheet({ t: "link", name, link })} />
      <SettingsCard view={view} slug={slug} act={act} say={say} />
      <AiAccess slug={slug} say={say} />
      <AgentSwitch slug={slug} agent={view.me.agent} act={act} />
      </main>

      {plan.features.bring_list && <aside id="list" tabIndex={-1} class="rail" aria-label="Group Bring List">
        <ItemsCard items={view.items} people={people} slug={slug} act={act} />
      </aside>}

      {sheet?.t === "day" && (() => {
        const d = view.days.find((x) => x.date === sheet.date)!;
        return (
          <Sheet title={formatDay(sheet.date, true)} onClose={() => setSheet(null)}>
            <DayReplies day={d} people={people} responses={view.responses}/>
            <p class="small muted">This sets the date for everyone. To say when you're free, use “Pick my days”.</p>
            {trip && !runEnd(sheet.date) ? <p class="small">{`A ${plan.length_days}-day event can't start here.`}</p>
              : <button class="btn primary block" onClick={() => { pick(sheet.date); setSheet(null); }}>{trip ? `Finalise ${formatRun(sheet.date, runEnd(sheet.date))}` : "Finalise this day"}</button>}
          </Sheet>
        );
      })()}
      {sheet?.t === "link" && (
        <Sheet title={`Edit link for ${sheet.name}`} onClose={() => setSheet(null)}>
          <p class="small">Send this to {sheet.name}. Opening it signs their phone or computer into their profile. Any older link for them has stopped working.</p>
          <div class="linkbox"><code>{sheet.link}</code><button class="btn small primary" onClick={async () => say((await copyText(sheet.link)) ? "Copied" : "Couldn't copy")}>Copy</button></div>
        </Sheet>
      )}
      <Toast text={toast} />
    </div>
  );
}

async function downloadCsv(slug: string) {
  const headers: Record<string, string> = {};
  const secret = sessionStorage.getItem(`cl_admin_${slug}`);
  if (secret) headers["x-admin-secret"] = secret;
  const res = await fetch(href(`/api/v1/plans/${slug}/export.csv`), { headers });
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `timefinder-${slug}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

type Act = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;

function PeopleCard({ people, slug, hasPassword, act, onLink }: { people: Person[]; slug: string; hasPassword: boolean; act: Act; onLink: (name: string, link: string) => void }) {
  const directory = useOrganiserSearch(people, "people");
  const [merge, setMerge] = useState({ keep: "", other: "", nameFrom: "keep", stickerFrom: "keep" });
  const [removing, setRemoving] = useState<Person | null>(null);
  return (
    <section class="card">
      {removing && <RemovePerson person={removing} slug={slug} hasPassword={hasPassword} act={act} onClose={() => setRemoving(null)} />}
      <h2><PlanIcon name="user"/>People</h2>
      {directory.controls}
      <ul class="list managePeople">
        {directory.shown.map((p) => (
          <li key={p.id}>
            <Sticker p={p} size="sm" tilt={false} />
            <span class="title">{p.name}{p.added_by ? <span class="qty"> · added by {p.added_by_sticker}</span> : null}{p.declined ? <span class="qty"> · can't make it</span> : p.answered ? "" : <span class="qty"> · no answers yet</span>}</span>
            <button class={`btn small ${p.must_come ? "soft" : ""}`} aria-pressed={p.must_come} onClick={() => act(() => api("PATCH", `/plans/${slug}/participants/${p.id}`, { must_come: !p.must_come }))}>{p.must_come ? "★ Must come" : "☆ Must come"}</button>
            <button class="btn small" onClick={() => { const n = prompt("New name", p.name); if (n && n.trim() !== p.name) act(() => api("PATCH", `/plans/${slug}/participants/${p.id}`, { name: n }), "Renamed"); }}>Rename</button>
            <button class="btn small" onClick={() => act(async () => { const r = await api<{ edit_link: string }>("POST", `/plans/${slug}/participants/${p.id}/edit-link`, { rotate: true }); onLink(p.name, r.edit_link); })}>Edit link</button>
            <button class="btn small danger" onClick={() => setRemoving(p)}>Remove</button>
          </li>
        ))}
      </ul>
      {people.length > 1 && (
        <details style="margin-top:10px">
          <summary class="btn small" style="display:inline-flex">Merge two profiles</summary>
          <div class="stack" style="margin-top:10px">
            <div class="row" style="flex-wrap:nowrap">
              <label class="field" style="flex:1"><span>Keep</span><select value={merge.keep} onChange={(e) => setMerge({ ...merge, keep: (e.target as HTMLSelectElement).value })}><option value="">Pick…</option>{people.map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
              <label class="field" style="flex:1"><span>Merge in</span><select value={merge.other} onChange={(e) => setMerge({ ...merge, other: (e.target as HTMLSelectElement).value })}><option value="">Pick…</option>{people.filter((p) => p.id !== merge.keep).map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
            </div>
            <div class="row">
              <label class="check small"><input type="radio" name="nf" checked={merge.nameFrom === "keep"} onChange={() => setMerge({ ...merge, nameFrom: "keep" })} /> Keep first name</label>
              <label class="check small"><input type="radio" name="nf" checked={merge.nameFrom === "other"} onChange={() => setMerge({ ...merge, nameFrom: "other" })} /> Use second name</label>
              <label class="check small"><input type="radio" name="sf" checked={merge.stickerFrom === "keep"} onChange={() => setMerge({ ...merge, stickerFrom: "keep" })} /> Keep first sticker</label>
              <label class="check small"><input type="radio" name="sf" checked={merge.stickerFrom === "other"} onChange={() => setMerge({ ...merge, stickerFrom: "other" })} /> Use second sticker</label>
            </div>
            <button class="btn primary" disabled={!merge.keep || !merge.other} onClick={() => act(() => api("POST", `/plans/${slug}/participants/merge`, {
              keep_id: merge.keep, merge_id: merge.other,
              keep_name_from: merge.nameFrom === "keep" ? merge.keep : merge.other, keep_sticker_from: merge.stickerFrom === "keep" ? merge.keep : merge.other,
            }), "Merged")}>Merge (newest answer wins each day)</button>
          </div>
        </details>
      )}
    </section>
  );
}

function ItemsCard({ items, people, slug, act }: { items: Item[]; people: Map<string, Person>; slug: string; act: Act }) {
  const [title, setTitle] = useState("");
  const [qty, setQty] = useState("");
  const [list, setList] = useState<"most_wanted" | "can_bring">("most_wanted");
  return (
    <section class="card">
      <h2><PlanIcon name="list" />Group Bring List</h2>
      <ul class="list">
        {[...items].sort(neededFirst).map((it) => (
          <li key={it.id}>
            <span class="title">{it.title}{it.qty_needed ? <span class="qty"> · {it.pledged} of {it.qty_needed}</span> : null}</span>
            <span class="qty">{it.pledges.map((p) => people.get(p.participant_id)?.name).join(", ")}</span>
            <button class={`btn small ${it.list === "most_wanted" ? "soft" : ""}`} aria-pressed={it.list === "most_wanted"} aria-label={`Needed: ${it.title}`} onClick={() => act(() => api("PATCH", `/plans/${slug}/items/${it.id}`, { list: it.list === "most_wanted" ? "can_bring" : "most_wanted" }))}>{it.list === "most_wanted" ? "★ Needed" : "☆ Needed"}</button>
            <button class="btn small" onClick={() => { const n = prompt("Rename", it.title); if (n) act(() => api("PATCH", `/plans/${slug}/items/${it.id}`, { title: n })); }}>Rename</button>
            <button class="btn small danger" onClick={() => act(() => api("DELETE", `/plans/${slug}/items/${it.id}`), "Removed")}>Remove</button>
          </li>
        ))}
      </ul>
      <form class="row" style="margin-top:10px" onSubmit={(e) => { e.preventDefault(); if (title.trim()) act(async () => { await api("POST", `/plans/${slug}/items`, { title, list, qty_needed: qty ? Number(qty) : null }); setTitle(""); setQty(""); }, "Added"); }}>
        <input style="flex:2 1 160px" maxLength={LIMITS.itemTitle} placeholder="BBQ" value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} aria-label="Item" />
        <input style="flex:0 1 90px" type="number" min={1} max={99} placeholder="Qty" value={qty} onInput={(e) => setQty((e.target as HTMLInputElement).value)} aria-label="How many needed" />
        <select style="flex:1 1 140px" value={list} onChange={(e) => setList((e.target as HTMLSelectElement).value as any)} aria-label="Needed or optional"><option value="most_wanted">Needed</option><option value="can_bring">Optional</option></select>
        <button class="btn primary">Add</button>
      </form>
    </section>
  );
}

function SettingsCard({ view, slug, act, say }: { view: NonNullable<ReturnType<typeof usePlan>["view"]>; slug: string; act: Act; say: (t: string) => void }) {
  const p = view.plan;
  const [f, setF] = useState({ title: p.title, note: p.note ?? "", location_name: p.location_name ?? "", location_address: p.location_address ?? "", close_on: p.close_on ?? "", min_people: String(p.min_people), w_maybe: String(p.w_maybe), add: "" });
  const [pin, setPin] = useState(p.location_pinned ? p.location_point : null);
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const toggle = (k: "show_results" | "lock_joins" | "lock_edits") => act(() => api("PATCH", `/plans/${slug}`, { [k]: !p[k] }), "Saved");
  return (
    <section id="settings" tabIndex={-1} class="card stack">
      <h2><PlanIcon name="settings" />Settings</h2>
      <label class="check"><input type="checkbox" checked={p.show_results} onChange={() => toggle("show_results")} /> Show everyone's answers to friends</label>
      <label class="check"><input type="checkbox" checked={p.lock_joins} onChange={() => toggle("lock_joins")} /> Lock new profiles (no new names)</label>
      <label class="check"><input type="checkbox" checked={p.lock_edits} onChange={() => toggle("lock_edits")} /> Lock edits (read-only for friends)</label>
      <PasswordSettings slug={slug} on={p.has_password} removed={p.removed_people} act={act} />
      <LengthPicker length={p.length_days} startOn={p.start_on} onChange={(v) => act(() => api("PATCH", `/plans/${slug}`, v), "Saved")} />
      <PreviewPicker value={p.preview} own={p.preview_url} locked={p.has_password}
        onPick={(id) => act(() => api("PATCH", `/plans/${slug}`, { preview: id }), "Saved")}
        onPhoto={(jpeg) => act(() => uploadPicture(slug, jpeg), "Picture saved")} />
      <FeaturePicker value={p.features} onChange={(k, v) => act(() => api("PATCH", `/plans/${slug}`, { features: { [k]: v } }), "Saved")} />
      <form class="stack" onSubmit={(e) => { e.preventDefault(); act(() => api("PATCH", `/plans/${slug}`, {
        title: f.title, note: f.note || null, location_name: f.location_name || null, location_address: f.location_address || null, location_pin: pin,
        close_on: f.close_on || null, min_people: Number(f.min_people) || 0, w_maybe: Math.min(1, Math.max(0, Number(f.w_maybe) || 0)),
      }), "Saved"); }}>
        <label class="field"><span>Title</span><input maxLength={LIMITS.planTitle} value={f.title} onInput={set("title")} /></label>
        <label class="field"><span>Note</span><textarea maxLength={LIMITS.planNote} value={f.note} onInput={set("note")} /></label>
        <PlaceField name={f.location_name} address={f.location_address} pin={pin} guess={p.location_point} onChange={({ pin: at, ...words }) => { setF((x) => ({ ...x, ...words })); if (at !== undefined) setPin(at); }} />
        <div class="row" style="flex-wrap:nowrap">
          <label class="field" style="flex:1"><span>Close date</span><input type="date" value={f.close_on} onInput={set("close_on")} /></label>
          <label class="field" style="flex:1"><span>Min people</span><input type="number" min={0} max={50} value={f.min_people} onInput={set("min_people")} /></label>
          <label class="field" style="flex:1"><span>Maybe counts as</span><input type="number" step="0.1" min={0} max={1} value={f.w_maybe} onInput={set("w_maybe")} /></label>
        </div>
        <button class="btn primary">Save settings</button>
      </form>
      <DateRange slug={slug} dates={p.dates} act={act} say={say} />
      <form class="row" onSubmit={(e) => { e.preventDefault(); if (f.add) act(() => api("POST", `/plans/${slug}/dates`, { dates: [f.add] }), "Day added"); }}>
        <label class="field" style="flex:1"><span>Add a day</span><input type="date" value={f.add} onInput={set("add")} /></label>
        <button class="btn" style="align-self:flex-end">Add day</button>
      </form>
      <div class="row">
        <button class="btn" onClick={() => { if (confirm("Make a new friend link? The old one will stop working.")) act(async () => { const r = await api<{ slug: string }>("POST", `/plans/${slug}/rotate`); say("New link made"); location.replace(href(`/p/${r.slug}`)); }); }}>New friend link</button>
        <button class="btn danger" onClick={() => { if (confirm("Delete this plan and everything in it? This can't be undone.")) act(async () => { await api("DELETE", `/plans/${slug}`); location.replace(href("/admin")); }); }}>Delete plan</button>
      </div>
    </section>
  );
}

type RangePreview = { add: string[]; remove: string[]; answers: number; people: number; accepted_proposals: number; unfinalise: boolean };

/** Change the first and last day guests can pick from. Asks first when answers or a final day would go. */
function DateRange({ slug, dates, act, say }: { slug: string; dates: string[]; act: Act; say: (t: string) => void }) {
  const first = dates[0] ?? "", last = dates[dates.length - 1] ?? "";
  const [r, setR] = useState({ start: first, end: last });
  const [ask, setAsk] = useState<RangePreview | null>(null);
  // A plan made for, say, weekends only keeps that pattern when its range changes.
  const span = first && last ? (Date.parse(last) - Date.parse(first)) / 86400000 + 1 : 0;
  const days = [...new Set(dates.map(weekdayOf))];
  const weekdays = dates.length < span && days.length < 7 ? days : undefined;
  const body = (confirm: boolean) => ({ start: r.start, end: r.end, weekdays, confirm });
  const same = r.start === first && r.end === last;
  const send = (confirm: boolean) => act(async () => {
    try {
      const res = await api<{ applied: boolean; preview: RangePreview }>("PUT", `/plans/${slug}/dates`, body(confirm));
      if (res.applied) { setAsk(null); say("Dates updated"); } else setAsk(res.preview);
    } catch (e) { setAsk(null); say((e as ApiErr).message); }
  });
  const edit = (k: "start" | "end") => (e: Event) => { setAsk(null); setR({ ...r, [k]: (e.target as HTMLInputElement).value }); };
  return (
    <form id="date-range" class="stack" onSubmit={(e) => { e.preventDefault(); if (r.start && r.end && !same) send(false); }}>
      <div class="row" style="flex-wrap:nowrap">
        <label class="field" style="flex:1"><span>First day</span><input type="date" required value={r.start} onInput={edit("start")} /></label>
        <label class="field" style="flex:1"><span>Last day</span><input type="date" required min={r.start} value={r.end} onInput={edit("end")} /></label>
      </div>
      {ask ? (
        <div class="stack" role="alert">
          <p>
            {ask.answers > 0 && <>{ask.answers} {ask.answers === 1 ? "answer is" : "answers are"} on days that will be removed, from {ask.people} {ask.people === 1 ? "person" : "people"}. </>}
            {ask.accepted_proposals > 0 && <>{ask.accepted_proposals} accepted {ask.accepted_proposals === 1 ? "time" : "times"} will be removed. </>}
            {ask.unfinalise && <>The final day or trip is outside the new dates, so it will be unfinalised. </>}
            Answers on the other days are kept.
          </p>
          <div class="row">
            <button type="button" class="btn danger" onClick={() => send(true)}>Remove those days</button>
            <button type="button" class="btn" onClick={() => setAsk(null)}>Cancel</button>
          </div>
        </div>
      ) : <button class="btn" disabled={same || !r.start || !r.end}>Change dates</button>}
    </form>
  );
}
