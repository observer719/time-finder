import { addDays, formatRun, weekdayOf } from "@timefinder/shared";
import { useState } from "preact/hooks";
import type { PlanView } from "../lib/types";
import { api } from "../lib/api";
import { Sheet } from "./Sheet";

type Plan = PlanView["plan"];
export function canStart(plan: Plan, date: string) {
  return date > plan.today && (plan.start_on === null || weekdayOf(date) === plan.start_on);
}

export function ProposalForm({plan, participant, initial, close, saved}: {
  plan:Plan; participant:string; initial:string; close:()=>void; saved:()=>void;
}) {
  const [date,setDate] = useState(initial);
  const [time,setTime] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const start = plan.start_on;
  return <Sheet title="Propose a time" onClose={close}>
    <form class="stack proposalForm" onSubmit={async e => {
      e.preventDefault();
      if (busy) return;
      setBusy(true);
      try {
        await api("POST", "/plans/"+plan.slug+"/proposals",{participant_id:participant,date,time});
        saved();
      } catch (err) { setError((err as Error).message); setBusy(false); }
    }}>
      <p class="muted">The organiser can add your suggestion to the calendar. Your availability stays the same.</p>
      <label class="field"><span>{plan.length_days > 1 ? "Start date" : "Date"}</span>
        <input type="date" required min={addDays(plan.today,1)} value={date} onInput={e=>{setDate(e.currentTarget.value);setError("");}}/>
      </label>
      {start !== null && <span class="small">This trip starts on a {["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][start]}.</span>}
      <label class="field"><span>Start time</span>
        <input type="time" required value={time} onInput={e=>{setTime(e.currentTarget.value);setError("");}}/>
      </label>
      <span class="small muted">{plan.tz} · {plan.show_results ? "Visible to the group" : "Only you and the organiser see your suggestion. Approved times are shared without your name."}</span>
      {error && <p role="alert">{error}</p>}
      <button class="btn primary" disabled={busy || !date || !time || !canStart(plan,date)}>{busy ? "Sending…" : "Send proposal"}</button>
    </form>
  </Sheet>;
}

export function Proposals({view, act, open}: {
  view:PlanView; open?:()=>void;
  act:(fn:()=>Promise<unknown>, message:string)=>Promise<void>;
}) {
  const {plan,admin} = view;
  const rows = view.proposals ?? [];
  const reviewing = !plan.closed && !plan.chosen_date;
  const canEdit = reviewing && !plan.lock_edits;
  const [saving, setSaving] = useState(false);
  const change = async (id:string, accept:boolean, message:string) => {
    setSaving(true);
    const path = "/plans/"+plan.slug+"/proposals/"+id;
    try { await act(()=>accept ? api("POST",path+"/accept") : api("DELETE",path),message); }
    finally { setSaving(false); }
  };
  if (!open && !rows.length) return null;
  return <section class="timeSuggestions" aria-label="Proposed times">
    <div class="spread">
      <strong>{rows.length ? "Proposed times" : "Another time work better?"}</strong>
      {open && <button class="btn small soft" onClick={open}>+ Propose a time</button>}
    </div>
    {rows.length > 0 && <div class="suggestionList">
      {rows.map(p=>{
        const name = view.participants.find(guest=>guest.id === p.participant_id)?.name;
        const own = p.participant_id && view.me.editable_ids.includes(p.participant_id);
        const accept = admin && reviewing && canStart(plan,p.date) && !p.accepted;
        const remove = admin || (own && canEdit && !p.accepted);
        const label = p.accepted ? "Remove time" : admin ? "Dismiss" : "Withdraw";
        return <div class="spread" key={p.id}>
          <div>
            <strong>{formatRun(p.date,plan.length_days > 1 ? addDays(p.date,plan.length_days-1) : null,true)} · {p.time}</strong>
            <div class="small muted">{name && name+" · "}{p.accepted ? "Added to calendar" : p.date <= plan.today ? "Expired" : "Suggested"} · {plan.tz}</div>
          </div>
          <div class="row">
            {accept && <button class="btn small" disabled={saving} onClick={()=>change(p.id,true,"Added to the calendar for voting")}>Add to calendar</button>}
            {remove && <button class="btn small ghost" disabled={saving} onClick={()=>change(p.id,false,p.accepted ? "Time removed. The date is still open for voting." : "Proposal removed")}>{label}</button>}
          </div>
        </div>;
      })}
    </div>}
  </section>;
}

export function ProposedStart({ view, date }: { view:PlanView; date:string }) {
  const times = (view.proposals ?? []).filter(p=>p.date === date && p.accepted).map(p=>p.time);
  return times.length ? <strong class="approvedStart">Start time · {times.join(" or ")} ({view.plan.tz})</strong> : null;
}
