import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { addDays, formatDay, weekday } from "@timefinder/shared";
import { Sticker } from "./Sticker";
import type { Person, State } from "../lib/types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["M", "T", "W", "T", "F", "S", "S"];
const DOW_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const within = (d: string, first: string | null, last?: string | null) => first !== null && d >= first && d <= (last ?? first);

export const NEXT: Record<string, State | null> = { none: "free", free: "maybe", maybe: "busy", busy: null };

export interface CalendarProps {
  dates: string[];
  today: string;
  chosen: string | null;
  /** A48: the last days, for an event longer than one day. */
  chosenEnd?: string | null; bestEnd?: string | null;
  best: string | null;
  people: Map<string, Person>;
  /** date -> list of [participantId, state] that this viewer may see (others) */
  others: Map<string, [string, State][]>;
  /** active profile's own states (local, optimistic) */
  mine: Map<string, State>;
  activeId: string | null;
  noteDays: Set<string>;
  readOnly: boolean;
  justLanded?: string | null;
  counts?: Map<string, { free: number; maybe: number; busy: number }>;
  onCycle: (date: string) => void;
  /** A41: a day tapped before this person is on the event. */
  onStart?: (date: string) => void;
  onPaint: (dates: string[], state: State | null) => void;
  onPerson: (id: string, date: string) => void;
  onOpenDay: (date: string) => void;
}

function monthsBetween(first: string, last: string) {
  const out: { y: number; m: number }[] = [];
  let y = Number(first.slice(0, 4)), m = Number(first.slice(5, 7)) - 1;
  const ly = Number(last.slice(0, 4)), lm = Number(last.slice(5, 7)) - 1;
  while (y < ly || (y === ly && m <= lm)) {
    out.push({ y, m });
    m++;
    if (m === 12) { m = 0; y++; }
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function StickerCalendar(props: CalendarProps) {
  const { dates } = props;
  const inPlan = useMemo(() => new Set(dates), [dates]);
  const months = useMemo(() => (dates.length ? monthsBetween(dates[0], dates[dates.length - 1]) : []), [dates]);
  const paint = useRef<{ state: State | null; seen: Set<string>; timer: number | null; active: boolean; start: string | null; moved: boolean }>({ state: null, seen: new Set(), timer: null, active: false, start: null, moved: false });
  const gridRef = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(1);
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const resize = new ResizeObserver(([entry]) => {
      const width = (entry.contentRect.width - 6 * 5) / 7;
      setCapacity(width >= 100 ? 4 : width >= 52 ? 2 : 1);
    });
    resize.observe(grid);
    return () => resize.disconnect();
  }, []);
  const propsRef = useRef(props);
  propsRef.current = props;

  // Long-press then drag paints a run of days (touch). preventDefault stops the page scrolling while painting.
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const onMove = (e: TouchEvent) => {
      const p = paint.current;
      if (p.timer && !p.active) { window.clearTimeout(p.timer); p.timer = null; p.moved = true; return; }
      if (!p.active) return;
      e.preventDefault();
      const t = e.touches[0];
      const target = document.elementFromPoint(t.clientX, t.clientY)?.closest(".cellwrap")?.querySelector<HTMLElement>("[data-date]");
      const d = target?.dataset.date;
      if (d && !p.seen.has(d) && inPlanRef.current.has(d)) {
        p.seen.add(d);
        propsRef.current.onPaint([d], p.state);
      }
    };
    el.addEventListener("touchmove", onMove, { passive: false });
    return () => el.removeEventListener("touchmove", onMove);
  }, []);
  const inPlanRef = useRef(inPlan);
  inPlanRef.current = inPlan;

  const startPress = (date: string) => {
    if (props.readOnly || !props.activeId) return;
    const p = paint.current;
    p.start = date; p.active = false; p.moved = false; p.seen = new Set();
    if (p.timer) window.clearTimeout(p.timer);
    p.timer = window.setTimeout(() => {
      p.timer = null;
      p.active = true;
      const cur = propsRef.current.mine.get(date) ?? "none";
      p.state = NEXT[cur];
      p.seen.add(date);
      propsRef.current.onPaint([date], p.state);
      navigator.vibrate?.(15);
    }, 450);
  };
  const endPress = () => {
    const p = paint.current;
    if (p.timer) { window.clearTimeout(p.timer); p.timer = null; }
    const wasPainting = p.active;
    p.active = false;
    return wasPainting;
  };

  return (
    <div ref={gridRef}>
      {months.map(({ y, m }) => {
        const first = `${y}-${pad(m + 1)}-01`;
        const lead = (weekday(first) + 6) % 7; // Monday first
        const days: string[] = [];
        for (let d = first; Number(d.slice(5, 7)) === m + 1; d = addDays(d, 1)) days.push(d);
        return (
          <section class="cal-month" key={first} aria-label={`${MONTHS[m]} ${y}`}>
            <h3 class="cal-title">{MONTHS[m]} {y}</h3>
            <div class="cal-grid">
              {DOW.map((d, i) => <div class="cal-dow" aria-hidden="true" title={DOW_LONG[i]} key={i}>{d}</div>)}
              {Array.from({ length: lead }, (_, i) => <div class="cellwrap blank" key={`b${i}`} aria-hidden="true" />)}
              {days.map((date) => <DayCell max={capacity} key={date} date={date} on={inPlan.has(date)} props={props} startPress={startPress} endPress={endPress} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function DayCell({ date, on, props, startPress, endPress, max }: { max: number; date: string; on: boolean; props: CalendarProps; startPress: (d: string) => void; endPress: () => boolean }) {
  const dayNum = Number(date.slice(8));
  if (!on)
    return (
      <div class="cellwrap">
        <div class="cell off" aria-label={`${formatDay(date)}, not part of this plan`}><span class="small muted" style="position:absolute;top:4px;left:6px">{dayNum}</span></div>
      </div>
    );
  const mineState = props.activeId ? props.mine.get(date) : undefined;
  const others = props.others.get(date) ?? [];
  const order: State[] = ["free", "maybe", "busy"];
  const list: [string, State][] = [
    ...(props.activeId && mineState ? ([[props.activeId, mineState]] as [string, State][]) : []),
    ...others.filter(([id]) => id !== props.activeId).sort((a, b) => order.indexOf(a[1]) - order.indexOf(b[1])),
  ];
  const shown = list.slice(0, max);
  const extra = list.length - shown.length;
  const c = props.counts?.get(date);
  const countText = c ? `${c.free} free, ${c.maybe} maybe` : `${list.filter((x) => x[1] === "free").length} free`;
  const myWord = mineState ? `you're ${mineState}` : props.activeId ? "you haven't said" : "";
  const label = `${formatDay(date)}. ${myWord ? myWord + ". " : ""}${countText}.${props.readOnly ? "" : " Tap to change."}`;
  const cls = ["cell", within(date, props.best, props.bestEnd) ? "best" : "", within(date, props.chosen, props.chosenEnd) ? "chosen" : "", date < props.today ? "past" : "", mineState === "free" ? "mine-free" : "", props.justLanded === date ? "land" : ""].join(" ");
  return (
    <div class="cellwrap">
      <button
        class={cls}
        data-date={date}
        aria-label={label}
        aria-disabled={props.readOnly || !(props.activeId || props.onStart)}
        onPointerDown={(e) => { if (e.pointerType === "touch") startPress(date); }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          if (endPress()) { e.preventDefault(); return; }
          if (props.readOnly) return;
          if (props.activeId) props.onCycle(date);
          else props.onStart?.(date);
        }}
        onPointerUp={() => { /* click handles it */ }}
        onPointerCancel={() => endPress()}
      />
      <span class="stickers">
        {shown.map(([id, st]) => {
          const p = props.people.get(id);
          return p && (
            <button key={id} type="button" class="dayGuest" aria-haspopup="dialog"
              aria-label={`View ${p.name} on ${formatDay(date)}, ${st}`} onClick={() => props.onPerson(id, date)}>
              <Sticker p={p} state={st} me={id === props.activeId} />
            </button>
          );
        })}
        {extra > 0 && <button type="button" class="chip" aria-label={`Show ${extra} more on ${formatDay(date)}`} onClick={() => props.onOpenDay(date)}>+{extra}</button>}
        {!shown.length && c && c.free + c.maybe > 0 && <span class="chip">{c.free + c.maybe}</span>}
      </span>
      <button class={`num ${date === props.today ? "today" : ""}`} aria-label={`Details for ${formatDay(date)}`} onClick={() => props.onOpenDay(date)}>{dayNum}</button>
      {props.noteDays.has(date) && <button class="fold" aria-label={`Notes on ${formatDay(date)}`} onClick={() => props.onOpenDay(date)} />}
    </div>
  );
}
