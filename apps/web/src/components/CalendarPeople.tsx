import { useGuestSearch } from "./GuestSearch";
import { useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { formatDay } from "@timefinder/shared";
import type { Person, PlanView, State } from "../lib/types";
import { PlanIcon } from "./PlannerArt";
import { Sticker } from "./Sticker";
import { Sheet } from "./Sheet";

type PickGuest = (id: string, date?: string) => void;
interface Props {
  view: PlanView;
  activeId?: string | null;
  mine?: Map<string, State>;
  renderCalendar: (pick: PickGuest) => ComponentChildren;
}

export function CalendarPeople({ view, activeId, mine, renderCalendar }: Props) {
  const [picked, select] = useState<{ id: string; date?: string } | null>(null);
  const pick: PickGuest = (id, date) => select({ id, date });
  const guests = view.admin || view.plan.show_results
    ? view.participants
    : view.participants.filter(p => view.me.editable_ids.includes(p.id));
  const guest = picked && guests.find(p => p.id === picked.id);
  const waiting = view.admin ? view.plan.guests_waiting : [];
  const dates = new Set(view.plan.dates);
  const replies = new Map<string, Map<string, State>>();
  for (const r of view.responses) {
    if (!dates.has(r.date)) continue;
    if (!replies.has(r.participant_id)) replies.set(r.participant_id, new Map());
    replies.get(r.participant_id)!.set(r.date, r.state);
  }
  if (activeId && mine) replies.set(activeId, mine);

  const count = guests.length + waiting.length;
  const rides = rideDetails(view, guests);
  const search = useGuestSearch(count, {
    replied: "Answered", pending: "No replies", out: "Unavailable",
    ...(view.plan.features.transport ? { offering: "Spare seats", waiting: "Needs a lift" } : {}),
  });
  const groups: Person[][] = [[], [], []];
  for (const p of guests) {
    const answers = replies.get(p.id);
    const out = p.declined || (dates.size && answers?.size === dates.size && [...answers.values()].every(v => v === "busy"));
    const group = out ? 2 : answers?.size ? 0 : 1;
    if (search.matches(p.name, ["replied","pending","out"][group], rides.get(p.id)?.kind ?? "")) groups[group].push(p);
  }
  const unjoined = waiting.filter(name => search.matches(name, "pending"));
  const [tip, setTip] = useState<{id: string; x: number; y: number} | null>(null);
  const showTip = (el: HTMLButtonElement, id: string) => {
    if (!rides.has(id)) return;
    const row = el.getBoundingClientRect(), key = el.closest("aside")!.getBoundingClientRect();
    setTip({ id, x: row.left + row.width / 2 - key.left, y: row.top - key.top });
  };
  const hideTip = () => setTip(null);
  const shown = groups.reduce((n, group) => n + group.length, unjoined.length);
  const calendar = <div class="calendarContent">{renderCalendar(pick)}</div>;

  return (
    <div class="calendarPeople">
      <div class="calendarSplit">
        {mine && calendar}
        {count > 0 && (
          <aside class="peopleKey" aria-label="Calendar guests">
            <h3><PlanIcon name="guests" />Who’s who <span>{count}</span></h3>
            {search.controls("calendar guests", shown)}
            <div class={search.large ? "guestGroups longRoster" : "guestGroups"} onScroll={hideTip}>
              {["Answered", "Not answered yet", "Not available at all"].map((label, index) => {
                const invitations = index === 1 ? unjoined : [];
                const total = groups[index].length + invitations.length;
                if (!total) return null;
                return <div key={label} class="guestGroup" role="group" aria-label={label}>
                  <h4>{label}<span>{total}</span></h4>
                  <div class="peopleRows" onScroll={hideTip}>
                    {groups[index].map(p => {
                      const ride = rides.get(p.id);
                      return <button key={p.id} type="button" aria-haspopup="dialog"
                        aria-label={`View details for ${p.name}${ride ? ", " + ride.label : ""}`}
                        onMouseEnter={e => showTip(e.currentTarget,p.id)} onMouseLeave={hideTip}
                        onFocus={e => showTip(e.currentTarget,p.id)} onBlur={hideTip}
                        onKeyDown={e => { if (e.key === "Escape") hideTip(); }}
                        onClick={() => { hideTip(); pick(p.id); }}>
                        <span class="guestPuck">
                          <Sticker p={p} tilt={false} />
                          {ride && <span class={"rideMark " + ride.kind}><PlanIcon name={ride.kind === "waiting" ? "hand" : "ride"} /></span>}
                        </span>
                        <span>{p.name}</span>
                      </button>;
                    })}
                    {invitations.map(name => <div class="invitee" key={name}>
                      <span>{name}</span><small>Not joined</small>
                    </div>)}
                  </div>
                </div>;
              })}
            </div>
            {tip && rides.has(tip.id) && <span class="rideTip" role="tooltip"
              style={{left: `clamp(72px, ${tip.x}px, 100% - 72px)`, top: tip.y}}>
              {rides.get(tip.id)!.label}
            </span>}
          </aside>
        )}
        {!mine && calendar}
      </div>
      {guest && <GuestDetails view={view} person={guest} ride={rides.get(guest.id)?.label} date={picked.date} current={guest.id === activeId ? mine : undefined} close={() => select(null)} />}
    </div>
  );
}

function rideDetails(view: PlanView, guests: Person[]) {
  const rides = new Map<string, { kind: string; label: string }>();
  if (!view.plan.features.transport) return rides;
  const visible = new Map(guests.map(p => [p.id,p.name]));
  for (const id of view.carpool.still_need_lift) rides.set(id, {kind:"waiting", label:"Needs a lift"});
  for (const { id, riders, seats_left: seats } of view.carpool.drivers) {
    rides.set(id, seats ? {kind:"offering", label:`Driving · ${seats} ${seats === 1 ? "seat" : "seats"} free`}
      : {kind:"full", label:"Driving · Car full"});
    for (const rider of riders) rides.set(rider, {kind:"riding", label:visible.has(id) ? "Riding with " + visible.get(id) : "Has a lift"});
  }
  return rides;
}

function GuestDetails({ view, person, date, ride, current, close }: {
  ride?: string;
  view: PlanView; person: Person; date?: string; current?: Map<string, State>; close: () => void;
}) {
  const answers = current ?? new Map(view.responses.filter(r => r.participant_id === person.id).map(r => [r.date, r.state]));
  const states = [["free", "Free"], ["maybe", "Maybe"], ["busy", "Can’t make it"], [undefined, "Unanswered"]] as const;
  const supplies = view.plan.features.bring_list ? view.items.filter(item => item.pledges.some(p => p.participant_id === person.id && p.qty > 0)) : [];
  return (
    <Sheet title={person.name} onClose={close}>
      <div class="guestSummary">
        <Sticker p={person} size="lg" tilt={false} />
        <div>
          <strong>{person.declined ? "Can’t make this event" : date ? formatDay(date) + " · " + states.find(([value]) => value === answers.get(date))?.[1] : "Availability"}</strong>
          {!person.declined && <span>{answers.size} of {view.plan.dates.length} dates answered</span>}
        </div>
      </div>
      <dl class="guestBreakdown">
        {ride && <div><dt>Carpool</dt><dd>{ride}</dd></div>}
        {!person.declined && states.map(([state, label]) => {
          const days = view.plan.dates.filter(d => answers.get(d) === state);
          return days.length > 0 && <div key={label}>
            <dt>{label} · {days.length}</dt>
            <dd>{state ? days.map(d => formatDay(d)).join(", ") : "No reply yet"}</dd>
          </div>;
        })}
        {supplies.length > 0 && <div><dt>Bringing</dt><dd>{supplies.map(item => item.title).join(", ")}</dd></div>}
      </dl>
    </Sheet>
  );
}
