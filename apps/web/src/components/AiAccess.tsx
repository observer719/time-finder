import { PlanIcon } from "./PlannerArt";
import { useEffect, useState } from "preact/hooks";
import { api, copyText, type ApiErr } from "../lib/api";
import { Sheet } from "./Sheet";

interface Status { enabled: boolean; access?: "read" | "edit"; last_used_at?: string | null; expires_at?: string | null }
interface Fresh extends Status { link: string; instructions: string }

const when = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

/** Organiser only (A26): lets an AI assistant use this one plan through a link. Off until it's turned on. */
export function AiAccess({ slug, say }: { slug: string; say: (t: string) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [fresh, setFresh] = useState<Fresh | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<Status>("GET", `/plans/${slug}/mcp`).then((r) => { setStatus(r); setCanEdit(r.access === "edit"); }).catch(() => {}); }, [slug]);

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { say((e as ApiErr).message); } setBusy(false); };
  const make = () => {
    if (status?.enabled && !confirm("Make a new link? The old one will stop working.")) return;
    void run(async () => { const r = await api<Fresh>("POST", `/plans/${slug}/mcp`, { access: canEdit ? "edit" : "read" }); setStatus(r); setFresh(r); });
  };
  const off = () => run(async () => { setStatus(await api<Status>("DELETE", `/plans/${slug}/mcp`)); say("AI access is off"); });
  const copy = async (text: string) => say((await copyText(text)) ? "Copied" : "Couldn't copy");

  if (!status) return null;
  return (
    <section class="card stack" aria-labelledby="ai-h">
      <div class="spread"><h2 id="ai-h"><PlanIcon name="sparkle"/>AI access</h2><span class="badge">{status.enabled ? (status.access === "edit" ? "On · can make changes" : "On · read only") : "Off"}</span></div>
      <p class="small muted" style="margin:0">Connect your own assistant to this event. Anyone with the link can see names, answers, notes and postcodes, so only share it with an assistant you trust.</p>
      {status.enabled && <p class="small" style="margin:0">{status.last_used_at ? `Last used ${when(status.last_used_at)}` : "Not used yet"}{status.expires_at ? ` · stops working ${when(status.expires_at)}` : ""}</p>}
      <label class="check"><input type="checkbox" checked={canEdit} onChange={(e) => setCanEdit((e.target as HTMLInputElement).checked)} /> Let it make changes too</label>
      <p class="small muted" style="margin:0">With changes on, it can pick a day, edit the plan, record people's days and add to the Group Bring List. It can't delete anything.{status.enabled && canEdit !== (status.access === "edit") ? " Make a new link to apply this." : ""}</p>
      <div class="row">
        <button class={`btn ${status.enabled ? "" : "primary"}`} disabled={busy} onClick={make}>{status.enabled ? "Make a new link" : "Turn on and make a link"}</button>
        {status.enabled && <button class="btn danger" disabled={busy} onClick={off}>Turn off</button>}
      </div>
      {fresh && (
        <Sheet title="Give this to your assistant" onClose={() => setFresh(null)}>
          <p class="small">Copy it now. For safety, it isn't shown again. You can always make a new one.</p>
          <button class="btn primary block" onClick={() => copy(fresh.instructions)}>Copy instructions</button>
          <pre class="ai-text" tabIndex={0} role="region" aria-label="Instructions for the assistant">{fresh.instructions}</pre>
          <p class="small" style="margin:0 0 6px">Or share a link to the same instructions:</p>
          <div class="linkbox"><code>{fresh.link}</code><button class="btn small" onClick={() => copy(fresh.link)}>Copy link</button></div>
        </Sheet>
      )}
    </section>
  );
}
