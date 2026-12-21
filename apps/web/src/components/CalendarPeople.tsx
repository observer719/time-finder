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

  return (
    <div class="calendarPeople">
      <div class="calendarSplit">
        {guests.length > 0 && (
          <aside class="peopleKey" aria-label="Calendar guests">
            <h3><PlanIcon name="guests" />Who’s who <span>{guests.length}</span></h3>
            <div class="peopleRows">
              {guests.map(p => (
                <button key={p.id} type="button" aria-haspopup="dialog" aria-label={`View details for ${p.name}`} onClick={() => pick(p.id)}>
                  <Sticker p={p} tilt={false} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          </aside>
        )}
        <div class="calendarContent">{renderCalendar(pick)}</div>
      </div>
      {guest && <GuestDetails view={view} person={guest} date={picked.date} current={guest.id === activeId ? mine : undefined} close={() => select(null)} />}
    </div>
  );
}

function GuestDetails({ view, person, date, current, close }: {
  view: PlanView; person: Person; date?: string; current?: Map<string, State>; close: () => void;
}) {
  const answers = current ?? new Map(view.responses.filter(r => r.participant_id === person.id).map(r => [r.date, r.state]));
  const states = [["free", "Free"], ["maybe", "Maybe"], ["busy", "Can’t make it"], [undefined, "Unanswered"]] as const;
  const supplies = view.plan.features.bring_list ? view.items.filter(item => item.pledges.some(p => p.participant_id === person.id && p.qty > 0)) : [];
  const car = view.plan.features.transport && view.carpool.drivers.find(d => d.id === person.id || d.riders.includes(person.id));
  const driver = car && view.participants.find(p => p.id === car.id);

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
        {!person.declined && states.map(([state, label]) => {
          const days = view.plan.dates.filter(d => answers.get(d) === state);
          return days.length > 0 && <div key={label}>
            <dt>{label} · {days.length}</dt>
            <dd>{state ? days.map(d => formatDay(d)).join(", ") : "No reply yet"}</dd>
          </div>;
        })}
        {supplies.length > 0 && <div><dt>Bringing</dt><dd>{supplies.map(item => item.title).join(", ")}</dd></div>}
        {driver && <div><dt>Carpool</dt><dd>{driver.id === person.id ? "Driving" : "Riding with " + driver.name}</dd></div>}
      </dl>
    </Sheet>
  );
}
