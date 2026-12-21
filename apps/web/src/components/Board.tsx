import { useState } from "preact/hooks";
import { NOTE_COLOURS, formatDay, LIMITS } from "@timefinder/shared";
import { Sticker } from "./Sticker";
import type { Note, Person } from "../lib/types";

export function StickyNote({ n, people, canRemove, onRemove }: { n: Note; people: Map<string, Person>; canRemove: boolean; onRemove: () => void }) {
  const who = n.participant_id ? people.get(n.participant_id) : null;
  const tilt = ((n.id.charCodeAt(0) + n.id.charCodeAt(1)) % 5) - 2;
  return (
    <div class={`note n-${n.colour}`} style={{ transform: `rotate(${tilt * 0.6}deg)` }}>
      {n.text}
      {n.date && <span class="when">on {formatDay(n.date)}</span>}
      <span class="who">{who ? <Sticker p={who} size="sm" /> : <span class="small" style="font-family:var(--font);font-weight:800">Organiser</span>}</span>
      {canRemove && <button class="x" aria-label="Remove this note" onClick={onRemove}>✕</button>}
    </div>
  );
}

export function NoteComposer({ onAdd, date, busy }: { onAdd: (text: string, colour: string) => Promise<void> | void; date?: string | null; busy?: boolean }) {
  const [text, setText] = useState("");
  const [colour, setColour] = useState<string>(date ? "pink" : "yellow");
  return (
    <form
      class="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        await onAdd(text, colour);
        setText("");
      }}
    >
      <label class="field">
        <span>{date ? `A sticky note on ${formatDay(date)}` : "A sticky note"}</span>
        <textarea maxLength={LIMITS.stickyNote} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} placeholder={date ? "can do after 3" : "who's got an esky?"} />
      </label>
      <div class="spread">
        <div class="swatches" role="group" aria-label="Note colour">
          {NOTE_COLOURS.map((c) => <button type="button" key={c} class={`swatch n-${c}`} aria-label={c} aria-pressed={colour === c} onClick={() => setColour(c)} />)}
        </div>
        <span class="small muted">{LIMITS.stickyNote - text.length} left</span>
      </div>
      <button class="btn primary" disabled={busy || !text.trim()}>Stick it up</button>
    </form>
  );
}
