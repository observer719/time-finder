import { useState } from "preact/hooks";
import type { State } from "../lib/types";
import "./availability.css";

export function useSelection() {
  const [multi, setMulti] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const reset = () => { setSelected([]); setMulti(false); };
  const toggle = (day: string) => setSelected(prev => prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]);
  return { multi, selected, toggle, reset, setMulti };
}

export function MultiSelect({ selection, onPick }: {
  selection: ReturnType<typeof useSelection>; onPick: () => void;
}) {
  const n = selection.selected.length;
  return <div class="multiTools">
    <label>
      <input type="checkbox" checked={selection.multi}
        onChange={e => e.currentTarget.checked ? selection.setMulti(true) : selection.reset()} />
      Multi-select
    </label>
    {selection.multi && <button class="chooseDays" type="button" disabled={!n} onClick={onPick}>
      {n ? "Set availability (" + n + ")" : "Select dates"}
    </button>}
  </div>;
}

const choices = [
  ["free", "Free", "✓"], ["maybe", "Maybe", "?"], ["busy", "Busy", "×"], [null, "Clear", "↶"],
] as const;

export function AnswerPicker({ value, onChoose, allowClear = true, labels }: {
  value?: State | null; onChoose: (s: State | null) => void; allowClear?: boolean; labels?: Record<State, string>;
}) {
  return <div class="answerPicker" role="group" aria-label="Your answer">
    {choices.map(([state, text, icon]) => (state || allowClear) && (
      <button key={text} type="button" data-answer={state ?? "clear"}
        aria-pressed={state && value !== undefined ? value === state : undefined} onClick={() => onChoose(state)}>
        <span aria-hidden="true">{icon}</span>{state && labels ? labels[state] : text}
      </button>
    ))}
  </div>;
}
