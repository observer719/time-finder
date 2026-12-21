import { addDays, formatDay, weekday } from "@timefinder/shared";
import type { Day } from "../lib/types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Month grid: shade = score as a share of participants; a dot marks days that meet the minimum. */
export function HeatMap({ days, total, chosen, chosenEnd, onPick, min = 0 }: { days: Day[]; total: number; chosen: string | null; chosenEnd: string | null; onPick: (d: string) => void; min?: number }) {
  if (!days.length) return null;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const first = days[0].date, last = days[days.length - 1].date;
  const months: string[] = [];
  for (let m = first.slice(0, 7) + "-01"; m <= last; m = addDays(m, 32).slice(0, 7) + "-01") months.push(m);
  return (
    <div class="heat-grid">
      {months.map((m) => {
        const lead = (weekday(m) + 6) % 7;
        const ds: string[] = [];
        for (let d = m; d.slice(0, 7) === m.slice(0, 7); d = addDays(d, 1)) ds.push(d);
        return (
          <section class="cal-month" key={m}>
            <h3 class="cal-title">{MONTHS[Number(m.slice(5, 7)) - 1]} {m.slice(0, 4)}</h3>
            <div class="cal-grid">
              {["M", "T", "W", "T", "F", "S", "S"].map((x, i) => <div class="cal-dow" key={i}>{x}</div>)}
              {Array.from({ length: lead }, (_, i) => <div class="cellwrap blank" key={`b${i}`} />)}
              {ds.map((d) => {
                const day = byDate.get(d);
                if (!day) return <div class="cellwrap" key={d}><div class="cell off" style="min-height:48px;padding-top:4px!important"><span class="small">{Number(d.slice(8))}</span></div></div>;
                const share = total ? day.score / total : 0;
                return (
                  <div class="cellwrap" key={d}>
                    <button class={`cell ${chosen && d >= chosen && d <= (chosenEnd ?? chosen) ? "chosen" : ""}`} style="min-height:48px;padding-top:4px!important" onClick={() => onPick(d)}
                      aria-label={`${formatDay(d)}: ${day.free} free, ${day.maybe} maybe, ${day.busy} busy, ${day.unknown} not answered${min > 0 && day.meets_min ? ", meets the minimum" : ""}`}>
                      <span class="heat" style={{ background: "var(--heat)", opacity: 0.06 + share * 0.5 }} />
                      <span class="small" style="position:relative;font-weight:800">{Number(d.slice(8))}{min > 0 && day.meets_min ? " •" : ""}</span>
                      <span class="small" style="position:relative">{day.free}{day.maybe ? `+${day.maybe}` : ""}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
