import { PlanIcon } from "./PlannerArt";
import { useState } from "preact/hooks";
import { LIMITS } from "@timefinder/shared";
import { StickerStack } from "./Sticker";
import type { Item, Person } from "../lib/types";

interface Props {
  items: Item[];
  people: Map<string, Person>;
  activeId: string | null;
  readOnly: boolean;
  editable: Set<string>;
  onPledge: (item: Item, qty: number) => void;
  onAdd: (title: string, qty: number | null) => Promise<void>;
  onRemove: (item: Item) => void;
}

function ItemRow({ it, p }: { it: Item; p: Props }) {
  const mine = p.activeId ? it.pledges.find((x) => x.participant_id === p.activeId) : undefined;
  const bringers = it.pledges.map((x) => p.people.get(x.participant_id)).filter(Boolean) as Person[];
  const canRemove = !p.readOnly && !!it.added_by && p.editable.has(it.added_by) && it.pledges.length === 0;
  const [qty, setQty] = useState(1);
  return (
    <li>
      <span class="title">{it.title}{it.qty_needed ? <span class="qty"> · {it.pledged} of {it.qty_needed}</span> : null}</span>
      {bringers.length > 0 && <StickerStack people={bringers} max={3} />}
      {it.covered ? <span class="badge ok">Covered ✓</span> : it.list === "most_wanted" ? <span class="badge need">Still needed</span> : null}
      {!p.readOnly && p.activeId && (mine ? (
        <button class="btn small soft" onClick={() => p.onPledge(it, 0)} aria-label={`Take back: ${it.title}`}>You're on it ✓ · undo</button>
      ) : !it.covered || it.qty_needed ? (
        <span class="row" style="gap:4px">
          {it.qty_needed && it.still_needed > 1 ? (
            <select aria-label={`How many ${it.title}`} value={qty} onChange={(e) => setQty(Number((e.target as HTMLSelectElement).value))} style="width:auto;min-height:36px;padding:2px 8px">
              {Array.from({ length: it.still_needed }, (_, i) => <option value={i + 1} key={i}>{i + 1}</option>)}
            </select>
          ) : null}
          <button class={`btn small ${it.list === "most_wanted" ? "soft" : ""}`} onClick={() => p.onPledge(it, it.qty_needed ? qty : 1)}>I'll bring it</button>
        </span>
      ) : null)}
      {canRemove && <button class="btn small ghost" aria-label={`Remove ${it.title}`} onClick={() => p.onRemove(it)}>✕</button>}
    </li>
  );
}

/** One list for everyone: needed (most wanted) items first, otherwise in the order they were added. */
export const neededFirst = (a: Item, b: Item) => Number(b.list === "most_wanted") - Number(a.list === "most_wanted");

export function BringLists(p: Props) {
  const items = [...p.items].sort(neededFirst);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [qty, setQty] = useState("");
  return (
      <section class="card" aria-labelledby="cb-h">
        <div class="card-head" style="flex-wrap:wrap"><h2 id="cb-h"><PlanIcon name="list" />Group Bring List</h2>{!p.readOnly && <span class="muted">{p.activeId ? "Add an item or choose what to bring." : "Join the event to add an item."}</span>}</div>
        {items.length ? <ul class="list">{items.map((it) => <ItemRow key={it.id} it={it} p={p} />)}</ul> : <p class="muted small">Nothing on the list yet.</p>}
        {!p.readOnly && p.activeId && (adding ? (
          <form
            class="stack"
            style="margin-top:8px"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!title.trim()) return;
              await p.onAdd(title, qty ? Number(qty) : null);
              setTitle(""); setQty(""); setAdding(false);
            }}
          >
            <label class="field"><span>What is it?</span><input value={title} maxLength={LIMITS.itemTitle} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} placeholder="Folding chairs" /></label>
            <label class="field"><span>How many needed? (optional)</span><input type="number" inputMode="numeric" min={1} max={99} value={qty} onInput={(e) => setQty((e.target as HTMLInputElement).value)} /></label>
            <div class="row"><button class="btn primary">Add it</button><button type="button" class="btn ghost" onClick={() => setAdding(false)}>Cancel</button></div>
          </form>
        ) : (
          <button class="add-dashed" onClick={() => setAdding(true)}>+ Add something</button>
        ))}
      </section>
  );
}
