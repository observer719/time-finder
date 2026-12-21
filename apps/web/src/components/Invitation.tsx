import { useEffect, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { formatRange, formatRun, linkName, PREVIEW_VERSION } from "@timefinder/shared";
import { api, copyText, href } from "../lib/api";
import type { PlanView } from "../lib/types";
import { Sheet } from "./Sheet";
import { PlanIcon } from "./PlannerArt";

type Event = PlanView["plan"];

function draft(p: Event): { link: string; image: string; title: string; dates: string; messages: Record<string, string> } {
  const locked = p.has_password;
  const name = linkName({ slug: p.slug, title: p.title, locked });
  const link = location.origin + href("/p/" + name);
  const art = locked || !p.preview ? "sun" : p.preview;
  const picture = art === "logo" ? "assets/icon-512.png"
    : art === "own" && p.preview_url ? p.preview_url
    : "assets/preview-" + (art === "own" ? "sun" : art) + "-" + PREVIEW_VERSION + ".png";
  const image = href("/" + picture);
  if (locked) return {
    link, image, title: "You’re invited", dates: "Password required",
    messages: { Invitation: "You’re invited! Open the link to see the plan. I’ll send the password separately." },
  };
  const title = p.title;
  const dates = p.chosen_date ? formatRun(p.chosen_date, p.chosen_end, true)
    : p.dates.length ? formatRange(p.dates[0], p.dates[p.dates.length - 1]) : "";
  const when = dates ? " · " + dates : "";
  const messages: Record<string, string> = {};
  if (p.chosen_date) {
    messages["Confirmed"] = "It’s on! " + title + when + ". See you there. Here’s the plan.";
  } else if (!p.closed && !p.lock_edits && !p.lock_joins) {
    const ask = p.length_days > 1 ? "We need " + p.length_days + " days in a row. " : "";
    messages.Invitation = title + when + "\n" + ask + "Which days work for you? Tap the days you’re free. No account needed.";
    messages.Reminder = "Still keen for " + title + "? If you haven’t replied yet, add your availability so we can pick a date.";
  }
  messages["Plan link"] = "Here’s the plan for " + title + when + ".";
  return { link, image, title, dates, messages };
}

function Message({ plan }: { plan: Event }) {
  const { title, dates, image, messages, link } = draft(plan);
  const labels = Object.keys(messages);
  const [mode, select] = useState(labels[0]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notice, say] = useState("");
  const text = drafts[mode] ?? messages[mode];
  const edit = (value: string) => { say(""); setDrafts({ ...drafts, [mode]: value }); };
  const full = [text.trim(), link].filter(Boolean).join("\n");
  const copy = async () => {
    const ok = await copyText(full).catch(() => false);
    say(ok ? "Message and guest link copied" : "Copy the message and link below.");
    if (!ok) setManual(true);
  };
  const [manual, setManual] = useState(false);
  const share = async () => {
    say("");
    try { await navigator.share({ title, text: text.trim(), url: link }); }
    catch (error) { if ((error as Error).name !== "AbortError") say("Sharing didn’t open. Try copying the message."); }
  };
  return <div class="inviteEditor">
    {labels.length > 1 && <div class="inviteChoices" role="group" aria-label="Message style">
      {labels.map(label => <button class="btn small" key={label} aria-pressed={mode === label}
        onClick={() => { select(label); say(""); }}>{label}</button>)}
    </div>}
    <label class="field"><span>Your message</span>
      <textarea rows={4} maxLength={1000} value={text} onInput={e => edit(e.currentTarget.value)} />
    </label>
    <div class="inviteCard">
      <img alt="" src={image} />
      <div><small>Time Finder</small><strong>{title}</strong><span>{dates}</span></div>
    </div>
    <p class="small muted">{plan.has_password
      ? "The link hides the event name, picture and dates. Send the password separately."
      : "We’ll include the guest link. Chat apps may display the preview differently."}</p>
    <div class="inviteButtons">
      <button class="btn primary" onClick={copy}>Copy invitation</button>
      {typeof navigator.share === "function" && <button class="btn" onClick={share}>Share…</button>}
    </div>
    {notice && <strong role="status" class="small">{notice}</strong>}
    {manual && <textarea aria-label="Invitation and guest link" readOnly value={full} rows={5} onFocus={e => e.currentTarget.select()} />}
  </div>;
}

/** Fetch the current privacy settings, dates and artwork even if an organiser revisits the creation notice. */
export function Invitation({ slug }: { slug: string }) {
  const [open, show] = useState(false);
  const [plan, setPlan] = useState<Event | null>(null);
  const [error, fail] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    api<PlanView>("GET", "/plans/" + slug).then(view => {
      if (active) {
        if (view.admin) setPlan(view.plan);
        else fail(true);
      }
    }).catch(() => { if (active) fail(true); });
    return () => { active = false; };
  }, [open, slug]);
  const close = () => { show(false); setPlan(null); fail(false); };
  return <>
    <button class="btn small" onClick={() => show(true)}><PlanIcon name="note"/>Write invitation</button>
    {open && createPortal(<Sheet title="Invite your group" onClose={close}>
      {error ? <p role="alert">Couldn’t load this event. Close this window and try again.</p>
        : plan && plan.slug === slug ? <Message plan={plan} /> : <p role="status">Loading invitation…</p>}
    </Sheet>, document.body)}
  </>;
}
