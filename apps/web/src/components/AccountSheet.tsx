import { ExpiryNote } from "./AccountExpiry";
import { useState } from "preact/hooks";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { createAccount, passkeyError, signInToAccount } from "../lib/account";
import { ProfileSetup } from "./ProfileSetup";
import { Sheet } from "./Sheet";

/** Use the same passkey-only registration as the account page. */
export function AccountSheet({ name, onClose, onDone }: { name: string; onClose: () => void; onDone: (msg: string) => void }) {
  const [made, setMade] = useState(false);
  const done = () => onDone("Saved! Your plans now follow you to any device");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<{ saved_spots: number }>, msg: string) => {
    setBusy(true); setErr(null);
    try { await fn(); onDone(msg); } catch (e) { setErr(passkeyError(e)); } finally { setBusy(false); }
  };
  if (!browserSupportsWebAuthn()) return <Sheet title="Save to a free account" onClose={onClose}><p>This browser can't use passkeys. Try Safari or Chrome on your phone.</p></Sheet>;
  return (
    <Sheet title="Save to a free account" onClose={made ? done : onClose}>
      <div class="stack">
        <p class="small"><strong class="passkeyLine">All you need is a passkey.</strong> Your device will ask you to save one. Events you joined on this browser will appear in your history.</p>
        <ExpiryNote />
        <ProfileSetup button="Create free account with a passkey" name={name} onName={async (n) => { await createAccount(n); setMade(true); }} onDone={done} />
        {err && <p class="error" role="alert">{err}</p>}
        {!made && <button type="button" class="btn block ghost" disabled={busy} onClick={() => run(signInToAccount, "Signed in. Your spot is saved")}>I already have an account</button>}
        <p class="small muted"><a href={location.pathname + "?view=account"}>Your account page</a></p>
      </div>
    </Sheet>
  );
}
