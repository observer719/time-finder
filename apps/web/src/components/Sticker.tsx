import { STICKER_COLOURS, tiltFor, type StickerColour } from "@timefinder/shared";
import type { Person, State } from "../lib/types";

const STATE_WORD: Record<State, string> = { free: "free", maybe: "maybe", busy: "busy" };

export function Sticker({ p, state, size, me, tilt = true }: { p: Pick<Person, "id" | "name" | "sticker">; state?: State; size?: "sm" | "lg"; me?: boolean; tilt?: boolean }) {
  const [fill, ink] = STICKER_COLOURS[(p.sticker.colour as StickerColour) in STICKER_COLOURS ? (p.sticker.colour as StickerColour) : "slate"];
  const deg = tilt ? tiltFor(p.id) : 0;
  const cls = ["sticker", `shape-${p.sticker.shape ?? "circle"}`, size ?? "", state ?? "", p.sticker.kind === "emoji" ? "emoji" : "", me ? "me" : ""].join(" ");
  const label = state ? `${p.name}, ${STATE_WORD[state]}` : p.name;
  return (
    <span class={cls} style={{ background: fill, color: ink, transform: `rotate(${deg}deg)`, "--tilt": `${deg}deg` } as any} role="img" aria-label={label} title={label}>
      <span aria-hidden="true">{p.sticker.value}</span>
    </span>
  );
}

export function StickerStack({ people, max = 4, state }: { people: Pick<Person, "id" | "name" | "sticker">[]; max?: number; state?: State }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <span class="stack-stickers">
      {shown.map((p) => <Sticker key={p.id} p={p} size="sm" state={state} />)}
      {extra > 0 && <span class="chip" aria-label={`and ${extra} more`}>+{extra}</span>}
    </span>
  );
}
