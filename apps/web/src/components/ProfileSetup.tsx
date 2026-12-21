import { useState } from "preact/hooks";
import { LIMITS, initialsFor } from "@timefinder/shared";
import { api } from "../lib/api";
import { passkeyError } from "../lib/account";
import { StickerPicker } from "./StickerPicker";

/** A41: ask for a display name, save it, then offer an avatar. Used by sign-up and by accounts made before we asked. Settings uses the name part only. */
export function ProfileSetup({ nameOnly, button, name: current = "", onName, onDone, intro, children }: {
  nameOnly?: boolean; button: string; name?: string; onName: (name: string) => Promise<unknown>; onDone: () => unknown; children?: preact.ComponentChildren;
  /** Heading for the name step only. */
  intro?: preact.ComponentChildren;
}) {
  const [name, setName] = useState(current);
  const [step, setStep] = useState<"name" | "avatar">("name");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr(passkeyError(e)); } finally { setBusy(false); }
  };
  if (step === "avatar") return (
    <div class="stack">
      <h2 tabIndex={-1} ref={(el) => el?.focus()}>Customise your avatar?</h2>
      <p class="small muted" style="margin:0">Your friends see it on the calendar. It's optional, and you can change it for each event.</p>
      <StickerPicker person={{ id: "me", name: name.trim(), sticker: { kind: "initials", value: initialsFor(name.trim()), colour: "lilac", shape: "circle" } }} saving={busy}
        onSave={(s) => run(async () => { await api("PATCH", "/account", { preferred_sticker: s }); await onDone(); })} />
      {err && <p class="error" role="alert">{err}</p>}
      <button type="button" class="btn ghost" disabled={busy} onClick={() => run(async () => { await onDone(); })}>Skip</button>
    </div>
  );
  return (
    <form class="stack" onSubmit={(e) => { e.preventDefault(); run(async () => { await onName(name.trim()); if (nameOnly) await onDone(); else setStep("avatar"); }); }}>
      {intro}
      <label class="field"><span>Display name</span>
        <input required maxLength={LIMITS.name} autoComplete="nickname" value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="What your friends call you" /></label>
      {children}
      {err && <p class="error" role="alert">{err}</p>}
      <button class="btn primary" disabled={busy || !name.trim()}>{button}</button>
    </form>
  );
}
