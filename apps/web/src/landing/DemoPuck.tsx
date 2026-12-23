import type { State } from "../lib/types";
import { guests, type Live } from "./demo";

export const votes = { free: "Free", maybe: "Tentative", busy: "Can’t make it" };
const symbols = { free: "✓", maybe: "?", busy: "×" };
const states = ["free", "maybe", "busy"] as const;
type Day = Live["entries"][number];

export function ReplyKey() {
  return <div class="replyKey">
    {states.map(state => <span key={state}><i class={state} aria-hidden="true">{symbols[state]}</i>{votes[state]}</span>)}
  </div>;
}

export function totals(day: Day, answer?: State | null) {
  const count = (state: State) => day[state].length + Number(answer === state);
  return { free: count("free"), maybe: count("maybe"), busy: count("busy") };
}

export function ReplyCounts({ counts }: { counts: ReturnType<typeof totals> }) {
  return <span class="replyCounts" aria-hidden="true">
    {states.map(state => <span key={state} title={votes[state]}><i class={state}>{symbols[state]}</i>{counts[state]}</span>)}
  </span>;
}

export function GuestPucks({ day, changed }: { day: Day; changed?: number }) {
  return <span class="stack guestPucks" aria-hidden="true">
    {states.flatMap(state => day[state].map(id => <Friend key={id} id={id} state={state} pop={id === changed} />))}
  </span>;
}

const palette = [
  "#ffb399",
  "#91e5c7",
  "#ffb7d6",
  "#9bcafa",
  "#cbb1ff",
  "#ffdc78",
  "#abe58b",
  "#d0d7eb",
  "#ffabac",
  "#94e1ed",
];
export function Badge({
  text,
  colour,
  name = text,
  state = "free",
  pop = false,
}: {
  text: string;
  colour: number;
  name?: string;
  state?: State;
  pop?: boolean;
}) {
  return (
    <span
      title={name + " · " + votes[state]}
      aria-label={name + " " + votes[state]}
      class={"badge puck" + colour + " " + state + (pop ? " pop" : "")}
      style={{
        background: palette[colour],
        transform: "rotate(" + (((colour * 13) % 21) - 9) + "deg)",
      }}
    >
      {text}
      {state !== "free" && <i class={state}>{symbols[state]}</i>}
    </span>
  );
}

export function Friend({ id, pop = false, state }: { id: number; pop?: boolean; state?: State }) {
  const name = guests[id];
  return <Badge text={id === 3 ? "⚽" : name.split(" ").map(word => word[0]).join("")} name={name} colour={id} state={state} pop={pop} />;
}
