import { useState } from "preact/hooks";
import { api, ApiErr } from "../lib/api";
import type { Person } from "../lib/types";
import { PlanIcon } from "./PlannerArt";
import { Sheet } from "./Sheet";

/** A37: a plan's optional password, and removing people. It's a shared word, not a personal login, so it shows as you type. */
const field = { type: "text", autoComplete: "off", autoCapitalize: "none", spellcheck: false, maxLength: 100 } as const;

/** What a guest sees in place of a locked plan. Returns null for any other error. */
export function LockedPlan({ slug, error, onOpen }: { slug: string; error: ApiErr; onOpen: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (error.code === "removed")
    return <div class="wrap"><h1>You're not on this plan any more</h1><p>The organiser removed you. If that's a mistake, ask them to let you back in.</p></div>;
  if (error.code !== "password_needed") return null;
  return (
    <div class="wrap">
      <form class="card stack planLock" onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true); setErr(null);
        try { await api("POST", `/plans/${slug}/unlock`, { password: pw }); onOpen(); }
        catch (x) { setErr((x as ApiErr).message); }
        finally { setBusy(false); }
      }}>
        <h1>This plan has a password</h1>
        <p>Ask whoever sent you the link.</p>
        <label class="field"><span>Password</span><input {...field} value={pw} aria-describedby={err ? "lock-err" : undefined} aria-invalid={!!err} onInput={(e) => { setPw(e.currentTarget.value); setErr(null); }} /></label>
        {err && <p id="lock-err" class="error" role="alert">{err}</p>}
        <button class="btn primary" disabled={busy || !pw.trim()}>{busy ? "Checking…" : "Open the plan"}</button>
      </form>
    </div>
  );
}

/** In the new plan form. Empty string means on but not filled in yet; null means off. */
export function NewPlanPassword({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  return (
    <>
      <label class="check"><input type="checkbox" checked={value !== null} onChange={(e) => onChange(e.currentTarget.checked ? "" : null)} /> Ask guests for a password</label>
      {value !== null && <label class="field"><span>Guest password (at least 4 characters)</span><input {...field} required minLength={4} value={value} onInput={(e) => onChange(e.currentTarget.value)} /></label>}
    </>
  );
}

type Act = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;

export function PasswordSettings({ slug, on, removed, act }: { slug: string; on: boolean; removed: number; act: Act }) {
  const [editing, setEditing] = useState(false);
  const [pw, setPw] = useState("");
  const [everyone, setEveryone] = useState(false);
  const save = (password: string | null, ok: string) => act(async () => {
    await api("PUT", `/plans/${slug}/password`, { password, ask_everyone: password !== null && everyone });
    setEditing(false); setPw(""); setEveryone(false);
  }, ok);
  return (
    <div class="stack" role="group" aria-label="Guest password">
      <label class="check"><input type="checkbox" checked={on || editing} onChange={(e) => {
        const want = e.currentTarget.checked;
        if (want) return setEditing(true);
        if (!on) return setEditing(false);
        if (confirm("Turn off the password? Anyone with the link will be able to open this plan.")) save(null, "Password off");
        else e.currentTarget.checked = true;
      }} /> Ask guests for a password</label>
      {on && !editing && <div class="row"><button class="btn small" onClick={() => setEditing(true)}>Change password</button></div>}
      {editing && (
        <form class="stack" onSubmit={(e) => { e.preventDefault(); save(pw, on ? "Password changed" : "Password on"); }}>
          <label class="field"><span>{on ? "New password" : "Password"} (at least 4 characters)</span><input {...field} required minLength={4} value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></label>
          <label class="check"><input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.currentTarget.checked)} /> Also ask people who've already joined</label>
          <div class="row"><button class="btn primary small">Save password</button><button type="button" class="btn ghost small" onClick={() => { setEditing(false); setPw(""); }}>Cancel</button></div>
          {on && <p class="small muted">Calendars synced to this plan stop updating until people add it again.</p>}
        </form>
      )}
      {removed > 0 && <p class="small">{removed === 1 ? "1 person is" : `${removed} people are`} blocked from coming back. <button class="btn small" onClick={() => act(() => api("DELETE", `/plans/${slug}/removed`), "They can join again")}>Let them back in</button></p>}
    </div>
  );
}

export function RemovePerson({ person, slug, hasPassword, act, onClose }: { person: Person; slug: string; hasPassword: boolean; act: Act; onClose: () => void }) {
  const [block, setBlock] = useState(true);
  return (
    <Sheet title={`Remove ${person.name}?`} onClose={onClose}>
      <div class="stack">
        <p>This deletes their answers, notes and anything they added. Things they were bringing go back on the list, and their carpool seats open up. You can't undo this.</p>
        <label class="check"><input type="checkbox" checked={block} onChange={(e) => setBlock(e.currentTarget.checked)} /> Stop them coming back</label>
        {block && <p class="small muted">This blocks the phone or computer and account they used. They could still get in from another one, so {hasPassword ? "change the password too" : "set a password too"} if you need to keep them out.</p>}
        <button class="btn danger block" onClick={() => { onClose(); act(async () => {
          const r = await api<{ blocked: boolean }>("DELETE", `/plans/${slug}/participants/${person.id}${block ? "?block=1" : ""}`);
          if (block && !r.blocked) alert(`${person.name} is removed, but they share a device or account with someone still on the plan, so it isn't blocked.`);
        }, "Removed"); }}><PlanIcon name="user" /> Remove {person.name}</button>
      </div>
    </Sheet>
  );
}
