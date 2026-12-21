import { PlanIcon } from "./PlannerArt";
import { useCallback, useState } from "preact/hooks";
import { HowFar, PostcodeMap } from "./PostcodeMap";
import { Sticker } from "./Sticker";
import type { Carpool as CarpoolT, Person, PlanView } from "../lib/types";

interface Props {
  slug: string;
  features: PlanView["plan"]["features"];
  /** Organisers can seat anyone from the suggestions. */
  organiser?: boolean;
  carpool: CarpoolT;
  people: Map<string, Person>;
  activeId: string | null;
  editable: Set<string>;
  readOnly: boolean;
  onHop: (driverId: string, riderId?: string) => void;
  onLeave: (driverId: string, riderId: string) => void;
  onChange: () => void;
  showPeople: boolean;
}

const away = (o: CarpoolT["suggestions"][number]["options"][number]) =>
  `${o.km_from_rider < 1 ? "nearby" : `about ${Math.round(o.km_from_rider)} km away`}${o.detour_km !== null && o.detour_km >= 1 ? `, adds about ${Math.round(o.detour_km)} km for them` : ""}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The map, then one area for each way of getting there (A25, A46). Tap a driver to light up their car's postcodes on the map, or a bubble to find
 * its people in the list. Tap again to clear.
 */
function Way({ title, count, children }: { title: string; count: number; children?: preact.ComponentChildren }) {
  const id = `way-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section class={`way ${count ? "" : "empty"}`} aria-labelledby={id}>
      <h3 id={id}>{title}{count > 0 && <span class="badge" aria-label={plural(count, "person", "people")}>{count}</span>}</h3>
      {count ? children : <span class="small muted">Nobody yet</span>}
    </section>
  );
}

/** Names when this viewer may see them, otherwise just how many. */
function Names({ ids, count, people }: { ids: string[]; count: number; people: Map<string, Person> }) {
  if (ids.length < count) return <p class="small muted" style="margin:0">{plural(count, "person", "people")}</p>;
  return <ul class="lifts">{ids.map((id) => { const x = people.get(id)!; return <li key={id}><Sticker p={x} size="sm" tilt={false} /> <span class="small">{x.name}</span></li>; })}</ul>;
}

export function CarpoolCard(p: Props) {
  const me = p.activeId ? p.people.get(p.activeId) : null;
  const mySeat = p.carpool.drivers.find((d) => p.activeId && d.riders.includes(p.activeId))?.id ?? null;
  const iDrive = me?.ride === "driving" ? p.carpool.drivers.find((d) => d.id === me.id) : undefined;
  const [offering, setOffering] = useState(false);
  const [sel, setSel] = useState<{ pc?: string; driver?: string } | null>(null);
  const pc = sel?.pc ?? null;
  const pick = useCallback((x: string) => setSel((cur) => (cur?.pc === x ? null : { pc: x })), []);
  const waiting = p.carpool.need_lift.filter((n) => !n.driver_id);
  const byPc = new Map<string, string[]>();
  for (const w of waiting) byPc.set(w.postcode ?? "?", [...(byPc.get(w.postcode ?? "?") ?? []), w.id]);

  // Your own car first, then cars with room, then full ones.
  const rank = (d: CarpoolT["drivers"][number]) => (d.id === p.activeId || d.id === mySeat ? 0 : d.seats_left > 0 ? 1 : 2);
  const drivers = [...p.carpool.drivers].sort((a, b) => rank(a) - rank(b));
  const car = drivers.find((d) => d.id === sel?.driver);
  const lit = car ? [car.postcode, ...p.carpool.need_lift.filter((n) => n.driver_id === car.id).map((n) => n.postcode)].filter((x): x is string => !!x) : pc ? [pc] : null;
  const chip = (code: string) => <button class="pc" aria-pressed={pc === code} aria-label={`Show ${code} on the map`} onClick={() => pick(code)}>{code}</button>;

  const cars = p.features.transport;
  const sum = p.carpool.summary;
  const summary = [
    sum.driving && `${sum.driving} driving`,
    sum.driving && plural(sum.seats_free, "seat free", "seats free"),
    sum.public_transport && `${sum.public_transport} on public transport`,
    sum.own_way && `${sum.own_way} making their own way`,
    sum.need_lift && plural(sum.need_lift, "needs a ride", "need a ride"),
  ].filter(Boolean).join(" · ");
  // Guests aren't told who is making their own way: the server sends those people as "not said". So for guests
  // both of those areas are counts, with no names.
  const going = [...p.people.values()].filter((x) => !x.declined);
  const ids = (ride: Person["ride"]) => going.filter((x) => x.ride === ride).map((x) => x.id);
  const unsaid = Math.max(0, ids(null).length - (sum.own_way - ids("own_way").length));
  const suggested = new Map(p.carpool.suggestions.map((x) => [x.rider_id, x]));
  const mySuggestion = !p.readOnly && p.activeId ? suggested.get(p.activeId) : undefined;
  const seatDriver = mySeat ? p.people.get(mySeat)?.name : null;
  const mine = iDrive ? `You're driving · ${plural(iDrive.seats, "seat", "seats")}` : seatDriver ? `You're riding with ${seatDriver}` : me?.ride === "need_lift" ? "You need a ride" : me?.ride === "public_transport" ? "You're on public transport" : me?.ride === "own_way" ? "You're making your own way" : "Pick how you're getting there";

  return (
    <section id="ride" tabIndex={-1} class="card getting" aria-labelledby="cp-h">
      <h2 id="cp-h"><PlanIcon name="ride" />Getting there</h2>
      {cars && <p class="summary">{summary || "No one's said how they're getting there yet."}</p>}
      {cars && !p.readOnly && p.activeId && <button class="btn small" onClick={p.onChange}>{mine}</button>}
      <div class={p.features.map && cars ? "getting-cols" : ""}>
      {p.features.map && <section class="way" aria-labelledby="way-map"><h3 id="way-map">Map</h3>
      {p.carpool.map.destination && <HowFar slug={p.slug} myPostcode={me?.postcode ?? null} />}
      <PostcodeMap carpool={p.carpool} people={p.people} showPeople={p.showPeople} picked={pc} lit={lit} onPick={pick} /></section>}
      {cars && <div class="getting-list">
      <Way title="Driving" count={drivers.length}>
      {mySuggestion && (
        <div class="suggest">
          <strong class="small">Suggested rides</strong>
          {mySuggestion.options.map((o) => { const d = p.people.get(o.driver_id); return d ? (
            <div class="spread" key={o.driver_id}><span class="small">Ride with {d.name}, {away(o)}</span><button class="btn small" aria-label={`Hop in with ${d.name}`} onClick={() => p.onHop(o.driver_id)}>Hop in</button></div>
          ) : null; })}
        </div>
      )}
      {drivers.map((d) => {
        const driver = p.people.get(d.id);
        if (!driver) return null;
        const inThis = mySeat === d.id;
        return (
          <div class={`driver ${sel?.driver === d.id || (pc && d.postcode === pc) ? "on" : ""}`} key={d.id}>
            <button class="driver-pick" aria-pressed={sel?.driver === d.id} onClick={() => setSel(sel?.driver === d.id ? null : { driver: d.id })}><Sticker p={driver} size="sm" tilt={false} /> <strong>{driver.name} drives from {d.postcode}</strong></button>
            <div class="spread" style="margin-top:6px">
              <span class="row" style="gap:4px">
                {d.riders.map((r) => { const rp = p.people.get(r); return rp ? (
                  <span class="row" style="gap:0" key={r}>
                    <Sticker p={rp} size="sm" />
                    {!p.readOnly && (p.editable.has(d.id) || p.editable.has(r)) && <button class="btn small ghost" aria-label={`Take ${rp.name} out of ${driver.name}'s car`} onClick={() => p.onLeave(d.id, r)}>✕</button>}
                  </span>) : null; })}
                <span class="muted small">{d.seats_left ? `${d.seats_left} seat${d.seats_left === 1 ? "" : "s"} left` : "Full"}</span>
              </span>
              {!p.readOnly && p.activeId && p.activeId !== d.id && me?.ride !== "driving" && (inThis ? (
                <button class="btn small soft" onClick={() => p.onLeave(d.id, p.activeId!)}>You're in ✓ · hop out</button>
              ) : d.seats_left > 0 ? (
                <button class="btn small" onClick={() => p.onHop(d.id)}>Hop in</button>
              ) : (
                <span class="badge">Full</span>
              ))}
            </div>
          </div>
        );
      })}
      </Way>
      <Way title="Need a lift" count={waiting.length}>
          {iDrive && iDrive.seats_left > 0 && !p.readOnly && <button class="btn small soft" onClick={() => setOffering(!offering)}>Offer a ride</button>}
          <ul class="lifts">
            {[...byPc.entries()].map(([code, ids]) => (
              <li key={code} class={pc === code ? "on" : ""}>
                {code === "?" ? <span class="small muted">no postcode</span> : chip(code)}
                {ids.map((id) => { const rp = p.people.get(id); return rp ? (
                  <span class="row" style="gap:2px" key={id}>
                    <Sticker p={rp} size="sm" />
                    {offering && iDrive && <button class="btn small" onClick={() => p.onHop(iDrive.id, id)}>Take {rp.name.split(" ")[0]}</button>}
                  </span>) : null; })}
              </li>
            ))}
          </ul>
          {p.organiser && waiting.map((w) => { const r = p.people.get(w.id), o = suggested.get(w.id)?.options[0], d = o && p.people.get(o.driver_id); return r && o && d ? (
            <div class="spread suggest-row" key={w.id}><span class="small">{r.name} with {d.name}, {away(o)}</span><button class="btn small" aria-label={`Put ${r.name} in ${d.name}'s car`} onClick={() => p.onHop(d.id, r.id)}>Save seat</button></div>
          ) : null; })}
      </Way>
      <Way title="Public transport" count={sum.public_transport}><Names ids={ids("public_transport")} count={sum.public_transport} people={p.people} /></Way>
      <Way title="Making their own way" count={sum.own_way}><Names ids={ids("own_way")} count={sum.own_way} people={p.people} /></Way>
      {unsaid > 0 && <Way title="Haven't said yet" count={unsaid}><Names ids={p.organiser ? ids(null) : []} count={unsaid} people={p.people} /></Way>}
      </div>}
      </div>
    </section>
  );
}

export function CarpoolPrompt({ initial, onSave, onSkip, title = "How are you getting there?" }: {
  initial?: Person | null;
  onSave: (v: { ride: "driving" | "need_lift" | "public_transport" | "own_way"; seats?: number; postcode?: string }) => Promise<void>;
  onSkip: () => void;
  title?: string;
}) {
  const [postcode, setPostcode] = useState(initial?.postcode ?? "");
  const [seats, setSeats] = useState(initial?.seats ?? 3);
  const [ask, setAsk] = useState<null | "need_lift" | "driving">(null);
  const [err, setErr] = useState<string | null>(null);
  const valid = /^\d{4}$/.test(postcode);
  const go = async (ride: "driving" | "need_lift") => {
    if (!valid) { setAsk(ride); setErr(postcode ? "Postcodes are 4 digits" : null); return; }
    try { await onSave({ ride, seats: ride === "driving" ? seats : undefined, postcode }); }
    catch (e: any) { setErr(e.message); }
  };
  return (
    <section class="prompt" aria-labelledby="pr-h">
      <div class="spread"><h2 id="pr-h">{title}</h2><span class="muted small">Totally optional</span></div>
      <div class="row" style="margin-top:10px">
        {(ask || postcode) && (
          <label class="row" style="gap:6px">
            <span class="small" style="font-weight:800">Postcode</span>
            <input inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="postal-code" style="width:6.5em" value={postcode}
              onInput={(e) => { setPostcode((e.target as HTMLInputElement).value.replace(/\D/g, "").slice(0, 4)); setErr(null); }}
              aria-describedby="pc-help" />
          </label>
        )}
        <button class={`btn ${ask === "need_lift" ? "soft" : ""}`} onClick={() => go("need_lift")}>I need to be picked up</button>
        <span class={`btn ${ask === "driving" ? "soft" : ""}`} style="gap:8px;cursor:default">
          <button class="btn ghost small" style="padding:0" onClick={() => go("driving")}>I can drive, I have</button>
          <span class="stepper">
            <button class="icon-btn" style="min-width:36px;min-height:36px" aria-label="One fewer seat" onClick={() => setSeats(Math.max(1, seats - 1))}>−</button>
            <output aria-live="polite" aria-label="seats">{seats}</output>
            <button class="icon-btn" style="min-width:36px;min-height:36px" aria-label="One more seat" onClick={() => setSeats(Math.min(7, seats + 1))}>+</button>
          </span>
          <span>seats</span>
        </span>
        <button class="btn" onClick={async () => { await onSave({ ride: "public_transport", postcode: valid ? postcode : undefined }); }}>Public transport</button>
        <button class="btn ghost" onClick={async () => { await onSave({ ride: "own_way" }); }}>Getting there on my own</button>
        <button class="btn ghost" onClick={onSkip}>Skip</button>
      </div>
      <p id="pc-help" class="small muted" style="margin:8px 0 0">{ask && !valid ? "Pop in your postcode, then tap again. Postcode only, never your address." : "Postcode only, never your address."}</p>
      {err && <p class="error small" role="alert">{err}</p>}
    </section>
  );
}
