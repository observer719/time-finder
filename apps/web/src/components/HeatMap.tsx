import { formatDay } from "@timefinder/shared";
import type { Day } from "../lib/types";
import { CalendarGrid } from "./CalendarGrid";

/** Month grid: shade = score as a share of participants; a dot marks days that meet the minimum. */
export function HeatMap({ days, today, total, chosen, chosenEnd, onPick, min = 0 }: { days: Day[]; today: string; total: number; chosen: string | null; chosenEnd: string | null; onPick: (d: string) => void; min?: number }) {
  const byDate = new Map(days.map(day => [day.date, day]));
  return <div class="heat-grid">
    <CalendarGrid dates={[...byDate.keys()]} today={today} renderDay={(d, compact) => {
      const day = byDate.get(d)!;
      const final = chosen && d >= chosen && d <= (chosenEnd ?? chosen);
      const met = min > 0 && day.meets_min;
      return <button class={final ? "cell chosen" : "cell"} onClick={() => onPick(d)}
        aria-label={`${formatDay(d)}: ${day.free} free, ${day.maybe} maybe, ${day.busy} busy, ${day.unknown} not answered${met ? ", meets the minimum" : ""}`}>
        {!compact && <span class="heat" style={{background:"var(--heat)", opacity:0.06 + (total ? day.score / total : 0) * 0.5}} />}
        <span class="small">{Number(d.slice(8))}{met && !compact ? " •" : ""}</span>
        {!compact && <span class="small heatCount">{day.free}{day.maybe > 0 && <span>+{day.maybe}</span>}</span>}
      </button>;
    }} />
  </div>;
}
