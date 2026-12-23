import { useState } from "preact/hooks";
import { formatRun } from "@timefinder/shared";
import { Crowd, crowdLabel } from "./Crowd";
import type { Day, Person } from "../lib/types";

export function ResponseCounts({ day }: { day: Day }) {
  return (
    <span class="answerCounts">
      <span class="n">
        {day.free} free · {day.maybe} maybe
      </span>
      <span>{day.unknown} unanswered</span>
      <span>{day.busy} can’t make it</span>
    </span>
  );
}

export function MostFree({
  days,
  today,
  people,
  onOpen,
}: {
  days: Day[];
  today: string;
  people: Map<string, Person>;
  onOpen: (d: string) => void;
}) {
  const trip = !!days[0]?.end;
  const [soonest, setSoonest] = useState(false);
  const sorted = days
    .filter((d) => !soonest || d.date >= today)
    .sort(
      (a, b) => (soonest ? 0 : b.free - a.free) || a.date.localeCompare(b.date),
    );
  const max = sorted.reduce((n, d) => Math.max(n, d.free), 0);
  return (
    <section id="best" tabIndex={-1} class="card hl" aria-labelledby="mf-h">
      <div class="spread">
        <h2 id="mf-h">Most free{trip && <small class="muted"> for the whole trip</small>}</h2>
        <select
          class="dayOrder"
          aria-label="Sort dates"
          value={soonest ? "date" : "free"}
          onChange={(e) => setSoonest(e.currentTarget.value === "date")}
        >
          <option value="free">Most free first</option>
          <option value="date">Upcoming dates</option>
        </select>
      </div>
      {!sorted.length ? (
        <p class="muted">
          No upcoming dates. Select “Most free first” to see all dates.
        </p>
      ) : !people.size ? (
        <p class="muted">No one's stuck a sticker on yet. Be the first!</p>
      ) : (
        <div
          key={String(soonest)}
          class="mostfree"
          role="group"
          aria-label="Best dates"
        >
          {sorted.map((d) => (
            <button
              class={`mf ${max && d.free === max ? "first" : ""}`}
              key={d.date}
              onClick={() => onOpen(d.date)}
              aria-label={`${formatRun(d.date, d.end)}: ${d.free} free, ${d.maybe} maybe, ${d.unknown} unanswered, ${d.busy} can’t make it${crowdLabel(d, people)}`}
            >
              <span class="d">{formatRun(d.date, d.end)}</span>
              <ResponseCounts day={d} />
              <Crowd day={d} people={people} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
