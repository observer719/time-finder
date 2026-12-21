import { useRef, useState } from "preact/hooks";
import { PREVIEW_VERSION } from "@timefinder/shared";
import { href } from "../lib/api";
import { Badge, Friend, GuestPucks, ReplyCounts, ReplyKey, totals, votes } from "./DemoPuck";
import { ArrowRight, CalendarCheck, Car, Check, ShieldCheck } from "./icons";
import type { forecast, Live } from "./demo";
import { AnswerPicker, MultiSelect, useSelection } from "../components/Availability";
import type { State } from "../lib/types";
import "./demo.css";

const outings: Record<string, [string, string, string]> = {
  "Beach day": ["beach", "Beach umbrella", "Sunscreen"],
  "Park picnic": ["sun", "Picnic blanket", "Fruit salad"],
  "Weekend BBQ": ["bbq", "Bread rolls", "Veggie skewers"],
  "Games night": ["games", "Card games", "Popcorn"],
  "Birthday lunch": ["birthday", "Candles", "Birthday cake"],
};
const lifts = [
  { driver: "Alex", id: 1, from: "Central Station", seats: 2 },
  { driver: "Maya", id: 6, from: "Town Hall", seats: 1 },
];
const dayLabel = (date: string) => new Date(date + "T12:00:00").toLocaleDateString("en-GB", {
  weekday: "short", month: "short", day: "numeric",
});

export function Demo({ example, live }: { example: ReturnType<typeof forecast>; live: Live }) {
  const [tab, select] = useState(0);
  const [answers, vote] = useState<Record<string, State | null>>({});
  const selection = useSelection();
  const picker = useRef<HTMLDialogElement>(null);
  const [picking, setPicking] = useState<string[]>([]);
  const openPicker = (dates: string[]) => {
    setPicking(dates);
    picker.current?.showModal();
  };
  const apply = (answer: State | null) => {
    const next = { ...answers };
    for (const date of picking) next[date] = answer;
    vote(next);
    picker.current?.close();
    selection.reset();
  };
  const [claimed, bring] = useState<string[]>([]);
  const [ride, join] = useState<number | null>(null);
  const [puck, pick] = useState(0);
  const [art, first, second] = outings[example.title];
  const options = ["★", "♥", "✿", "☀"];
  const colours = [5, 2, 1, 4];
  const myPuck = (state?: State) => <Badge state={state} text={options[puck]} colour={colours[puck]} name="You" />;
  const count = (d: Live["entries"][number]) => d.free.length + Number(answers[d.date] === "free");
  const best = live.entries.reduce((top, d) => count(d) > count(top) ? d : top,
    live.entries.find(d => d.date === live.best)!);
  const availability = (Object.keys(votes) as State[]).map(state => {
    const n = Object.values(answers).filter(answer => answer === state).length;
    return n ? votes[state] + " on " + n + (n === 1 ? " day" : " days") : "";
  }).filter(Boolean);
  const summary = [
    availability.join(" · ") || "No dates answered yet",
    claimed.length ? claimed.join(", ") : "Nothing to bring yet",
    ride === null ? "No lift chosen" : "Riding with " + lifts[ride].driver,
  ];
  const tabs = ["Dates", "Bring list", "Carpool"];
  const reset = () => { selection.reset(); vote({}); bring([]); join(null); pick(0); select(0); };

  return <div class="demoLayout">
    <div class="demoMain">
      <div class="demoNav" role="group" aria-label="Explore the demo">
        {tabs.map((label, i) => <button key={label} aria-pressed={tab === i} onClick={() => { selection.reset(); select(i); }}>
          {i === 0 ? <CalendarCheck /> : i === 1 ? <Check /> : <Car />}{label}
        </button>)}
      </div>
      {tab === 0 ? <>
        <div class="demoPicker" role="group" aria-label="Choose your puck">
          <b>Your puck</b>
          {options.map((symbol, i) => <button key={symbol} aria-label={["Star", "Heart", "Flower", "Sun"][i]}
            aria-pressed={puck === i} onClick={() => pick(i)}>
            <Badge text={symbol} colour={colours[i]} />
          </button>)}
        </div>
        <div class="demoTools">
          <MultiSelect selection={selection} onPick={() => openPicker(selection.selected)} />
          {!selection.multi && <p>Pick a day to respond.</p>}
        </div>
        <dialog ref={picker} class="demoAnswer" aria-label="Set availability"
          onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
          <div>
            <h3>{picking.length === 1 ? dayLabel(picking[0]) : picking.length + " dates selected"}</h3>
            <AnswerPicker labels={votes} value={picking.length === 1 ? answers[picking[0]] ?? null : undefined} onChoose={apply} />
            <button onClick={() => picker.current?.close()}>Cancel</button>
          </div>
        </dialog>
        <ReplyKey />
        <div class="demoDays">
          {live.entries.map(d => {
            const answer = answers[d.date];
            const counts = totals(d, answer);
            const selected = selection.multi && selection.selected.includes(d.date);
            return <button key={d.date} data-vote={answer ?? "none"} aria-pressed={selection.multi ? selected : undefined} data-top={d.date === best.date}
              aria-label={dayLabel(d.date) + " · " + counts.free + " free · " + counts.maybe + " tentative · " + counts.busy + " can’t make it · " + (answer ? votes[answer] : "Tap to vote")}
              onClick={() => selection.multi ? selection.toggle(d.date) : openPicker([d.date])}>
              <b>{dayLabel(d.date)}</b>
              <span class="demoVote">{selection.multi ? (selected ? "✓" : "+") : answer ? myPuck(answer) : "+"}</span>
              <GuestPucks day={d} />
              <ReplyCounts counts={counts} />
            </button>;
          })}
        </div>
      </> : tab === 1 ? <>
        <h3>What can you bring?</h3>
        <p>Claim an item for the group. Tap it again to put it back.</p>
        <div class="demoItems">
          {[first, second, "Cold drinks", "Two bags of ice"].map((name,i) => {
            const yours = claimed.includes(name);
            return i === 3 ? <div key={name}><Friend id={3}/><strong>{name}</strong><small>Sam’s got it</small></div>
              : <button key={name} aria-pressed={yours} onClick={() => bring(yours ? claimed.filter(x => x !== name) : [...claimed, name])}>
                {yours ? myPuck() : <span class="demoEmpty">+</span>}<strong>{name}</strong><small>{yours ? "I’ve got it ✓" : "I’ll bring it"}</small>
              </button>;
          })}
        </div>
        <p class="demoAside">“I’ll be the guy standing there with two bags of ice.”<br/> — Sam</p>
      </> : <>
        <h3>Need a lift?</h3>
        <p>Choose a pickup for {example.place}. You can change cars or give your seat back.</p>
        <div class="demoItems">
          {lifts.map(({driver, id, from, seats}, i) => {
            const left = seats - Number(ride === i);
            return <button key={driver} aria-pressed={ride === i} onClick={() => join(ride === i ? null : i)}>
              <Friend id={id} />
              <strong>{driver} · {from}<small>{left ? left + (left === 1 ? " seat left" : " seats left") : "Full"}</small></strong>
              <small>{ride === i ? "Leave car" : ride === null ? "Join car" : "Switch car"}</small>
            </button>;
          })}
        </div>
        {ride !== null && <div class="demoRoute"><Car />{lifts[ride].from} <ArrowRight /> {example.place}</div>}
      </>}
    </div>
    <aside class="demoRecap">
      <img src={href("/assets/preview-" + art + "-" + PREVIEW_VERSION + ".png")} alt="" width="1200" height="630" />
      <div class="demoResult" aria-live="polite"><CalendarCheck /><span>Most free<b>{dayLabel(best.date)} · {count(best)} free</b></span></div>
      <div class="demoSummary" aria-live="polite">
        <h3>Your plan</h3>
        {summary.map((line, i) => <span key={i}>{i === 0 ? <CalendarCheck/> : i === 1 ? <Check/> : <Car/>}{line}</span>)}
      </div>
      <a class="primary" href={href("/account")}>Start a free plan <ArrowRight/></a>
    </aside>
    <div class="demoFoot"><ShieldCheck/>Nothing is saved when you close this demo.<button onClick={reset}>Reset demo</button></div>
  </div>;
}
