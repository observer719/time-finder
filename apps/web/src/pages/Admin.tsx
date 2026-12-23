import { nextWeekends } from "../lib/weekends";
import { InviteDesign, makeCard, type Theme } from "../components/InviteDesign";
import { Invitation } from "../components/Invitation";
import { LengthPicker } from "../components/LengthPicker";
import { PreviewPicker, uploadPicture } from "../components/PreviewPicker";
import { PageLoading } from "../components/Brand";
import { NewPlanPassword } from "../components/PlanLock";
import { PlanIcon, EventSearch, DateBadge } from "../components/PlannerArt";
import { WelcomeArt } from "../components/PlannerArt";
import { PlaceField } from "../components/PlaceField";
import { useEffect, useState } from "preact/hooks";
import { formatRange, LIMITS, buildDates, addDays, isValidDay, todayIn, runStarts, formatRun } from "@timefinder/shared";
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { api, ApiErr, copyText, href } from "../lib/api";
import { Toast } from "../components/Sheet";

export interface PlanSummary { slug: string; title: string; chosen_date: string | null; length_days: number; close_on: string | null; first: string; last: string; people: number; answered: number; links: { public: string; admin: string } }
export interface Created { slug: string; links: { public: string; admin: string } }

export function AdminHome() {
  const [state, setState] = useState<"loading" | "out" | "in">("loading");
  const [query, search] = useState("");
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [created, setCreated] = useState<Created | null>(null);
  const [hasKeys, setHasKeys] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); window.setTimeout(() => setToast(null), 2400); };

  const load = async () => {
    const s = await api<{ admin: boolean; passkeys: number }>("GET", "/admin/session");
    setHasKeys(s.passkeys > 0);
    if (s.admin) setPlans(await api<PlanSummary[]>("GET", "/plans"));
    setState(s.admin ? "in" : "out");
  };
  useEffect(() => { load().catch(() => setState("out")); }, []);

  if (state === "loading") return <PageLoading />;
  if (state === "out") return <main class="wrap authLayout"><WelcomeArt /><AdminLogin onIn={load} hasKeys={hasKeys} /></main>;

  return (
    <div class="wrap stack dashboard siteAdmin">
      <header class="spread">
        <div><span class="eventLabel">Site organiser</span><h1>Your plans</h1></div>
        <div class="row"><a class="btn small" href={href("/admin/analytics")}><PlanIcon name="chart"/> Analytics</a>
        <button class="btn small ghost" onClick={async () => { await api("DELETE", "/admin/session"); setState("out"); }}>Sign out</button>
        </div>
      </header>
      {created && (
        <section class="card hl stack created" tabIndex={-1} aria-live="polite">
          <h2>Plan made!</h2>
          <p class="small">Send this to the group chat:</p>
          <div class="linkbox"><code>{created.links.public}</code><button class="btn small primary" onClick={async () => say((await copyText(created.links.public)) ? "Copied" : "Couldn't copy")}>Copy</button></div>
          <p class="small">It's the same link for you: open it while signed in here and you'll get the organiser tools. <a href={created.links.public}>Open the plan</a></p>
          <div class="row"><Invitation key={created.slug} slug={created.slug}/>{"share" in navigator && <button class="btn" onClick={() => navigator.share({ title: "Who's keen?", url: created.links.public }).catch(() => {})}>Share…</button>}</div>
        </section>
      )}
      <CreatePlan onCreated={async (c) => { setCreated(c); search(""); await load(); }} />
      <section class="card">
        <h2><PlanIcon name="dates"/>All plans</h2>
        {plans.length>1 && <EventSearch value={query} change={search}/>}
        {query && !plans.some(p=>p.title.toLowerCase().includes(query.trim().toLowerCase())) && <p role="status">No matching events.</p>}
        {plans.length === 0 ? <p class="muted">None yet.</p> : (
          <ul class="list">
            {plans.filter(p=>p.title.toLowerCase().includes(query.trim().toLowerCase())).map((p) => (
              <li key={p.slug}>
                <DateBadge date={p.chosen_date || p.first}/><a class="title" href={href(`/p/${p.slug}`)}>{p.title}</a>
                <span class="qty">{p.first ? formatRange(p.first, p.last) : ""}</span>
                <span class="qty">{p.answered}/{p.people} answered</span>
                {p.chosen_date && <span class="badge ok">Picked {formatRun(p.chosen_date, addDays(p.chosen_date, p.length_days - 1))}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <Passkeys say={say} />
      <Toast text={toast} />
    </div>
  );
}

function AdminLogin({ onIn, hasKeys }: { onIn: () => void; hasKeys: boolean }) {
  const [token, setToken] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(!hasKeys);
  const passkey = async (account = false) => {
    setErr(null);
    try {
      const optionsJSON = await api("POST", account ? "/account/login/options" : "/admin/login/options");
      const response = await startAuthentication({ optionsJSON });
      await api("POST", account ? "/admin/login/account" : "/admin/login", { response });
      onIn();
    } catch (x) { setErr((x as Error).name === "NotAllowedError" ? "Passkey sign-in was cancelled" : (x as Error).message); }
  };
  return (
    <div class="card stack authPanel">
      <h1>Organiser sign-in</h1>
      {hasKeys && browserSupportsWebAuthn() && <button class="btn primary block" onClick={() => passkey()}>Sign in with a passkey</button>}
      {browserSupportsWebAuthn() && <button class="btn block" onClick={() => passkey(true)}>Sign in with my Time Finder account</button>}
      {showToken ? (
        <form class="stack" onSubmit={async (e) => {
          e.preventDefault();
          try { await api("POST", "/admin/session", { token }); onIn(); } catch (x) { setErr((x as ApiErr).message); }
        }}>
          <label class="field"><span>Admin token</span><input type="password" autoComplete="current-password" value={token} onInput={(e) => setToken((e.target as HTMLInputElement).value)} /></label>
          <button class={`btn ${hasKeys ? "" : "primary"}`}>Sign in with the token</button>
          {!hasKeys && <p class="small muted">After signing in, add a passkey so you can use Face ID next time.</p>}
        </form>
      ) : <button class="btn ghost small" onClick={() => setShowToken(true)}>Use the admin token instead</button>}
      {err && <p class="error" role="alert">{err}</p>}
    </div>
  );
}

function Passkeys({ say }: { say: (t: string) => void }) {
  const [keys, setKeys] = useState<{ id: string; label: string; created_at: string; last_used_at: string | null }[]>([]);
  const load = async () => setKeys(await api("GET", "/admin/passkeys"));
  useEffect(() => { load().catch(() => {}); }, []);
  const add = async () => {
    try {
      const optionsJSON = await api("POST", "/admin/passkeys/options");
      const response = await startRegistration({ optionsJSON });
      await api("POST", "/admin/passkeys", { response, label: /iPhone|iPad|Mac/.test(navigator.userAgent) ? "Apple device" : "Passkey" });
      say("Passkey added. Use Face ID next time");
      await load();
    } catch (x) { say((x as Error).name === "NotAllowedError" ? "Cancelled" : (x as Error).message); }
  };
  return (
    <section class="card">
      <div class="card-head"><h2>Passkeys</h2><span class="muted">sign in with Face ID or Touch ID</span></div>
      {keys.length ? (
        <ul class="list">{keys.map((k) => (
          <li key={k.id}>
            <span class="title">{k.label}</span>
            <span class="qty">added {k.created_at.slice(0, 10)}{k.last_used_at ? `, last used ${k.last_used_at.slice(0, 10)}` : ""}</span>
            <button class="btn small ghost" onClick={async () => { if (confirm("Remove this passkey?")) { await api("DELETE", `/admin/passkeys/${encodeURIComponent(k.id)}`); await load(); } }}>Remove</button>
          </li>))}
        </ul>
      ) : <p class="muted small">No passkeys yet. Add one, then you can remove ADMIN_BOOTSTRAP_TOKEN from the server.</p>}
      {browserSupportsWebAuthn() && <button class="btn" style="margin-top:8px" onClick={add}>+ Add a passkey</button>}
    </section>
  );
}

export function CreatePlan({ onCreated }: { onCreated: (c: Created) => void }) {
  const [pin, setPin] = useState<{ lat: number; lon: number } | null>(null);
  const defaults = { transport: true, bring_list: true, map: true, calendar: true, proposals: true };
  const [feat, setFeat] = useState<Record<string, boolean>>(defaults);
  const initial = { title: "", note: "", location_name: "", location_address: "", start: todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone), end: "", weekends: false, guests: "", most_wanted: "", show_results: true, close_on: "", min_people: "" };
  const [f, setF] = useState(initial);
  const [password, setPassword] = useState<string | null>(null);
  const [span, setSpan] = useState<{ length_days: number; start_on: number | null }>({ length_days: 1, start_on: null });
  const [preview, setPreview] = useState("sun");
  const [theme, setTheme] = useState<Theme | null>("Sunny");
  const [heading, setHeading] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [revision, reset] = useState(0);
  const [expanded, expand] = useState(false);
  const weekends = nextWeekends(initial.start);
  let starts: string[] = [];
  let rangeHint = "", invalid = false;
  if (f.start && f.end) {
    try {
      const range = buildDates(f.start,f.end,f.weekends ? [0,6] : null), n = range.length;
      rangeHint = n ? n + (n===1 ? " date" : " dates") + " to vote on" : "Include a Saturday or Sunday, or turn off weekends only.";
      invalid = !n;
      starts = runStarts(range, span.length_days, span.start_on);
      if (span.length_days > 1 && starts.length) {
        rangeHint = starts.length + (starts.length === 1 ? " possible trip" : " possible trips") + " · " + span.length_days + " days each";
      }
      if (n && !starts.length) {
        rangeHint = `There aren't ${span.length_days} days in a row ${span.start_on === null ? "in these dates" : "starting on that day"}. Try a wider range${f.weekends ? ", or turn off weekends only" : ""}.`;
        invalid = true;
      }
    } catch {
      rangeHint = f.end < f.start ? "Choose an end date on or after the start date." : "Choose a valid range with up to 120 dates.";
      invalid = true;
    }
  }
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: Event) => {
    const t = e.target as HTMLInputElement;
    setF({ ...f, [k]: t.type === "checkbox" ? t.checked : t.value });
  };
  const lines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
  return (
    <details class="card newEvent" open={expanded} onToggle={e => expand(e.currentTarget.open)}>
      <summary aria-label={expanded ? "Close new plan" : "+ New plan"} class="btn primary" style="display:inline-flex">+ New plan</summary>
      <form key={revision} class="stack" style="margin-top:12px" onSubmit={async (e) => {
        e.preventDefault();
        if (busy || invalid) return;
        setBusy(true); setErr(null);
        try {
          const body: Record<string, unknown> = { title: f.title, start: f.start, end: f.end || f.start, show_results: f.show_results, features: feat };
          if (f.note) body.note = f.note;
          if (f.location_name) body.location_name = f.location_name;
          if (f.location_address) body.location_address = f.location_address;
          if (pin) body.location_pin = pin;
          Object.assign(body, span);
          if (f.weekends) body.weekdays = [0, 6];
          if (f.guests) body.guests = lines(f.guests);
          if (feat.bring_list && f.most_wanted) body.most_wanted = lines(f.most_wanted);
          if (f.close_on) body.close_on = f.close_on;
          if (f.min_people) body.min_people = Number(f.min_people);
          if (password !== null) body.password = password;
          const picture = password !== null ? null : theme ? await makeCard(heading.trim() || f.title, theme) : photo;
          if (!picture && password === null && preview !== "own") body.preview = preview;
          const event = await api<Created>("POST", "/plans", body);
          // The event already exists if the separate thumbnail upload fails.
          if (picture) await uploadPicture(event.slug, picture).catch(() => alert("Your event is ready, but the thumbnail didn’t upload. Choose a picture in event settings."));
          onCreated(event);
          setHeading(""); setTheme("Sunny");
          setPin(null); setPassword(null); setPreview("sun"); setPhoto(null); setSpan({ length_days: 1, start_on: null }); setFeat(defaults); setF(initial); reset(revision+1); expand(false);
          requestAnimationFrame(() => {
            const notice = document.querySelector<HTMLElement>(".created");
            notice?.focus({preventScroll:true});
            notice?.scrollIntoView({block:"center"});
          });
        } catch (x) { setErr((x as ApiErr).message); } finally { setBusy(false); }
      }}>
        <h2>What’s the plan?</h2>
        <label class="field"><span>Title</span><input required maxLength={LIMITS.planTitle} value={f.title} onInput={set("title")} placeholder="Beach day" /></label>

        <div class="row" style="flex-wrap:nowrap">
          <label class="field" style="flex:1"><span>From</span><input type="date" required value={f.start} onInput={set("start")} /></label>
          <label class="field" style="flex:1"><span>To</span><input type="date" min={f.start} required value={f.end} onInput={set("end")} /></label>
        </div>
        <div class="rangeTools" role="group" aria-label="Quick date ranges">
          {[7,14,30].map(n=>{
            const end = isValidDay(f.start) ? addDays(f.start,n-1) : "";
            return <button key={n} type="button" disabled={!end} aria-pressed={!!end && end===f.end} onClick={()=>setF({...f,end})}>{n} days</button>;
          })}
          <button type="button" class="weekendShortcut"
            aria-pressed={f.weekends && f.start === weekends[0] && f.end === weekends[7]}
            onClick={() => setF({ ...f, start: weekends[0], end: weekends[7], weekends: true })}>
            Next 4 weekends
          </button>
          <label class="check"><input type="checkbox" checked={f.weekends} onChange={set("weekends")} /> Weekends only</label>
        </div>
        <LengthPicker length={span.length_days} startOn={span.start_on} onChange={setSpan} />
        {rangeHint && <div role="status" class={invalid ? "rangeError" : "rangeCount"}>{rangeHint}</div>}
        {!invalid && starts.length > 0 && (f.weekends || span.length_days > 1) && (
          <div class="dateOptions" role="group" aria-label="Possible dates">
            {starts.slice(0, 8).map(d => <span key={d}>{formatRun(d, addDays(d, span.length_days - 1))}</span>)}
            {starts.length > 8 && <details><summary>Show {starts.length - 8} more</summary>
              <div class="dateOptions">{starts.slice(8).map(d => <span key={d}>{formatRun(d, addDays(d, span.length_days - 1))}</span>)}</div>
            </details>}
          </div>
        )}
        <PlaceField optional name={f.location_name} address={f.location_address} pin={pin} onChange={({ pin: at, ...words }) => { setF((x) => ({ ...x, ...words })); if (at !== undefined) setPin(at); }} />
        <FeaturePicker value={feat} onChange={(k, v) => setFeat({ ...feat, [k]: v })} />
        {password === null && <InviteDesign title={f.title} theme={theme} setTheme={t => { setTheme(t); setPhoto(null); }}
          heading={heading} setHeading={setHeading} />}
        <details class="moreOptions"><summary><PlanIcon name="note"/>{feat.bring_list ? "Event note, guests and supplies" : "Event note and guests"}</summary>
        <label class="field"><span>Note (optional)</span><textarea maxLength={LIMITS.planNote} value={f.note} onInput={set("note")} placeholder="Bondi or Cronulla, BYO food" /></label>
        <div class={feat.bring_list ? "guestFields" : ""}>
        <label class="field"><span>Guest list (optional, one per line)</span><textarea value={f.guests} onInput={set("guests")} placeholder={"Alex\nSam\nPriya"} /></label>
        {feat.bring_list && <label class="field"><span>Most wanted (optional, one per line)</span><textarea value={f.most_wanted} onInput={set("most_wanted")} placeholder={"BBQ\nBeach shade"} /></label>}
        </div>
        </details>
        <details class="moreOptions"><summary><PlanIcon name="sparkle"/>Link preview picture</summary>
        <PreviewPicker value={theme ? "" : preview} own={photo} locked={password !== null} onPick={(id) => { setTheme(null); setPreview(id); setPhoto(null); }} onPhoto={(jpeg) => { setTheme(null); setPhoto(jpeg); setPreview("own"); }} />
        </details>
        <details class="moreOptions"><summary><PlanIcon name="settings"/>Voting and privacy</summary>
        <div class="row" style="flex-wrap:nowrap">
          <label class="field" style="flex:1"><span>Close date (optional)</span><input type="date" value={f.close_on} onInput={set("close_on")} /></label>
          <label class="field" style="flex:1"><span>Minimum people</span><input type="number" min={0} max={50} inputMode="numeric" value={f.min_people} onInput={set("min_people")} /></label>
        </div>
        <label class="check"><input type="checkbox" checked={f.show_results} onChange={set("show_results")} /> Show everyone's answers to friends</label>
        <NewPlanPassword value={password} onChange={setPassword} />
        </details>
        {err && <p class="error" role="alert">{err}</p>}
        <button class="btn primary" disabled={busy || invalid}>{busy ? "Creating…" : "Make the plan"}</button>
      </form>
    </details>
  );
}

/** A13: the parts of the plan page the organiser wants. */
export const FEATURE_LABELS: [string, string][] = [
  ["transport", "Transport (carpool, public transport)"],
  ["bring_list", "Group Bring List"],
  ["map", "Map and \"How far is it?\""],
  ["calendar", "Add to calendar"],
  ["proposals", "Let guests propose dates and times"],
];
export function FeaturePicker({ value, onChange }: { value: Record<string, boolean>; onChange: (k: string, v: boolean) => void }) {
  return (
    <fieldset class="eventChoices">
      <legend>What does your event need?</legend>
      <small class="muted">Date voting is always included. Change these in event settings.</small>
      <div>
      {FEATURE_LABELS.map(([k, label]) => (
        <label class="check" key={k}><PlanIcon name={k === "transport" ? "ride" : k === "bring_list" ? "list" : k === "map" ? "pin" : "dates"} />{label}<input type="checkbox" checked={value[k] !== false} onChange={(e) => onChange(k, (e.target as HTMLInputElement).checked)} /></label>
      ))}
      </div>
    </fieldset>
  );
}
