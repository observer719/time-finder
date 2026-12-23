import { useEffect, useRef, useState } from "preact/hooks";
import { formatDay } from "@timefinder/shared";
import { Sticker } from "./Sticker";
import { Sheet } from "./Sheet";
import { CalendarGrid } from "./CalendarGrid";
import { AnswerPicker, MultiSelect, useSelection } from "./Availability";
import type { Person, State } from "../lib/types";

const within = (d: string, first: string | null, last?: string | null) => first !== null && d >= first && d <= (last ?? first);

export interface CalendarProps {
  list: boolean;
  dates: string[];
  today: string;
  chosen: string | null;
  chosenEnd?: string | null; bestEnd?: string | null;
  best: string | null;
  people: Map<string, Person>;
  others: Map<string, [string, State][]>;
  mine: Map<string, State>;
  activeId: string | null;
  noteDays: Set<string>;
  canVote: boolean;
  justLanded?: string | null;
  counts?: Map<string, { free: number; maybe: number; busy: number }>;
  propose?: (date:string)=>void; canPropose?:(date:string)=>boolean;
  onAnswer: (dates: string[], state: State | null) => void;
  onPerson: (id: string, date: string) => void;
  onOpenDay: (date: string) => void;
}

export function StickerCalendar(props: CalendarProps) {
  const selection = useSelection();
  const [choosing, choose] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  const enabled = props.canVote && props.dates.some(d => d >= props.today);
  const multi = enabled && selection.multi;
  const selected = props.dates.filter(d => d >= props.today && selection.selected.includes(d));
  useEffect(() => {
    const cell = grid.current?.querySelector(".cellwrap");
    if (!cell) return;
    const observer = new ResizeObserver(([entry]) => {
      // Budget two rows, with a little overlap and a dedicated slot for the overflow count.
      const width = entry.contentRect.width;
      setColumns(Math.max(width >= 39 ? 2 : 1, Math.floor((width - 4) / 22)));
    });
    observer.observe(cell);
    return () => observer.disconnect();
  }, [props.dates[0], props.list]);
  return <div class="stickerCalendar" ref={grid}>
    {enabled && <div class={multi ? "selectionBar selecting" : "selectionBar"}>
      <MultiSelect selection={selection} onPick={() => choose(true)}/>
      {!multi && <span class="small muted">Tap a date to answer.</span>}
    </div>}
    <CalendarGrid list={props.list} propose={multi ? undefined : props.propose} canPropose={props.canPropose} dates={props.dates} today={props.today} renderDay={(date, compact) =>
      <DayCell date={date} compact={compact} props={props} columns={columns}
        selected={multi ? selected.includes(date) : undefined} toggle={() => selection.toggle(date)} />
    }/>
    {multi && choosing && selected.length > 0 && (
      <Sheet title={`Set availability for ${selected.length} ${selected.length === 1 ? "day" : "days"}`} onClose={() => choose(false)}>
        <div class="selectedDates">{selected.map(d => <span key={d}>{formatDay(d)}</span>)}</div>
        <AnswerPicker allowClear={!!props.activeId} onChoose={s => {
          props.onAnswer(selected, s);
          choose(false);
          selection.reset();
        }}/>
      </Sheet>
    )}
  </div>;
}

function DayCell({date, compact, props, columns, selected, toggle}: {
  date: string; compact: boolean; props: CalendarProps; columns: number; selected?: boolean; toggle: () => void;
}) {
  const past = date < props.today;
  const selecting = selected !== undefined && !past;
  const mine = props.activeId ? props.mine.get(date) : undefined;
  const order: State[] = ["free", "maybe", "busy"];
  const list = [...(props.others.get(date) ?? [])];
  if (!compact) list.sort((a,b) => order.indexOf(a[1]) - order.indexOf(b[1]));
  if (props.activeId && mine) list.unshift([props.activeId, mine]);
  const capacity = columns * 2;
  const shown = list.slice(0, list.length > capacity ? capacity - 1 : capacity);
  const extra = list.length - shown.length;
  const c = props.counts?.get(date);
  const count = c ? `${c.free} free, ${c.maybe} maybe` : list.filter(x => x[1] === "free").length + " free";
  const myWord = mine ? "you're " + mine : props.activeId ? "you haven't said" : "";
  const chosen = within(date, props.chosen, props.chosenEnd);
  const cls = ["cell", !past && within(date, props.best, props.bestEnd) && "best", chosen && "chosen",
    past && "past", mine === "free" && "mine-free", selected && "selected", props.justLanded === date && "land"].filter(Boolean).join(" ");
  const label = [formatDay(date), myWord, count, chosen && "Confirmed", past ? "Past date" : selecting ? "Select date" : ""].filter(Boolean).join(". ");
  const details = () => props.onOpenDay(date);
  if (props.list) {
    // Guests can see who is free before adding their name. Respect count-only events.
    const free = !props.activeId && !c && !past && !chosen
      ? list.filter(([, state]) => state === "free").map(([id]) => props.people.get(id)?.name).filter(Boolean)
      : [];
    const names = free.slice(0, 2).join(", ") + (free.length > 2 ? " +" + (free.length - 2) : "");
    const response = mine === "free" ? "Free" : mine === "maybe" ? "Maybe" : mine === "busy" ? "Busy" : "";
    const action = selecting ? selected ? "Selected" : "Select" : response || (props.canVote && !past ? "Choose" : "Details");
    return <button type="button" class="cell dateOption" data-date={date} data-reply={mine}
      aria-label={"Details for " + label + (names ? ". " + names : "")} aria-current={date === props.today ? "date" : undefined}
      aria-pressed={selecting ? selected : undefined} aria-haspopup={selecting ? undefined : "dialog"}
      onClick={selecting ? toggle : details}>
      <span>
        <strong>{formatDay(date)}</strong>
        <small>{chosen ? "Confirmed" : past ? "Past date" : count}{props.noteDays.has(date) && " · Note"}{names && " · " + names}</small>
      </span>
      <span class="myAnswer">
        {selecting ? <span aria-hidden="true">{selected ? "✓" : "+"}</span> :
          response && <span aria-hidden="true">{mine === "free" ? "✓" : mine === "maybe" ? "?" : "×"}</span>}
        {action}
        {!selecting && !response && <span aria-hidden="true">›</span>}
      </span>
    </button>;
  }
  return <>
    <button class={cls} type="button" data-date={date}
      aria-label={"Details for " + label} aria-current={date === props.today ? "date" : undefined}
      aria-pressed={selecting ? selected : undefined} aria-haspopup={selecting ? undefined : "dialog"}
      onClick={selecting ? toggle : details}>
      <span class="dayNumber">{Number(date.slice(8))}</span>
      {selected && <span class="selectedTick" aria-hidden="true">✓</span>}
    </button>
    {!compact && <span class="stickers" style={{"--cols": Math.min(columns, shown.length + Number(extra > 0)) || 1}}>
      {shown.map(([id, st]) => {
        const p = props.people.get(id);
        if (!p) return null;
        const puck = <Sticker p={p} state={st} me={id === props.activeId}/>;
        return selecting ? <span class="dayGuest" key={id}>{puck}</span> :
          <button key={id} type="button" class="dayGuest" aria-haspopup="dialog"
            aria-label={`View ${p.name} on ${formatDay(date)}, ${st}`} onClick={() => props.onPerson(id, date)}>
            {puck}
          </button>;
      })}
      {extra > 0 && (selecting ? <span class={extra >= 100 ? "chip wideCount" : "chip"}>+{extra}</span> :
        <button type="button" class={extra >= 100 ? "chip wideCount" : "chip"} aria-haspopup="dialog" aria-label={`Show ${extra} more on ${formatDay(date)}`} onClick={details}>+{extra}</button>)}
      {!shown.length && c && c.free + c.maybe > 0 && <span class="chip">{c.free + c.maybe}</span>}
    </span>}
    {props.noteDays.has(date) && !selecting && !compact && <button class="fold" aria-label={"Notes on " + formatDay(date)} onClick={details}/>}
  </>;
}
