import { PlanIcon } from "./PlannerArt";
import { useState } from "preact/hooks";
import { href } from "../lib/api";
import { Sheet } from "./Sheet";

/**
 * "Add to calendar" plus "keep it synced" (AMENDMENTS A8). The synced option subscribes the
 * person's calendar to the plan's live feed, so the event appears, moves or goes when the day changes.
 */
export function CalendarSync({ slug, chosen, feedKey }: { slug: string; chosen: string | null; feedKey: string | null }) {
  const [open, setOpen] = useState(false);
  const feed = `${location.origin}${href(`/api/v1/plans/${slug}/calendar.ics`)}${feedKey ? `?key=${feedKey}` : ""}`;
  const webcal = feed.replace(/^https?:/, "webcal:");
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  return (
    <>
      <button class="btn" onClick={() => setOpen(true)}><PlanIcon name="dates" /> Add to calendar</button>
      {open && (
        <Sheet title="Add to calendar" onClose={() => setOpen(false)}>
          <div class="stack">
            {chosen && <a class="btn primary block" href={href(`/api/v1/plans/${slug}/chosen.ics`)}>Add to my calendar</a>}
            <h3 style="margin-bottom:0">Keep it synced</h3>
            <p class="small">Subscribe once and your calendar follows this plan. {chosen ? "If the day changes, it moves." : "The day shows up as soon as it's picked, and moves if it changes."} Calendars check every hour or so.</p>
            <a class="btn block" href={webcal}>Apple or Outlook calendar</a>
            <a class="btn block" href={google} target="_blank" rel="noopener noreferrer">Google Calendar</a>
            <p class="small muted">Anyone with this plan's link can see the day, so the calendar only holds what's already on the page.</p>
          </div>
        </Sheet>
      )}
    </>
  );
}
