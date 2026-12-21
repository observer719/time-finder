import { useEffect, useState } from "preact/hooks";
import { api, copyText, href, type ApiErr } from "../lib/api";
import { PlanIcon } from "./PlannerArt";
import { Sheet } from "./Sheet";

/** A38: a person's own AI agent. One link per account, read only on every event until they allow changes there. */
interface Event { slug: string; title: string; organiser: boolean; can_write: boolean }
interface Status { enabled: boolean; events: Event[]; last_used_at?: string | null; expires_at?: string | null }
interface Fresh extends Status { link: string; instructions: string }

const when = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
export const setAgentWrite = (slug: string, can_write: boolean) => api("PUT", `/plans/${slug}/agent`, { can_write });

/** On the Account page. */
export function MyAgent({ say }: { say: (t: string) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [fresh, setFresh] = useState<Fresh | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => setStatus(await api<Status>("GET", "/account/agent"));
  useEffect(() => { load().catch(() => {}); }, []);

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { say((e as ApiErr).message); } setBusy(false); };
  const make = () => {
    if (status?.enabled && !confirm("Make a new link? The old one will stop working.")) return;
    void run(async () => { const r = await api<Fresh>("POST", "/account/agent"); setStatus(r); setFresh(r); });
  };
  const off = () => {
    if (confirm("Turn off your AI agent? Its link stops working, and every event goes back to read only.")) void run(async () => { setStatus(await api<Status>("DELETE", "/account/agent")); say("AI agent is off"); });
  };
  const copy = async (text: string) => say((await copyText(text)) ? "Copied" : "Couldn't copy");

  if (!status) return null;
  return (
    <section class="card stack" aria-labelledby="agent-h">
      <div class="spread"><h2 id="agent-h"><PlanIcon name="sparkle" />Connect your AI agent</h2><span class="badge">{status.enabled ? "On" : "Off"}</span></div>
      <p style="margin:0">Let your own assistant, such as Claude, see your events and join new ones for you. It can't change an event until you allow it there, and it can never delete anything or remove people.</p>
      {status.enabled && <p class="small" style="margin:0">{status.last_used_at ? `Last used ${when(status.last_used_at)}` : "Not used yet"}{status.expires_at ? ` · stops working ${when(status.expires_at)} if it isn't used before then` : ""}</p>}
      <div class="row">
        <button class={`btn ${status.enabled ? "" : "primary"}`} disabled={busy} onClick={make}>{status.enabled ? "Make a new link" : "Turn on and make a link"}</button>
        {status.enabled && <button class="btn danger" disabled={busy} onClick={off}>Turn off</button>}
      </div>
      {status.enabled && status.events.length > 0 && (
        <fieldset class="stack" style="border:0;padding:0;margin:8px 0 0">
          <legend><strong>Let my AI agent make changes</strong></legend>
          {status.events.map((e) => (
            <label class="check" key={e.slug}>
              <input type="checkbox" disabled={busy} checked={e.can_write} onChange={(x) => { const on = x.currentTarget.checked; setStatus({ ...status, events: status.events.map((v) => (v.slug === e.slug ? { ...v, can_write: on } : v)) }); void run(async () => { await setAgentWrite(e.slug, on); say("Saved"); }).then(load); }} />
              <span>{e.title}{e.organiser ? <span class="muted"> · you organise this</span> : null}</span>
            </label>
          ))}
        </fieldset>
      )}
      {fresh && (
        <Sheet title="Give this to your agent" onClose={() => setFresh(null)}>
          <p class="small">Copy it now. For safety, it isn't shown again. Anyone with it can act as you, so only give it to an assistant you trust.</p>
          <button class="btn primary block" onClick={() => copy(fresh.instructions)}>Copy instructions</button>
          <pre class="ai-text" tabIndex={0} role="region" aria-label="Instructions for your agent">{fresh.instructions}</pre>
          <p class="small" style="margin:0 0 6px">Or share a link to the same instructions:</p>
          <div class="linkbox"><code>{fresh.link}</code><button class="btn small" onClick={() => copy(fresh.link)}>Copy link</button></div>
        </Sheet>
      )}
    </section>
  );
}

/** On an event's page. Shows only to someone whose agent is connected. */
export function AgentSwitch({ slug, agent, act }: { slug: string; agent: { can_write: boolean } | null; act: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  // Shows the new setting straight away, even if the page redraws while it saves.
  const [want, setWant] = useState<boolean | null>(null);
  if (!agent) return null;
  return (
    <section class="card stack" aria-label="Your AI agent">
      <label class="check"><input type="checkbox" checked={want ?? agent.can_write} onChange={(e) => { const on = e.currentTarget.checked; setWant(on); act(() => setAgentWrite(slug, on), on ? "Your agent can make changes here" : "Your agent can only read this event").finally(() => setWant(null)); }} /> Let my AI agent make changes</label>
      <p class="small muted" style="margin:0">{agent.can_write ? "It can change your answers and anything else you can change here." : "Right now it can only read this event."} <a href={href("/account")}>Manage your agent</a></p>
    </section>
  );
}
