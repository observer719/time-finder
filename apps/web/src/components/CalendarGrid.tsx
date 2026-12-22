import type { ComponentChildren } from "preact";
import { addDays, formatDay, weekday } from "@timefinder/shared";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Keep Monday alignment. Only weeks that include event dates need full-size tiles. */
export function CalendarGrid({ list, dates, today, renderDay, propose, canPropose }: {
  list?: boolean; dates: string[]; today: string;
  propose?: (date:string)=>void; canPropose?:(date:string)=>boolean;
  renderDay: (date: string, compact: boolean) => ComponentChildren;
}) {
  const inPlan = new Set(dates);
  const months = [...new Set(dates.map(d => d.slice(0, 7)))];
  return <>{months.map(month => {
    const title = MONTHS[Number(month.slice(5)) - 1] + " " + month.slice(0, 4);
    const first = month + "-01";
    const lead = (weekday(first) + 6) % 7;
    const days: string[] = [];
    for (let d = first; d.startsWith(month); d = addDays(d, 1)) days.push(d);
    const activeWeeks = new Set<number>();
    days.forEach((d, i) => {
      if (d >= today && inPlan.has(d)) activeWeeks.add(Math.floor((i + lead) / 7));
    });
    return <section id={month} tabIndex={-1} class="cal-month" key={month} aria-label={title}>
      <h3 class="cal-title">{title}</h3>
      {list ? <div class="dateOptionsList">
        {days.filter(date => inPlan.has(date)).map(date =>
          <div key={date} class={date < today ? "pastOption" : ""}>{renderDay(date, false)}</div>
        )}
      </div> : <div class="cal-grid">
        {DOW.map(day => <div class="cal-dow" aria-hidden="true" title={day} key={day}>{day[0]}</div>)}
        {days.map((date, i) => {
          const compact = !activeWeeks.has(Math.floor((i + lead) / 7));
          const past = date < today;
          return <div key={date} class={["cellwrap", compact && "compactWeek", past && "elapsed"].filter(Boolean).join(" ")}
            style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}>
            {inPlan.has(date) ? renderDay(date, compact) : propose && canPropose?.(date) ?
              <button class="cell proposeDay" type="button" aria-haspopup="dialog" onClick={()=>propose(date)}
                aria-label={"Propose a time on "+formatDay(date,true)} title="Propose a time">
                <span class="dayNumber">{i+1}</span><span class="proposalPlus">+</span>
              </button> :
              <div class="cell off" aria-label={formatDay(date) + ", outside this event"}><span class="dayNumber">{i + 1}</span></div>}
          </div>;
        })}
      </div>}
    </section>;
  })}</>;
}
