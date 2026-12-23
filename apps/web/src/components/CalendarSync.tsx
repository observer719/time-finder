import { PlanIcon } from "./PlannerArt";
import { useState } from "preact/hooks";
import { copyText, href } from "../lib/api";
import { Sheet } from "./Sheet";

export function CalendarSync({ slug, chosen, feedKey }: {
  slug: string; chosen: string | null; feedKey: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [copy, setCopy] = useState("");
  const feed = `${location.origin}${href(`/api/v1/plans/${slug}/calendar.ics`)}${feedKey ? `?key=${feedKey}` : ""}`;
  const webcal = feed.replace(/^https?:/, "webcal:");
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  return <>
    <button class="btn" onClick={()=>{setCopy("");setOpen(true);}}><PlanIcon name="dates" /> Subscribe</button>
    {open && <Sheet title="Subscribe to this event" onClose={()=>setOpen(false)}>
      <div class="stack subscribeEvent">
        <p>{chosen ? "Keep the date and location in sync." : "The event appears in your calendar when the organiser picks a date."} You can follow along without saying yes.</p>
        <a class="btn primary block" href={webcal}>Apple Calendar or Outlook</a>
        <a class="btn block" href={google} target="_blank" rel="noopener noreferrer">Google Calendar</a>
        <button class="btn block" onClick={async()=>setCopy(await copyText(feed) ? "Copied" : "Manual")}>Copy iCal subscription link</button>
        {copy==="Copied" && <small role="status">Link copied</small>}
        {copy==="Manual" && <input aria-label="iCal subscription link" value={feed} readOnly onFocus={e=>e.currentTarget.select()}/>}
        <p class="muted">Your calendar provider can read this feed and decides when to refresh it. Keep the link private.</p>
        {chosen && <a href={href(`/api/v1/plans/${slug}/chosen.ics`)}>Download a one-time .ics file</a>}
      </div>
    </Sheet>}
  </>;
}
