import { Invitation } from "../components/Invitation";
import { initialsFor, addDays, formatRun } from "@timefinder/shared";
import { PageLoading } from "../components/Brand";
import { useEffect, useState } from "preact/hooks";
import { formatRange } from "@timefinder/shared";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { api, copyText, href } from "../lib/api";
import { ProfileSetup } from "../components/ProfileSetup";
import { createAccount, passkeyError, signInToAccount } from "../lib/account";
import { Toast, Sheet } from "../components/Sheet";
import { WelcomeArt, PlanIcon, DateBadge, EventSearch } from "../components/PlannerArt";
import { StickerPicker } from "../components/StickerPicker";
import { Sticker } from "../components/Sticker";
import type { StickerT } from "../lib/types";
import { AccountExpiry, ExpiryNote } from "../components/AccountExpiry";
import { MyAgent } from "../components/MyAgent";
import { CreatePlan, type Created, type PlanSummary } from "./Admin";

interface Home {
  account: { id: string; display_name: string; needs_name?: boolean; preferred_sticker?: StickerT | null; email: string | null; created_at: string; last_login_at?: string; kept?: boolean; delete_at?: string | null } | null;
  joined: { slug: string; title: string; chosen_date: string | null; length_days: number; name: string; declined: boolean; first: string; last: string }[];
  plans: PlanSummary[];
}

const sections = ["History", "Settings", "Manage account"] as const;
type Section = typeof sections[number];

const sectionIds = { History: "history", Settings: "settings", "Manage account": "manage" };
function accountSection() {
  const id = new URLSearchParams(location.search).get("section");
  return sections.find(s => sectionIds[s] === id) ?? "History";
}
function sectionUrl(s: Section) {
  const query = new URLSearchParams(location.search);
  if (s === "History") query.delete("section");
  else query.set("section", sectionIds[s]);
  return location.pathname + (query.size ? "?" + query : "");
}

export function AccountPage({ login = false }: { login?: boolean }) {
  const [home, setHome] = useState<Home | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [section, select] = useState<Section>(accountSection);
  const [query, search] = useState("");
  const [remove, ask] = useState<"account" | PlanSummary | null>(null);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const load = async () => setHome(await api<Home>("GET", "/account"));
  // A41: accounts from before sign-up asked for a name are asked once. It stays open until the avatar step is done.
  const [asked, setAsked] = useState(false);
  const [profile, setProfile] = useState(0);
  const asking = !!home?.account?.needs_name && !asked;
  const saveName = (display_name: string) => api("PATCH", "/account", { display_name });
  const saved = async () => { await load(); setAsked(true); setProfile((n) => n + 1); setToast("Saved. You’re all set"); };
  useEffect(() => {
    document.title = login ? "Sign in — Time Finder" : "My account — Time Finder";
    const back = () => { select(accountSection()); search(""); fail(""); };
    window.addEventListener("popstate", back);
    load().catch(e => fail(e.message));
    return () => window.removeEventListener("popstate", back);
  }, [login]);
  useEffect(() => {
    if (login && home?.account) location.replace(href("/account"));
  }, [login,home?.account]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const leave = async (deleting: boolean) => {
    await api(deleting ? "DELETE" : "POST", deleting ? "/account" : "/account/logout");
    setHome({ account: null, plans: [], joined: [] });
    setCreated(null);
    search("");
    ask(null);
    history.replaceState(null,"",sectionUrl("History"));
    select("History");
    setToast(deleting ? "Your account and events have been deleted." : "Signed out.");
  };
  async function confirmAction() {
    if (busy) return;
    wait(true); fail("");
    try {
      if (!remove || remove === "account") await leave(remove === "account");
      else {
        await api("DELETE", "/plans/" + remove.slug);
        setHome(h => h && ({...h, plans: h.plans.filter(p => p.slug !== remove.slug), joined: h.joined.filter(p => p.slug !== remove.slug)}));
        if (created?.slug === remove.slug) setCreated(null);
        setToast("Event deleted.");
        ask(null);
      }
    } catch(e) { fail((e as Error).message); }
    finally { wait(false); }
  }
  if (!home && !error) return <PageLoading />;
  if (!home) return <main class="wrap"><div class="card stack"><p role="alert">{error}</p><button class="btn" onClick={() => location.reload()}>Try again</button></div></main>;
  if (login && home.account) return <PageLoading />;
  if (!home.account) return <main class="wrap authLayout"><WelcomeArt /><SignedOut login={login} onIn={async () => { await load(); setToast("Signed in."); }} /><Toast text={toast} /></main>;
  const a = home.account;
  const matches = (p: { title:string }) => p.title.toLowerCase().includes(query.trim().toLowerCase());
  const plans = home.plans.filter(matches);
  const joined = home.joined.filter(matches);
  const showSearch = !!query || home.plans.length + (section === "History" ? home.joined.length : 0) > 1;
  const owned = <section class="card">
    <h2><PlanIcon name="dates" />Events you created</h2>
    {section === "Manage account" && <p class="muted">Deleting an event removes it for everyone and stops its invitation link working.</p>}
    {plans.length ? <ul class="list">{plans.map(p => <li key={p.slug}>
      <DateBadge date={p.chosen_date || p.first} />
      <a class="eventLink" href={href("/p/"+p.slug)}>{p.title}<small>{p.chosen_date ? "Confirmed · " + formatRun(p.chosen_date, addDays(p.chosen_date, p.length_days - 1), true) : p.first ? formatRange(p.first, p.last) : ""}</small></a>
      {section === "Manage account" ?
        <button class="btn small danger" aria-label={"Delete event "+p.title} onClick={() => {fail(""); ask(p);}}>Delete</button> :
        <span class="responseCount">{p.people ? <>{p.answered}/{p.people} answered<progress aria-label="Guests who answered" value={p.answered} max={p.people} /></> : "Awaiting guests"}</span>}
    </li>)}</ul> : <p class="muted">{query ? "No matching events you created." : "You haven’t created any events yet."}</p>}
  </section>;
  return (
    <main class="wrap stack dashboard accountHub">
      <div class="accountIntro">
      <header class="spread">
        <h1>{section !== "History" ? section : asking ? "Set up your profile" : "Event history"}</h1>
        <button class="btn small" disabled={busy} onClick={() => confirmAction()}>Sign out</button>
      </header>
      <nav class="accountNav" aria-label="Account">
        {sections.map(s => <a key={s} href={sectionUrl(s)} aria-current={s === section ? "page" : undefined} onClick={e => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
          e.preventDefault();
          if (s !== section) history.pushState(null, "", sectionUrl(s));
          fail(""); search(""); select(s);
        }}><PlanIcon name={s === "History" ? "history" : s === "Settings" ? "settings" : "user"}/>{s}</a>)}
      </nav>
      </div>
      {/* Outside the banner: everything in the banner is drawn white on purple. */}
      {asking && section !== "Settings" && <section class="card hl stack" aria-label="What should we call you?">
        <ProfileSetup button="Save name" onName={saveName} onDone={saved} intro={<>
          <h2>What should we call you?</h2>
          <p class="small muted" style="margin:0">Your friends see this name when you join an event.</p>
        </>} />
      </section>}
      <AccountExpiry account={a} />
      {!remove && error && <p role="alert" class="error">{error}</p>}
      {section === "History" && <>
        {created && <section class="card hl stack created" tabIndex={-1} aria-live="polite">
          <h2>Event created</h2>
          <p>Share this link with your guests. Open it while signed in to manage your event.</p>
          <div class="linkbox"><code>{created.links.public}</code><button class="btn small primary" onClick={async () => setToast((await copyText(created.links.public)) ? "Copied" : "Couldn't copy")}>Copy</button></div>
          <div class="row"><Invitation key={created.slug} slug={created.slug}/><a class="btn small" href={created.links.public}>Open event</a></div>
        </section>}
        <CreatePlan onCreated={async c => { setCreated(c); search(""); await load(); }} />
        {showSearch && <EventSearch value={query} change={search} />}
        {owned}
        <section class="card">
          <h2><PlanIcon name="user" />Events you joined</h2>
          {joined.length ? <ul class="list">{joined.map(p => <li key={p.slug+p.name}>
            <DateBadge date={p.chosen_date || p.first} /><a class="eventLink" href={href("/p/"+p.slug)}>{p.title}<small>{p.chosen_date ? "Confirmed · " + formatRun(p.chosen_date, addDays(p.chosen_date, p.length_days - 1), true) : p.first ? formatRange(p.first,p.last) : ""}</small></a>
            <span class="small muted">as {p.name}{p.declined ? " · can’t make it" : ""}</span>
          </li>)}</ul> : <p class="muted">{query ? "No matching events you joined." : "Join an event while signed in to save it here."}</p>}
        </section>
      </>}
      {section === "Settings" && <><section class="card stack" aria-labelledby="profile-h"><h2 id="profile-h">Your name</h2>
        <p class="small muted" style="margin:0">Used when you join an event. Events you’ve already joined stay as they are.</p>
        <ProfileSetup key={profile} nameOnly button="Save name" name={a.needs_name ? "" : a.display_name} onName={saveName} onDone={saved} /></section><Settings a={a} say={setToast} reload={load} /><MyAgent say={setToast} /></>}
      {section === "Manage account" && <>
        {showSearch && <EventSearch value={query} change={search} />}
        {owned}
        <section class="card stack accountRemoval">
          <h2>Delete account</h2>
          <p>Permanently delete your account, its passkey registrations and every event you created. Your replies to other people’s events stay on those events, unlinked from your account.</p>
          <button class="btn danger" onClick={()=>{ fail(""); ask("account"); }}>Delete account</button>
        </section>
      </>}
      {remove && <Sheet title={remove === "account" ? "Delete your account?" : "Delete this event?"} onClose={() => {if (!busy) {ask(null);fail("");}}}>
        <div class="stack">
          <p>{remove === "account" ? "This deletes your account and every event you created. Replies to other people’s events remain." : <>Everyone will lose access to <strong>{remove.title}</strong> and its replies. Your other events will stay.</>}</p>
          <p><strong>This cannot be undone.</strong></p>
          {error && <p role="alert" class="error">{error}</p>}
          <div class="row"><button class="btn" disabled={busy} onClick={() => {ask(null);fail("");}}>Cancel</button>
            <button class="btn danger" disabled={busy} onClick={confirmAction}>{busy ? "Deleting…" : remove === "account" ? "Delete account and events" : "Delete event"}</button></div>
        </div>
      </Sheet>}
      <Toast text={toast} />
    </main>
  );
}

function SignedOut({ onIn, login }: { login: boolean; onIn: () => Promise<void> }) {
  const [made, setMade] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr(null);
    try { await fn(); await onIn(); } catch (e) { setErr(passkeyError(e)); } finally { setBusy(false); }
  };
  return (
    <div class="stack authPanel">
      <h1>{login ? "Welcome back" : "Your Time Finder"}</h1>
      <p class="sub">{login ? "Sign in to see your events and manage your plans." : "Create an event or revisit your history."}</p>
      {login && <section class="card stack loginCard">
        <h2>Sign in with a passkey</h2>
        <p>Use your fingerprint, face or device PIN to unlock your saved passkey.</p>
        <strong class="passkeyLine">No email or password needed.</strong>
        {err && <p class="error" role="alert">{err}</p>}
        {browserSupportsWebAuthn()
          ? <button class="btn primary" disabled={busy} onClick={() => run(signInToAccount)}>{busy ? "Waiting for your device…" : "Sign in with a passkey"}</button>
          : <p role="alert">Open this page in a browser that supports passkeys, such as Safari or Chrome.</p>}
        <p class="small muted">New to Time Finder? <a href={href("/account")}>Create a free account</a></p>
      </section>}
      <aside class="guestGuide" aria-labelledby="guest-title">
        <PlanIcon name="guests" />
        <div>
          <h2 id="guest-title">Joining as a guest?</h2>
          <p>No sign-in needed. Your host will send you a link. Open it to share your availability.</p>
        </div>
      </aside>
      {!login && (browserSupportsWebAuthn() ? <section class="card stack">
        {!made && <>
        <h2>All you need is a passkey.</h2>
        <p><strong class="passkeyLine">No email or password needed.</strong></p>
        <p class="small muted">Your device will ask you to save a passkey. Events you’ve joined on this browser will be saved to your account.</p>
        </>}
        <ProfileSetup button="Create free account" onName={async (n) => { await createAccount(n); setMade(true); }} onDone={onIn} />
        {err && <p class="error" role="alert">{err}</p>}
        {!made && <button class="btn" disabled={busy} onClick={() => run(signInToAccount)}>Sign in with a passkey</button>}
      </section> : <p>This browser can’t use passkeys. Try Safari or Chrome to sign in.</p>)}
      <ExpiryNote />
      <p class="small muted">Personal use is free. Commercial use requires a license.</p>
    </div>
  );
}

function Settings({ a, say, reload }: { a: NonNullable<Home["account"]>; say: (t: string) => void; reload: () => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const name = a.needs_name ? "Alex Brown" : a.display_name, initials = initialsFor(name);
  const sticker = a.preferred_sticker ?? { kind: "initials", value: initials, colour: "lilac", shape: "circle" };
  const sample = { id: a.id, name, sticker: sticker.kind === "initials" ? { ...sticker, value: initials } : sticker };
  const [email, setEmail] = useState(a.email ?? "");
  const [busy,wait] = useState(false);
  const [error,fail] = useState("");
  const run = async (passkey: boolean) => {
    wait(true); fail("");
    try {
      if(passkey) await createAccount(a.display_name);
      else { await api("PATCH", "/account", { email: email.trim() || null }); await reload(); }
      say(passkey ? "Passkey added" : "Settings saved");
    } catch (e) { fail(passkeyError(e)); }
    finally { wait(false); }
  };
  const saveSticker = async (preferred: StickerT | null) => {
    wait(true); fail("");
    try {
      await api("PATCH", "/account", { preferred_sticker: preferred });
      await reload(); setEditing(false);
      say(preferred ? "Default sticker saved" : "Default sticker removed");
    } catch (e) { fail((e as Error).message); }
    finally { wait(false); }
  };
  return (
    <>
    <section class="card stack">
      <h2><PlanIcon name="settings" />Sign-in settings</h2>
      <p>Your device recognises this account as <strong>{a.display_name}</strong>. Sign in with your passkey.</p>
      <button class="btn soft" disabled={busy} onClick={() => run(true)}>Add another passkey</button>
      <details class="optionalEmail"><summary>{a.email ? "Manage linked email" : "Add an optional email"}</summary>
        <form class="stack" onSubmit={e=>{e.preventDefault();run(false);}}>
          <label class="field"><span>Email (optional)</span><input type="email" maxLength={200} value={email} onInput={e => setEmail(e.currentTarget.value)} /></label>
          <p class="small muted">Leave blank to unlink. Email does not replace your passkey.</p>
          <button class="btn small" disabled={busy}>Save</button>
        </form>
      </details>
      {error && !editing && <p class="error" role="alert">{error}</p>}
    </section>
    <section class="card stack">
      <div class="row"><Sticker p={sample} size="lg" tilt={false} /><h2>Your sticker</h2></div>
      <p>Choose a colour, shape and symbol for new events you join while signed in. You can still change it for each event.</p>
      <p class="small muted">Initials come from the name you use at the event.</p>
      <div class="row">
        <button class="btn soft" disabled={busy} onClick={() => {fail(""); setEditing(true);}}>Customise sticker</button>
        {a.preferred_sticker && <button class="btn ghost" disabled={busy} onClick={() => saveSticker(null)}>Use automatic stickers</button>}
      </div>
      {editing && <Sheet title="Your default sticker" onClose={() => { if (!busy) {setEditing(false);fail("");} }}>
        <StickerPicker person={sample} onSave={saveSticker} saving={busy} />
        {error && <p class="error" role="alert">{error}</p>}
      </Sheet>}
    </section>
    </>
  );
}
