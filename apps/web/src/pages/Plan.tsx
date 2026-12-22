import "../styles/guest-dates.css";
import { canStart, ProposalForm, Proposals, ProposedStart } from "../components/Proposals";
import { CalendarPeople } from "../components/CalendarPeople";
import { PageLoading } from "../components/Brand";
import { jumpTo, PlanContents, PlanIcon } from "../components/PlannerArt";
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
import { AnswerPicker } from "../components/Availability";
import { StickerCalendar } from "../components/StickerCalendar";
import { MostFree } from "../components/MostFree";
import { NoteComposer, StickyNote } from "../components/Board";
import { BringLists } from "../components/BringLists";
import { CarpoolCard, CarpoolPrompt } from "../components/Carpool";
import { StickerPicker } from "../components/StickerPicker";
import { Sheet, Toast } from "../components/Sheet";
import { LockedPlan } from "../components/PlanLock";

type SheetKind = null | { t:"proposal"; date:string } | { t: "day"; date: string } | { t: "sticker" } | { t: "join"; onBehalf: boolean } | { t: "link"; link: string; name: string } | { t: "ride" } | { t: "account" };

export function PlanPage({ slug }: { slug: string }) {
  const pending = useRef(false);
  const [dateView, setDateView] = useState<"list" | "month" | null>(null);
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
  const starting = useRef(false);
  const [joining, setJoining] = useState(false);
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
  const upcoming = dates.filter(d => d >= plan.today);
  const list = dateView ? dateView === "list" : dates.length <= 14 && dates[0] >= plan.today;
  const answered = upcoming.filter(d => mine.has(d)).length;
  const canAnswer = !readOnly && !me?.declined && !joining && (!!me || (!!view.me.name && (!plan.lock_joins || view.admin)));
  const propose = canAnswer && me && plan.features.proposals && !plan.chosen_date
    ? (date:string) => setSheet({t:"proposal",date}) : undefined;
  const browse = !me && !readOnly && !plan.lock_joins;
  const goToJoin = () => {
    document.querySelector<HTMLInputElement>("#join input")?.focus({ preventScroll: true });
    document.getElementById("join")?.scrollIntoView({block: "center"});
  };
  const closeEditLink = () => {
    setSheet(null);
    if (ownResponse && !me.declined && upcoming.length) {
      requestAnimationFrame(() => jumpTo("dates"));
    }
  };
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

  // One change for the whole selection. The API replaces the response list,
  // so always include earlier answers and their times, even for past dates.
  const answer = async (ds: string[], state: State | null, note?: string, win?: Win | null) => {
    if (!canAnswer || !ds.length || ds.some(d => !upcoming.includes(d))) return;
    if (!me) {
      if (!state || starting.current || !view.me.name) return;
      starting.current = true;
      setJoining(true);
      setSaved("Saving…");
      try {
        const { participant } = await api<Joined>("POST", `/plans/${slug}/participants`, { name: view.me.name });
        await api("PUT", `/plans/${slug}/participants/${participant.id}/responses`, ds.map(date => ({ date, state, note: null, from: null, to: null })));
        setSaved("Sweet, saved!");
        say(`You're in as ${participant.name}`);
      } catch (e) {
        setSaved("");
        say((e as ApiErr).message);
      } finally {
        const fresh = await reload();
        if (fresh) loadMine(fresh, fresh.me.participant_ids[0] ?? fresh.me.editable_ids[0] ?? null);
        starting.current = false;
        setJoining(false);
      }
      return;
    }
    const next = new Map(mine);
    const notes = new Map(dayNotes);
    for (const date of ds) {
      if (state) next.set(date, state);
      else next.delete(date);
      if (!state || state === "busy" || win === null) times.current.delete(date);
      else if (win) times.current.set(date, win);
      if (!state || note === "") notes.delete(date);
      else if (note !== undefined) notes.set(date, note.trim());
    }
    setMine(next);
    setDayNotes(notes);
    if (ds.length === 1 && !reducedMotion()) {
      setLanded(ds[0]);
      window.setTimeout(() => setLanded(null), 250);
    }
    scheduleSave(next, notes);
  };

  const act = async (fn: () => Promise<unknown>, okText?: string) => {
    try { await fn(); if (okText) say(okText); await reload(); }
    catch (e) { say((e as ApiErr).message); await reload(); }
  };

  const onPledge = (it: Item, qty: number) => act(() => api("PUT", `/plans/${slug}/items/${it.id}/pledge`, { qty, participant_id: activeId }), qty ? "Legend! You're bringing it" : "No worries, taken back");

  return (
    <div class={`wrap eventPage guestPlan ${plan.features.bring_list ? "rails" : ""}`}>
      <PlanContents view={view} />
      {/* Centre first, then the rail, so keyboard and screen reader users reach the calendar first (A23). */}
      <main class="rail-main">
      <header id="overview" tabIndex={-1} class="top">
        <div style="min-width:0;flex:1 1 260px">
          <div class="eventLabel"><span class="weather" aria-hidden="true" />{plan.chosen_date ? "Date confirmed" : "Group event"}</div>
          <h1>{plan.title}</h1>
          <p class="sub">{plan.chosen_date ? "It's on! See you there" : plan.length_days > 1 ? `It goes for ${plan.length_days} days. Choose every day that works for you.` : browse ? "See which days work for the group before you reply." : "Choose the days that work for you."}</p>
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
                <select disabled={pending.current} value={activeId ?? ""} onChange={(e) => loadMine(view, (e.target as HTMLSelectElement).value)}>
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
      </div>

      {plan.chosen_date ? (
        <div class="banner" role="status">
          <strong>🎉 It's {formatRun(plan.chosen_date, plan.chosen_end, true)}</strong>
        </div>
      ) : null}
      {readOnly && <p class="banner" style="background:var(--line);border-color:var(--line-2)">{plan.closed ? "This plan has closed, so it's read-only now." : "The organiser has locked this plan, so it's read-only for now."}</p>}


      {me?.declined && (
        <div class="banner" role="status" style="background:var(--line);border-color:var(--line-2)">
          <strong>You've said you can't make it, {me.name}.</strong> The organiser can see that.
          {!readOnly && <div class="row" style="margin-top:6px"><button class="btn small" onClick={() => act(() => api("PATCH", `/plans/${slug}/participants/${me.id}`, { declined: false }), "Yay! Tap the days you're free")}>Actually, I can make it</button></div>}
        </div>
      )}

      {/* Let guests answer before comparing the group’s top dates. */}
      <div class="stack cal-first">
        <div class="stack" style="min-width:0">
          <section id="dates" tabIndex={-1} class="card cal-main" aria-label="Calendar">
            <div class="dateHeading">
              <div>
                <h2>{canAnswer && upcoming.length ? (me && !ownResponse ? "Availability for " + me.name : "Your availability") : "Event dates"}</h2>
                {me && canAnswer && upcoming.length > 0 && <div class="voteProgress">
                  <progress aria-label="Dates answered" max={upcoming.length} value={answered}/>
                  <span>{answered} of {upcoming.length} {dates.length !== upcoming.length ? "upcoming dates " : ""}answered</span>
                </div>}
              </div>
              <div role="group" aria-label="Date view" class="dateViews">
                <button type="button" aria-pressed={list} onClick={()=>setDateView("list")}>List</button>
                <button type="button" aria-pressed={!list} onClick={()=>setDateView("month")}>Month</button>
              </div>
            </div>
            {browse && <div class="browseHint">
              <span>{plan.show_results || view.admin ? "Tap a date to see replies." : "Tap a date to see totals."}</span>
              <button type="button" onClick={goToJoin}>Add your name <span aria-hidden="true">↓</span></button>
            </div>}
            <CalendarPeople view={view} activeId={activeId} mine={mine} renderCalendar={(pickGuest) => <>
            <StickerCalendar list={list} key={[activeId, plan.today, canAnswer, dates.join(",")].join("|")} onPerson={pickGuest}
              dates={dates} today={plan.today} chosen={plan.chosen_date} chosenEnd={plan.chosen_end} best={best} bestEnd={bestEnd} people={people} others={others} mine={mine}
              activeId={activeId} canVote={canAnswer} noteDays={noteDays} justLanded={landed}
              counts={plan.show_results || view.admin ? undefined : counts}
              propose={propose} canPropose={d=>canStart(plan,d)} onAnswer={answer} onOpenDay={(d) => setSheet({ t: "day", date: d })}
            />
            <div class="legend">
              {!list && (me ? <>
                <span class="row"><Sticker p={me} size="sm" state="free" tilt={false} /> Free</span>
                <span class="row"><Sticker p={me} size="sm" state="maybe" tilt={false} /> Maybe</span>
                <span class="row"><Sticker p={me} size="sm" state="busy" tilt={false} /> Busy</span>
              </> : <span>Stickers show who's free</span>)}
              <span class="saved" aria-live="polite">{saved}</span>
            </div>
            {me && canAnswer && upcoming.length > 0 && (
              <div class="row" style="margin-top:8px">
                {upcoming.some(isWeekend) && <button class="btn small" onClick={() => answer(upcoming.filter(isWeekend), "free")}>All weekends free</button>}
                <button class="btn small ghost" disabled={!answered} onClick={() => { if (confirmClear()) answer(upcoming, null); }}>Clear upcoming answers</button>
              </div>
            )}
            </>} />
            <Proposals view={view} act={act} open={propose && (()=>propose(upcoming.find(d=>canStart(plan,d)) ?? ""))}/>
          </section>
          {!me && !readOnly && <JoinCard slug={slug} view={view} onJoined={async (r, declined) => { const v = await reload(); if (v) loadMine(v, r.participant.id); if (declined) say("Thanks for letting them know"); else setSheet({ t: "link", link: r.edit_link, name: r.participant.name }); }} />}
          <MostFree days={view.runs ?? view.days} today={plan.today} people={people} onOpen={(d) => setSheet({ t: "day", date: d })} />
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
      {sheet?.t === "proposal" && propose && me && (
        <ProposalForm initial={sheet.date} plan={plan} participant={me.id} close={()=>setSheet(null)}
          saved={()=>{ setSheet(null); say("Proposal sent to the organiser"); void reload(); }} />
      )}
      {sheet?.t === "day" && (
        <DaySheet propose={propose && canStart(plan,sheet.date) ? ()=>propose(sheet.date) : undefined} date={sheet.date} view={view} people={people} me={me} mine={mine.get(sheet.date) ?? null} myNote={dayNotes.get(sheet.date) ?? ""} readOnly={readOnly || !!me?.declined || sheet.date < plan.today} editable={editable}
          canAnswer={canAnswer && sheet.date >= plan.today && dates.includes(sheet.date)}
          onJoin={() => {
            setSheet(null);
            requestAnimationFrame(goToJoin);
          }}
          myWin={times.current.get(sheet.date) ?? null}
          onClose={() => setSheet(null)} onSet={(s, note, win) => answer([sheet.date], s, note, win)}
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
        <Sheet title="Sweet, you're in!" onClose={closeEditLink}>
          <p>{view.me.participant_ids.includes(people.get(activeId ?? "")?.id ?? "") && sheet.name === me?.name ? "Keep this link to edit your days from another phone or computer." : `Send this to ${sheet.name} so they can take over their own days.`}</p>
          <div class="linkbox"><code>{sheet.link}</code><button class="btn small primary" onClick={async () => say((await copyText(sheet.link)) ? "Copied" : "Couldn't copy")}>Copy</button></div>
          <p class="small muted">Anyone with this link can edit this profile, so keep it to yourself.</p>
          <button class="btn block" onClick={closeEditLink}>Got it</button>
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
  return window.confirm("Clear your availability and personal notes for today and future dates?");
}

interface Joined { participant: Person; edit_link: string }

function JoinForm({ slug, onBehalf, onJoined, guests = [], initial = "" }: { initial?: string; slug: string; onBehalf?: boolean; onJoined: (r: Joined, declined: boolean) => void; guests?: string[] }) {
  const [name, setName] = useState(initial);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (n: string, declined = false) => {
    if (busy || !n.trim()) return;
    setBusy(true);
    try { await onJoined(await api<Joined>("POST", `/plans/${slug}/participants`, { name: n, on_behalf: !!onBehalf, declined }), declined); }
    catch (e) { setErr(e as ApiErr); }
    finally { setBusy(false); }
  };
  return (
    <form class="stack" onSubmit={(e) => { e.preventDefault(); submit(name); }}>
      {guests.length > 0 && (
        <div>
          <div class="small" style="font-weight:800">Choose your name</div>
          <div class="row" style="margin-top:6px">{guests.map((g) => <button type="button" class="btn small" key={g} aria-pressed={name === g} onClick={() => { setName(g); setErr(null); }}>{g}</button>)}</div>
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
    <section id="join" class="card hl" aria-labelledby="join-h">
      <h2 id="join-h">Ready to reply?</h2>
      <p class="small muted" style="margin:4px 0 10px">{view.me.name ? `You're signed in as ${view.me.name}. Choose your availability to join the event.` : "Add your name, then choose your availability. No account needed."}</p>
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
  propose?:()=>void;
  date: string; view: PlanView; people: Map<string, Person>; me: Person | null; mine: State | null; myNote: string; readOnly: boolean; editable: Set<string>;
  myWin: Win | null; canAnswer: boolean; onJoin: () => void;
  onClose: () => void; onSet: (s: State | null, note?: string, win?: Win | null) => void; onAddNote: (text: string, colour: string) => void; onRemoveNote: (id: string) => void;
}) {
  const [note, setNote] = useState(p.myNote);
  const day = p.view.days.find((d) => d.date === p.date);
  const rs = p.view.responses.filter((r) => r.date === p.date);
  const notes = p.view.notes.filter((n) => n.date === p.date);
  const groups: [State, string][] = [["free", "Free"], ["maybe", "Maybe"], ["busy", "Can’t make it"]];
  return (
    <Sheet title={formatDay(p.date, true)} onClose={p.onClose}>
      <div class="stack dayResponse">
        {p.view.plan.chosen_date && p.date >= p.view.plan.chosen_date && p.date <= p.view.plan.chosen_end! && <span class="badge ok">{p.view.plan.length_days > 1 ? "One of the final dates!" : "This is the day!"}</span>}
        <ProposedStart view={p.view} date={p.date}/>
        {p.canAnswer ? <div class="pickAnswer">
          <strong>{p.me ? "Your availability" : "Join as " + p.view.me.name}</strong>
          <AnswerPicker value={p.mine} allowClear={!!p.me} onChoose={s => { p.onSet(s, note === p.myNote ? undefined : note); p.onClose(); }}/>
        </div> : p.date < p.view.plan.today ? <p class="small muted">Past date · View only</p>
          : null}
        {p.me && p.canAnswer && (
          <>
            {(p.mine === "free" || p.mine === "maybe") && <WindowPicker win={p.myWin} onSave={(w) => p.onSet(p.mine, undefined, w)} />}
            <label class="field">
              <span>Short note for this day</span>
              <div class="row" style="flex-wrap:nowrap">
                <input value={note} maxLength={LIMITS.dayNote} placeholder="after 3 pm" onInput={(e) => setNote((e.target as HTMLInputElement).value)} />
                <button class="btn small" onClick={() => p.onSet(p.mine ?? "free", note)}>Save</button>
              </div>
            </label>
          </>
        )}
        {p.propose && <button class="otherTime" onClick={p.propose}>Propose a different time</button>}
        <div class="dayReplies">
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
        </div>
        {!p.me && !p.readOnly && !p.view.plan.lock_joins && <button class="btn primary" onClick={p.onJoin}>Add your name to respond</button>}
        {notes.map((n) => <StickyNote key={n.id} n={n} people={p.people} canRemove={!p.readOnly && (p.view.admin || (!!n.participant_id && p.editable.has(n.participant_id)))} onRemove={() => p.onRemoveNote(n.id)} />)}
        {p.me && p.canAnswer && <NoteComposer date={p.date} onAdd={p.onAddNote} />}
      </div>
    </Sheet>
  );
}
