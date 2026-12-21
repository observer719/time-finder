import { PlanIcon } from "./PlannerArt";
import { useState } from "preact/hooks";
import { directionsLinks } from "../lib/api";
import { CalendarSync } from "./CalendarSync";
import { Sheet } from "./Sheet";

/** The plan's two "take it with you" buttons, side by side under the title (A20). */
export function PlanActions({ slug, place, pin, chosen, calendar, feedKey }: { slug: string; place: string; pin: { lat: number; lon: number } | null; chosen: string | null; calendar: boolean; feedKey: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="plan-actions">
      {(place || pin) && <button class="btn" onClick={() => setOpen(true)}><PlanIcon name="pin" /> Open in Maps</button>}
      {calendar && <CalendarSync slug={slug} chosen={chosen} feedKey={feedKey} />}
      {open && (
        <Sheet title="Open directions in…" onClose={() => setOpen(false)}>
          <div class="stack">
            <p class="small muted">To {place || "the pin on the map"}</p>
            {directionsLinks(place, pin).map((l) => <a key={l.app} class="btn block" href={l.url} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>{l.app}</a>)}
          </div>
        </Sheet>
      )}
    </div>
  );
}
