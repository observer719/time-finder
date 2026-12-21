import { useState } from "preact/hooks";
import { STICKER_COLOURS, STICKER_COLOUR_NAMES, STICKER_SHAPES, initialsFor, isSingleEmoji, graphemes } from "@timefinder/shared";
import { Sticker } from "./Sticker";
import type { Person, StickerT } from "../lib/types";

const EMOJI = ["🦙", "🏖️", "🌞", "🍉", "🐨", "🦘", "🌊", "🍕", "🎸", "⚽", "🐶", "🌈"];

export function StickerPicker({ person, onSave, saving }: { person: Pick<Person, "id" | "name" | "sticker">; onSave: (s: StickerT) => void; saving?: boolean }) {
  const [st, setSt] = useState<StickerT>(person.sticker);
  const [text, setText] = useState(person.sticker.kind === "text" ? person.sticker.value : "");
  const preview = { ...person, sticker: st };
  const textOk = graphemes(text.trim()).length >= 1 && graphemes(text.trim()).length <= 2 && !/\p{Extended_Pictographic}/u.test(text);
  return (
    <div class="stack">
      <div class="row"><Sticker p={preview} size="lg" tilt={false} /> <span class="muted">This is you on the calendar</span></div>
      <fieldset style="border:0;padding:0;margin:0">
        <legend class="small" style="font-weight:800">Colour</legend>
        <div class="swatches" style="margin-top:6px">
          {STICKER_COLOUR_NAMES.map((c) => (
            <button key={c} type="button" class="swatch" aria-pressed={st.colour === c} aria-label={c} style={{ background: STICKER_COLOURS[c][0] }} onClick={() => setSt({ ...st, colour: c })} />
          ))}
        </div>
      </fieldset>
      <fieldset style="border:0;padding:0;margin:0">
        <legend class="small" style="font-weight:800">Shape</legend>
        <div class="swatches" style="margin-top:6px">
          {STICKER_SHAPES.map((sh) => (
            <button key={sh} type="button" class={`swatch shape sticker shape-${sh}`} aria-pressed={st.shape === sh} aria-label={sh} style={{ background: STICKER_COLOURS[(st.colour as keyof typeof STICKER_COLOURS) ?? "slate"]?.[0] }} onClick={() => setSt({ ...st, shape: sh })} />
          ))}
        </div>
      </fieldset>
      <div>
        <div class="small" style="font-weight:800">Use</div>
        <div class="row" style="margin-top:6px">
          <button type="button" class={`btn small ${st.kind === "initials" ? "soft" : ""}`} onClick={() => { setText(""); setSt({ ...st, kind: "initials", value: initialsFor(person.name) }); }}>My initials</button>
          {EMOJI.map((e) => (
            <button key={e} type="button" class={`icon-btn ${st.kind === "emoji" && st.value === e ? "soft" : ""}`} aria-label={`Emoji ${e}`} aria-pressed={st.kind === "emoji" && st.value === e} onClick={() => { setText(""); setSt({ ...st, kind: "emoji", value: e }); }}>{e}</button>
          ))}
        </div>
      </div>
      <label class="field">
        <span>Or type 1–2 characters, or paste any emoji</span>
        <input
          value={text}
          maxLength={16}
          onInput={(e) => {
            const v = (e.target as HTMLInputElement).value;
            setText(v);
            const t = v.trim();
            if (!t) setSt({ ...st, kind: "initials", value: initialsFor(person.name) });
            else if (isSingleEmoji(t)) setSt({ ...st, kind: "emoji", value: t });
            else if (t && graphemes(t).length <= 2) setSt({ ...st, kind: "text", value: t });
          }}
        />
      </label>
      {text && !textOk && !isSingleEmoji(text.trim()) && <p class="error small">Keep it to one or two characters, or a single emoji.</p>}
      <button class="btn primary block" disabled={saving || (!!text && !textOk && !isSingleEmoji(text.trim()))} onClick={() => onSave(st)}>Save my sticker</button>
    </div>
  );
}
