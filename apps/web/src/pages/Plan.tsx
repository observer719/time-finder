import { CalendarPeople } from "../components/CalendarPeople";
import { PageLoading } from "../components/Brand";
import { PlanIcon, PlanNav } from "../components/PlannerArt";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { PlanActions } from "../components/PlanActions";
import { formatDay, formatRange, isWeekend, LIMITS, formatRun } from "@timefinder/shared";
import { api, ApiErr, copyText, reducedMotion } from "../lib/api";
import { Polls } from "../components/Polls";
import { AgentSwitch } from "../components/MyAgent";
import { AccountSheet } from "../components/AccountSheet";
import { usePlan } from "../lib/usePlan";
import type { Item, Person, PlanView, State } from "../lib/types";
import { Sticker } from "../components/Sticker";
import { StickerCalendar, NEXT } from "../components/StickerCalendar";
import { MostFree } from "../components/MostFree";
import { NoteComposer, StickyNote } from "../components/Board";
import { BringLists } from "../components/BringLists";
import { CarpoolCard, CarpoolPrompt } from "../components/Carpool";
import { StickerPicker } from "../components/StickerPicker";
import { Sheet, Toast } from "../components/Sheet";
import { LockedPlan } from "../components/PlanLock";

type SheetKind = null | { t: "day"; date: string } | { t: "sticker" } | { t: "join"; onBehalf: boolean } | { t: "link"; link: string; name: string } | { t: "ride" } | { t: "account" };

export function PlanPage({ slug }: { slug: string }) {
  const pending = useRef(false);
  const { view, error, reload } = usePlan(slug, () => pending.current);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mine, setMine] = useState<Map<string, State>>(new Map());
  const [dayNotes, setDayNotes] = useState<Map<string, string>>(new Map());
  // A12: my time windows on free/maybe days.
  const times = useRef<Map<string, Win>>(new Map());
  const version = useRef<string | null>(null);
  const saveTimer = useRef<number | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [landed, setLanded] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [toast, setToastText] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const welcome = useMemo(() => new URLSearchParams(location.search).has("welcome"), []);
  const toastTimer = useRef<number | null>(null);
  const say = (t: string) => {
    setToastText(t);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastText(null), 2600);
  };

  useEffect(() => {
    if (welcome) {
      say("You're signed in on this device");
      history.replaceState(null, "", location.pathname);
    }
  }, []);

  // A11: signed in to a free account? Save any spot this device holds to it, once.
  const claimed = useRef(false);
  const starting = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!view || claimed.current || !view.me.signed_in) return;
    if (view.me.participant_ids.some((id) => !view.me.saved_ids.includes(id))) {
      claimed.current = true;
      api("POST", "/account/claim").then(() => reload()).catch(() => {});
    }
  }, [view]);

  // Pick the active profile: keep the current one if still editable, else the device's own.
  useEffect(() => {
    if (!view) return;
    const editable = view.me.editable_ids;
    const next = activeId && editable.includes(activeId) ? activeId : view.me.participant_ids[0] ?? editable[0] ?? null;
    if (next !== activeId || !pending.current) loadMine(view, next);
  }, [view]);

  const loadMine = (v: PlanView, id: string | null) => {
    setActiveId(id);
    if (pending.current && id === activeId) return;
    const rs = v.responses.filter((r) => r.participant_id === id);
    setMine(new Map(rs.map((r) => [r.date, r.state])));
    setDayNotes(new Map(rs.filter((r) => r.note).map((r) => [r.date, r.note!])));
    times.current = new Map(rs.filter((r) => r.from || r.to).map((r) => [r.date, { from: r.from ?? null, to: r.to ?? null }]));
    version.current = v.participants.find((p) => p.id === id)?.updated_at ?? null;
  };

  if (error && !view && ["password_needed", "removed"].includes(error.code)) return <LockedPlan slug={slug} error={error} onOpen={reload} />;
  if (error && !view) return <div class="wrap"><h1>Hmm.</h1><p>{error.status === 404 ? "There's no plan at this link. Check you've got the whole link, or ask whoever sent it." : error.message}</p></div>;
  if (!view) return <PageLoading />;

  const { plan } = view;
  const people = new Map(view.participants.map((p) => [p.id, p]));
  const me = activeId ? people.get(activeId) ?? null : null;
  const ownResponse = me && view.me.participant_ids.includes(me.id);
  const editable = new Set(view.me.editable_ids);
  const readOnly = plan.closed || (plan.lock_edits && !view.admin);
  const others = new Map<string, [string, State][]>();
  for (const r of view.responses) if (r.participant_id !== activeId) others.set(r.date, [...(others.get(r.date) ?? []), [r.participant_id, r.state]]);
  const counts = new Map(view.days.map((d) => [d.date, { free: d.free, maybe: d.maybe, busy: d.busy }]));
  const noteDays = new Set(view.notes.filter((n) => n.date).map((n) => n.date!));
  for (const [d] of dayNotes) noteDays.add(d);
  for (const r of view.responses) if (r.note) noteDays.add(r.date);
  const best = view.overview[0]?.date ?? null, bestEnd = view.overview[0]?.end ?? null;
  const dates = plan.dates;
  const range = dates.length ? formatRange(dates[0], dates[dates.length - 1]) : "";
  const place = [plan.location_name, plan.location_address].filter(Boolean).join(", ");

  const scheduleSave = (nextMine: Map<string, State>, nextNotes: Map<string, string>) => {
    pending.current = true;
    setSaved("Saving…");
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    const id = activeId;
    saveTimer.current = window.setTimeout(async () => {
      if (!id) return;
      const list = [...nextMine].map(([date, state]) => {
        const w = state === "busy" ? null : times.current.get(date);
        return { date, state, note: nextNotes.get(date) || null, from: w?.from ?? null, to: w?.to ?? null };
      });
      try {
        const r = await api<{ updated_at: string }>("PUT", `/plans/${slug}/participants/${id}/responses`, list, { ifMatch: version.current ?? undefined });
        version.current = r.updated_at;
        setSaved("Sweet, saved!");
        pending.current = false;
        const first = !localStorage.getItem(`cl_saved_${slug}_${id}`);
        localStorage.setItem(`cl_saved_${slug}_${id}`, "1");
        const v = await reload();
        const p = v?.participants.find((x) => x.id === id);
        if (first && p && !p.ride && !localStorage.getItem(`cl_skip_ride_${slug}_${id}`)) setShowPrompt(true);
      } catch (e) {
        pending.current = false;
        const err = e as ApiErr;
        setSaved("");
        if (err.status === 409) {
          say("Changed on another device, so we reloaded");
          const v = await reload();
          if (v) loadMine(v, id);
        } else say(err.message);
      }
    }, 600);
  };

  const cycle = (date: string) => {
    const next = new Map(mine);
    const s = NEXT[mine.get(date) ?? "none"];
    if (s) next.set(date, s);
    else next.delete(date);
    setMine(next);
    if (!reducedMotion()) { setLanded(date); window.setTimeout(() => setLanded(null), 250); }
    scheduleSave(next, dayNotes);
  };
  const paint = (ds: string[], s: State | null) => {
    setMine((prev) => {
      const next = new Map(prev);
      for (const d of ds) { if (s) next.set(d, s); else next.delete(d); }
      scheduleSave(next, dayNotes);
      return next;
    });
  };
  const setDay = (date: string, s: State | null, note?: string, win?: Win | null) => {
    if (win !== undefined) { if (win && (win.from || win.to)) times.current.set(date, win); else times.current.delete(date); }
    if (s !== "free" && s !== "maybe") times.current.delete(date);
    const next = new Map(mine);
    if (s) next.set(date, s); else next.delete(date);
    const nn = new Map(dayNotes);
    if (note !== undefined) { if (note.trim()) nn.set(date, note.trim()); else nn.delete(date); }
    setMine(next); setDayNotes(nn);
    scheduleSave(next, nn);
  };

  // A41: a day tapped before joining used to do nothing. Signed in, it adds you and saves the day. Otherwise it asks for a name.
  const start = async (date: string) => {
    if (plan.lock_joins && !view.admin) return say("The organiser isn't taking new names on this plan");
    if (!view.me.name) {
      say("Add your name first, then tap your days");
      document.querySelector<HTMLInputElement>("#join input")?.focus();
      return;
    }
    if (starting.current) { starting.current.add(date); return; }
    const days = (starting.current = new Set([date]));
    setSaved("Saving…");
    try {
      const { participant } = await api<Joined>("POST", `/plans/${slug}/participants`, { name: view.me.name });
      // Reloading also switches the page over to this person.
      // Days tapped while this saves are kept too.
      for (let n = 0; n < days.size; await reload()) {
        n = days.size;
        await api("PUT", `/plans/${slug}/participants/${participant.id}/responses`, [...days].map((d) => ({ date: d, state: "free", note: null, from: null, to: null })));
      }
      setSaved("Sweet, saved!");
      say(`You're in as ${participant.name}`);
    } catch (e) {
      setSaved("");
      say((e as ApiErr).message);
      await reload();
    } finally { starting.current = null; }
  };

  const act = async (fn: () => Promise<unknown>, okText?: string) => {
    try { await fn(); if (okText) say(okText); await reload(); }
    catch (e) { say((e as ApiErr).message); await reload(); }
  };

  const onPledge = (it: Item, qty: number) => act(() => api("PUT", `/plans/${slug}/items/${it.id}/pledge`, { qty, participant_id: activeId }), qty ? "Legend! You're bringing it" : "No worries, taken back");

  return (
    <div class={`wrap ${plan.features.bring_list ? "rails" : ""}`}>
      {/* Centre first, then the rail, so keyboard and screen reader users reach the calendar first (A23). */}
      <main class="rail-main">
      <header class="top">
        <div style="min-width:0;flex:1 1 260px">
          <div class="eventLabel"><span class="weather" aria-hidden="true" />{plan.chosen_date ? "Date confirmed" : "Group event"}</div>
          <h1>{plan.title}</h1>
          <p class="sub">{plan.chosen_date ? "It's on! See you there" : plan.length_days > 1 ? `It goes for ${plan.length_days} days. Choose every day that works for you.` : "Choose the days that work for you."}</p>
          {plan.note && <p class="small" style="white-space:pre-wrap;margin:6px 0 0">{plan.note}</p>}
        </div>
        {me ? (
          <section class="me-box" aria-label="Your response">
            <div class="me-profile">
              <Sticker p={me} tilt={false} />
              <div class="me-identity">
                <strong>{ownResponse ? `You are ${me.name}` : `Filling in for ${me.name}`}</strong>
                {view.me.saved_ids.includes(me.id) ? (
                  <a class="me-saved" href={location.pathname + "?view=account"}>
                    <PlanIcon name="saved" />Saved to your account
                  </a>
                ) : ownResponse && (
                  <button class="me-save" onClick={() => setSheet({ t: "account" })}>Save to a free account</button>
                )}
              </div>
              {!readOnly && (
                <button class="me-edit" aria-label="Customise" title="Customise your sticker" onClick={() => setSheet({ t: "sticker" })}>
                  <PlanIcon name="edit" /><span>Customise</span>
                </button>
              )}
            </div>
            {view.me.editable_ids.length > 1 && (
              <label class="me-switch">Who you're filling in for
                <select value={activeId ?? ""} onChange={(e) => loadMine(view, (e.target as HTMLSelectElement).value)}>
                  {view.me.editable_ids.map((id) => <option value={id} key={id}>{people.get(id)?.name}</option>)}
                </select>
              </label>
            )}
            {!readOnly && (!plan.lock_joins || !me.declined) && (
              <div class="me-actions">
                {!plan.lock_joins && (
                  <button onClick={() => setSheet({ t: "join", onBehalf: true })}>
                    <PlanIcon name="addGuest" /><span>Respond on someone else’s behalf</span>
                  </button>
                )}
                {!me.declined && (
                  <button class="me-decline" onClick={() => {
                    if (confirm(`Can't make it at all? We'll mark every day busy for ${me.name}.`))
                      act(() => api("PATCH", `/plans/${slug}/participants/${me.id}`, { declined: true }), "No worries, we've let them know");
                  }}>
                    <PlanIcon name="decline" />Can't make it
                  </button>
                )}
              </div>
            )}
          </section>
        ) : null}
      </header>

      {(place || range) && (
        <div class="locbar">
          {place && <span class="place"><PlanIcon name="pin" />{plan.location_name ?? plan.location_address}</span>}
          <span class="range"><PlanIcon name="dates" />{range}</span>
        </div>
      )}
      <div class="eventTools">
      <PlanActions slug={slug} place={place} pin={plan.location_pinned ? plan.location_point : null} chosen={plan.chosen_date} calendar={plan.features.calendar} feedKey={plan.feed_key} />
      <PlanNav rides={plan.features.transport || plan.features.map} supplies={plan.features.bring_list} />
      </div>

      {plan.chosen_date ? (
        <div class="banner" role="status">
          <strong>🎉 It's {formatRun(plan.chosen_date, plan.chosen_end, true)}</strong>
        </div>
      ) : null}
      {readOnly && <p class="banner" style="background:var(--line);border-color:var(--line-2)">{plan.closed ? "This plan has closed, so it's read-only now." : "The organiser has locked this plan, so it's read-only for now."}</p>}

      {!me && !readOnly && <JoinCard slug={slug} view={view} onJoined={async (r, declined) => { const v = await reload(); if (v) loadMine(v, r.participant.id); if (declined) say("Thanks for letting them know"); else setSheet({ t: "link", link: r.edit_link, name: r.participant.name }); }} />}

      {me?.declined && (
        <div class="banner" role="status" style="background:var(--line);border-color:var(--line-2)">
          <strong>You've said you can't make it, {me.name}.</strong> The organiser can see that.
          {!readOnly && <div class="row" style="margin-top:6px"><button class="btn small" onClick={() => act(() => api("PATCH", `/plans/${slug}/participants/${me.id}`, { declined: false }), "Yay! Tap the days you're free")}>Actually, I can make it</button></div>}
        </div>
      )}

      {/* Most free is a landscape band, then the calendar at full width, then everything else (A18, A22). */}
      <div class="stack cal-first">
        <MostFree days={view.runs ?? view.days} today={plan.today} people={people} onOpen={(d) => setSheet({ t: "day", date: d })} />
        <div class="stack" style="min-width:0">
          <section id="dates" tabIndex={-1} class="card cal-main" aria-label="Calendar">
            <CalendarPeople view={view} activeId={activeId} mine={mine} renderCalendar={(pickGuest) => <>
            {me && !me.declined && !readOnly && dates.length>0 && <div class="voteProgress">
              <progress aria-label="Dates answered" max={dates.length} value={mine.size}/>
              <span>{mine.size} of {dates.length} answered</span>
            </div>}
            <StickerCalendar onPerson={pickGuest}
              dates={dates} today={plan.today} chosen={plan.chosen_date} chosenEnd={plan.chosen_end} best={best} bestEnd={bestEnd} people={people} others={others} mine={mine}
              activeId={readOnly ? null : activeId} onStart={start} noteDays={noteDays} readOnly={readOnly} justLanded={landed}
              counts={plan.show_results || view.admin ? undefined : counts}
              onCycle={cycle} onPaint={paint} onOpenDay={(d) => setSheet({ t: "day", date: d })}
            />
            <div class="legend">
              {me ? <span class="row"><Sticker p={me} size="sm" state="free" tilt={false} /> 1 tap free</span> : <span>Stickers show who's free</span>}
              {me && <span class="row"><Sticker p={me} size="sm" state="maybe" tilt={false} /> 2 maybe</span>}
              {me && <span class="row"><Sticker p={me} size="sm" state="busy" tilt={false} /> 3 busy, 4 peel off</span>}
              <span class="saved" aria-live="polite">{saved}</span>
            </div>
            {me && !readOnly && (
              <div class="row" style="margin-top:8px">
                <button class="btn small" onClick={() => paint(dates.filter(isWeekend), "free")}>All weekends free</button>
                <button class="btn small ghost" onClick={() => { if (confirmClear()) paint(dates, null); }}>Clear all</button>
                <span class="small muted">Tip: on a phone, press and hold a day, then slide to paint a run of days.</span>
              </div>
            )}
            </>} />
          </section>
          <Polls polls={view.polls} slug={slug} people={people} me={me && !me.declined && !readOnly ? me.id : null} joined={!!me} act={act} />
        </div>


        <div class="full stack">
          {me && showPrompt && !readOnly && plan.features.transport && (
            <CarpoolPrompt initial={me}
              onSave={async (v) => { await api("PATCH", `/plans/${slug}/participants/${me.id}`, v); setShowPrompt(false); say(v.ride === "own_way" || v.ride === "public_transport" ? "Sweet, see you there" : "Sweet, you're on the map"); await reload(); }}
              onSkip={() => { localStorage.setItem(`cl_skip_ride_${slug}_${me.id}`, "1"); setShowPrompt(false); }} />
          )}
          {(plan.features.transport || plan.features.map) && <CarpoolCard slug={slug} features={plan.features} showPeople={plan.show_results || view.admin} carpool={view.carpool} people={people} activeId={activeId} editable={editable} readOnly={readOnly}
            onHop={(d, r) => act(() => api("PUT", `/plans/${slug}/carpool/${d}`, { rider_id: r ?? activeId }), r ? "Offered!" : "You're in!")}
            onLeave={(d, r) => act(() => api("DELETE", `/plans/${slug}/carpool/${d}/riders/${r}`), "Done")}
            onChange={() => setSheet({ t: "ride" })} />}
        </div>
      </div>
      <AgentSwitch slug={slug} agent={view.me.agent} act={act} />
      </main>

      {plan.features.bring_list && <aside id="list" tabIndex={-1} class="rail" aria-label="Group Bring List">
          <BringLists items={view.items} people={people} activeId={activeId} readOnly={readOnly} editable={editable} onPledge={onPledge}
            onAdd={async (title, qty) => act(() => api("POST", `/plans/${slug}/items`, { title, qty_needed: qty, list: "can_bring", participant_id: activeId }), "Added")}
            onRemove={(it) => act(() => api("DELETE", `/plans/${slug}/items/${it.id}`), "Removed")} />
      </aside>}

      {sheet?.t === "account" && me && <AccountSheet name={me.name} onClose={() => setSheet(null)} onDone={async (m) => { setSheet(null); say(m); await reload(); }} />}
      {sheet?.t === "day" && (
        <DaySheet date={sheet.date} view={view} people={people} me={me} mine={mine.get(sheet.date) ?? null} myNote={dayNotes.get(sheet.date) ?? ""} readOnly={readOnly} editable={editable}
          myWin={times.current.get(sheet.date) ?? null}
          onClose={() => setSheet(null)} onSet={(s, note, win) => setDay(sheet.date, s, note, win)}
          onAddNote={(text, colour) => act(() => api("POST", `/plans/${slug}/notes`, { text, colour, date: sheet.date, participant_id: activeId }), "Stuck up!")}
          onRemoveNote={(id) => act(() => api("DELETE", `/plans/${slug}/notes/${id}`), "Note removed")} />
      )}
      {sheet?.t === "sticker" && me && (
        <Sheet title="Customise your sticker" onClose={() => setSheet(null)}>
          <StickerPicker person={me} onSave={(st) => act(async () => { await api("PATCH", `/plans/${slug}/participants/${me.id}`, { sticker: st }); setSheet(null); }, "Looking good")} />
        </Sheet>
      )}
      {sheet?.t === "join" && (
        <Sheet title={sheet.onBehalf ? "Respond on someone else’s behalf" : "Add your name"} onClose={() => setSheet(null)}>
          <p class="small muted">Enter their name to mark the days they’re free. Their profile will show that you added them.</p>
          <JoinForm slug={slug} onBehalf onJoined={async (r) => { const v = await reload(); if (v) loadMine(v, r.participant.id); setSheet({ t: "link", link: r.edit_link, name: r.participant.name }); }} />
        </Sheet>
      )}
      {sheet?.t === "link" && (
        <Sheet title="Sweet, you're in!" onClose={() => setSheet(null)}>
          <p>{view.me.participant_ids.includes(people.get(activeId ?? "")?.id ?? "") && sheet.name === me?.name ? "Keep this link to edit your days from another phone or computer." : `Send this to ${sheet.name} so they can take over their own days.`}</p>
          <div class="linkbox"><code>{sheet.link}</code><button class="btn small primary" onClick={async () => say((await copyText(sheet.link)) ? "Copied" : "Couldn't copy")}>Copy</button></div>
          <p class="small muted">Anyone with this link can edit this profile, so keep it to yourself.</p>
          <button class="btn block" onClick={() => setSheet(null)}>Got it</button>
        </Sheet>
      )}
      {sheet?.t === "ride" && me && (
        <Sheet title="How are you getting there?" onClose={() => setSheet(null)}>
          <CarpoolPrompt title="How you're getting there" initial={me}
            onSave={async (v) => { await api("PATCH", `/plans/${slug}/participants/${me.id}`, v); setSheet(null); say("Saved"); await reload(); }}
            onSkip={async () => { await act(() => api("PATCH", `/plans/${slug}/participants/${me.id}`, { ride: null })); setSheet(null); }} />
        </Sheet>
      )}
      <Toast text={toast} />
    </div>
  );
}

function confirmClear() {
  return window.confirm("Peel all your stickers off?");
}

interface Joined { participant: Person; edit_link: string }

function JoinForm({ slug, onBehalf, onJoined, guests = [], initial = "" }: { initial?: string; slug: string; onBehalf?: boolean; onJoined: (r: Joined, declined: boolean) => void; guests?: string[] }) {
  const [name, setName] = useState(initial);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (n: string, declined = false) => {
    if (!n.trim()) return;
    setBusy(true);
    try { onJoined(await api<Joined>("POST", `/plans/${slug}/participants`, { name: n, on_behalf: !!onBehalf, declined }), declined); }
    catch (e) { setErr(e as ApiErr); }
    finally { setBusy(false); }
  };
  return (
    <form class="stack" onSubmit={(e) => { e.preventDefault(); submit(name); }}>
      {guests.length > 0 && (
        <div>
          <div class="small" style="font-weight:800">Tap your name</div>
          <div class="row" style="margin-top:6px">{guests.map((g) => <button type="button" class="btn small" key={g} onClick={() => submit(g)}>{g}</button>)}</div>
        </div>
      )}
      <label class="field">
        <span>{onBehalf ? "Their name" : guests.length ? "Or type your name" : "Your name"}</span>
        <input value={name} maxLength={LIMITS.name} autoComplete={onBehalf ? "off" : "given-name"} onInput={(e) => { setName((e.target as HTMLInputElement).value); setErr(null); }} placeholder={onBehalf ? "Grandma" : "Alex"} />
      </label>
      {err?.code === "name_taken" ? (
        <div class="card" role="alert">
          <strong>{err.message}</strong>
          <p class="small" style="margin:6px 0 0">If it's you, open your personal edit link on this device (it's in your messages), or ask the organiser to send it. Not you? Add your last initial, like "{name.trim()} {"B."}".</p>
        </div>
      ) : err ? <p class="error" role="alert">{err.message}</p> : null}
      <div class="row">
        <button class="btn primary" disabled={busy || !name.trim()}>{onBehalf ? "Add them" : "I'm keen!"}</button>
        <button type="button" class="btn" disabled={busy || !name.trim()} onClick={() => submit(name, true)}>{onBehalf ? "They can't make it" : "Can't make it"}</button>
      </div>
    </form>
  );
}

function JoinCard({ slug, view, onJoined }: { slug: string; view: PlanView; onJoined: (r: Joined, declined: boolean) => void }) {
  if (view.plan.lock_joins) return <p class="banner" style="background:var(--line);border-color:var(--line-2)">The organiser isn't taking new names on this plan.</p>;
  return (
    <section id="join" class="card hl" style="margin-top:14px" aria-labelledby="join-h">
      <h2 id="join-h">Who's keen?</h2>
      <p class="small muted" style="margin:4px 0 10px">{view.me.name ? `You're signed in as ${view.me.name}. Tap a day on the calendar and we'll add you and save it.` : "Add your name, then tap a day to save your availability. No account needed."}</p>
      <JoinForm slug={slug} onJoined={onJoined} guests={view.plan.guests_waiting} initial={view.me.name ?? ""} />
    </section>
  );
}

type Win = { from: string | null; to: string | null };

/** "after 5:00 pm", "before 12:00 pm", "10:00 am to 2:30 pm" (A12). */
function winText(from?: string | null, to?: string | null) {
  const t = (v: string) => { const [h, m] = v.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
  if (from && to) return `${t(from)} to ${t(to)}`;
  if (from) return `after ${t(from)}`;
  if (to) return `before ${t(to)}`;
  return "all day";
}

/**
 * A12: all day, after, before or between. Native time inputs: typed on a computer, and the
 * wheel picker on iPhone and Android. Astra's design pass can swap in a custom spinner.
 */
function WindowPicker({ win, onSave }: { win: Win | null; onSave: (w: Win | null) => void }) {
  const initial: "all" | "after" | "before" | "between" = !win || (!win.from && !win.to) ? "all" : win.from && win.to ? "between" : win.from ? "after" : "before";
  const [mode, setMode] = useState(initial);
  const [from, setFrom] = useState(win?.from ?? "17:00");
  const [to, setTo] = useState(win?.to ?? "12:00");
  const bad = mode === "between" && from >= to;
  const save = () => onSave(mode === "all" ? null : mode === "after" ? { from, to: null } : mode === "before" ? { from: null, to } : { from, to });
  return (
    <div class="stack" style="gap:8px">
      <div class="row" role="radiogroup" aria-label="When are you free?">
        {([["all", "All day"], ["after", "After"], ["before", "Before"], ["between", "Between"]] as const).map(([m, label]) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} class={`btn small ${mode === m ? "soft" : "ghost"}`} onClick={() => setMode(m)}>{label}</button>
        ))}
      </div>
      {mode !== "all" && (
        <div class="row">
          {(mode === "after" || mode === "between") && <label class="field" style="margin:0"><span>{mode === "between" ? "From" : "After"}</span><input type="time" step={900} value={from} onInput={(e) => setFrom((e.target as HTMLInputElement).value)} /></label>}
          {(mode === "before" || mode === "between") && <label class="field" style="margin:0"><span>{mode === "between" ? "To" : "Before"}</span><input type="time" step={900} value={to} onInput={(e) => setTo((e.target as HTMLInputElement).value)} /></label>}
        </div>
      )}
      {bad && <p class="error small">The end time has to be after the start time.</p>}
      <button class="btn small primary" disabled={bad} onClick={save}>Save time</button>
    </div>
  );
}

function DaySheet(p: {
  date: string; view: PlanView; people: Map<string, Person>; me: Person | null; mine: State | null; myNote: string; readOnly: boolean; editable: Set<string>;
  myWin: Win | null;
  onClose: () => void; onSet: (s: State | null, note?: string, win?: Win | null) => void; onAddNote: (text: string, colour: string) => void; onRemoveNote: (id: string) => void;
}) {
  const [note, setNote] = useState(p.myNote);
  const day = p.view.days.find((d) => d.date === p.date);
  const rs = p.view.responses.filter((r) => r.date === p.date);
  const notes = p.view.notes.filter((n) => n.date === p.date);
  const groups: [State, string][] = [["free", "Free"], ["maybe", "Maybe"], ["busy", "Can’t make it"]];
  return (
    <Sheet title={formatDay(p.date, true)} onClose={p.onClose}>
      <div class="stack">
        {p.view.plan.chosen_date && p.date >= p.view.plan.chosen_date && p.date <= p.view.plan.chosen_end! && <span class="badge ok">{p.view.plan.length_days > 1 ? "One of the final dates!" : "This is the day!"}</span>}
        {day && <p class="muted" style="margin:0">{day.free} free, {day.maybe} maybe, {day.busy} busy, {day.unknown} not answered</p>}
        {day?.shared_window !== undefined && <p class="small" style="margin:0">{day.shared_window ? <>Everyone free can do <strong>{winText(day.shared_window.from, day.shared_window.to === "24:00" ? null : day.shared_window.to)}</strong></> : "Free people's times don't overlap"}</p>}
        {groups.map(([st, label]) => {
          const list = rs.filter((r) => r.state === st);
          return list.length ? (
            <div key={st}>
              <strong class="small">{label}</strong>
              <ul class="list">{list.map((r) => { const pp = p.people.get(r.participant_id); return pp ? <li key={r.participant_id}><Sticker p={pp} size="sm" state={st} /> <span>{pp.name}</span>{(r.from || r.to) && <span class="small">{winText(r.from, r.to)}</span>}{r.note && <span class="muted small">“{r.note}”</span>}</li> : null; })}</ul>
            </div>
          ) : null;
        })}
        {!!day?.people?.unknown.length && <div>
          <strong class="small">Unanswered</strong>
          <ul class="list">{day.people.unknown.map(id => {
            const guest = p.people.get(id);
            return guest && <li key={id}><Sticker p={guest} size="sm" />{guest.name}</li>;
          })}</ul>
        </div>}
        {notes.map((n) => <StickyNote key={n.id} n={n} people={p.people} canRemove={!p.readOnly && (p.view.admin || (!!n.participant_id && p.editable.has(n.participant_id)))} onRemove={() => p.onRemoveNote(n.id)} />)}
        {p.me && !p.readOnly && (
          <>
            <div>
              <strong class="small">Are you free?</strong>
              <div class="row" style="margin-top:6px" role="group" aria-label="Your answer">
                <button class={`btn ${p.mine === "free" ? "primary" : ""}`} aria-pressed={p.mine === "free"} onClick={() => p.onSet("free")}>Free</button>
                <button class={`btn ${p.mine === "busy" ? "soft" : ""}`} aria-pressed={p.mine === "busy"} onClick={() => p.onSet("busy", undefined, null)}>Not free</button>
                <button class={`btn small ${p.mine === "maybe" ? "soft" : "ghost"}`} aria-pressed={p.mine === "maybe"} onClick={() => p.onSet("maybe")}>Maybe</button>
                <button class="btn small ghost" aria-pressed={!p.mine} onClick={() => p.onSet(null, undefined, null)}>Peel off</button>
              </div>
            </div>
            {(p.mine === "free" || p.mine === "maybe") && <WindowPicker win={p.myWin} onSave={(w) => p.onSet(p.mine, undefined, w)} />}
            <label class="field">
              <span>Short note for this day</span>
              <div class="row" style="flex-wrap:nowrap">
                <input value={note} maxLength={LIMITS.dayNote} placeholder="after 3 pm" onInput={(e) => setNote((e.target as HTMLInputElement).value)} />
                <button class="btn small" onClick={() => p.onSet(p.mine ?? "free", note)}>Save</button>
              </div>
            </label>
            <NoteComposer date={p.date} onAdd={p.onAddNote} />
          </>
        )}
      </div>
    </Sheet>
  );
}
