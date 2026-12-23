import { Sticker } from "./Sticker";
import type { Day, Person } from "../lib/types";

const MAX = 30;

/** Same number every time for the same person and day, so the pile never reshuffles. */
function seed(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Everyone who's free, crowded onto the day (A22). Decoration only: hidden from screen readers, never takes a tap,
 * fixed height so nothing moves. When answers are hidden, the crowd is made of plain stickers.
 */
export function Crowd({ day, people }: { day: Day; people: Map<string, Person> }) {
  const known = (ids: string[] = []) => ids.map((id) => people.get(id)).filter(Boolean) as Person[];
  const all: { key: string; p: Person | null; maybe: boolean }[] = day.people
    ? [...known(day.people.free).map((p) => ({ key: p.id, p, maybe: false })), ...known(day.people.maybe).map((p) => ({ key: p.id, p, maybe: true }))]
    : Array.from({ length: day.free + day.maybe }, (_, i) => ({ key: `anon${i}`, p: null, maybe: i >= day.free }));
  if (!all.length) return null;
  const shown = all.slice(0, MAX);
  const extra = all.length - shown.length;
  // One to three rows, the front one longest. Each row spreads over the tile's width, so more people never make it taller.
  const n = shown.length;
  const rows = n <= 7 ? [n] : n <= 16 ? [Math.ceil(n * 0.56), Math.floor(n * 0.44)] : [Math.ceil(n * 0.4), Math.ceil(n * 0.33)];
  if (n > 16) rows.push(n - rows[0] - rows[1]);
  const size = n <= 7 ? 44 : n <= 16 ? 38 : 31;
  const spot = (i: number) => { let r = 0; while (i >= rows[r]) i -= rows[r++]; return { row: r, col: i + (rows[0] - rows[r]) / 2 }; };
  return (
    <span class={`crowd ${extra > 0 ? "over" : ""}`} aria-hidden="true" style={{ "--s": `${size}px`, "--gaps": Math.max(1, rows[0] - 1) } as any}>
      <span class="crowd-pile">
        {shown.map(({ key, p, maybe }, i) => {
          const h = seed(key + day.date), { row, col } = spot(i);
          const move = `translate(${(h % 5) - 2}px, ${-((h >>> 4) % 5)}px) rotate(${((h >>> 8) % 31) - 15}deg)`;
          return (
            <span class={`crowd-one ${maybe ? "maybe" : ""}`} key={key} style={{ "--col": col, "--row": row, transform: move, zIndex: (2 - row) * 10 + (maybe ? 0 : 1 + ((h >>> 14) % 5)) } as any}>
              <span class="crowd-pop" style={{ animationDelay: `${Math.min(i * 28, 600)}ms` }}>{p ? <Sticker p={p} state={maybe ? "maybe" : undefined} tilt={false} /> : <span class={`sticker anon ${maybe ? "maybe" : ""}`} />}</span>
            </span>
          );
        })}
      </span>
      {extra > 0 && <span class="crowd-more">+{extra}</span>}
    </span>
  );
}

/** Names for the tile's label, so screen readers get what the crowd shows. */
export function crowdLabel(day: Day, people: Map<string, Person>) {
  // The tile already announces counts. Keep long rosters in its details dialog.
  if (day.free + day.maybe > MAX) return "";
  const names = (ids: string[] = []) => ids.map((id) => people.get(id)?.name).filter(Boolean).join(", ");
  const free = names(day.people?.free), maybe = names(day.people?.maybe);
  return `${free ? `. Free: ${free}` : ""}${maybe ? `. Maybe: ${maybe}` : ""}`;
}
