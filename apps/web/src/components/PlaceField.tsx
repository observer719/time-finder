import { useEffect, useState } from "preact/hooks";
import { LIMITS, type PlaceResult } from "@timefinder/shared";
import { api, href } from "../lib/api";

export interface Point { lat: number; lon: number }
/** What changed. pin is left out when it should stay as it is. */
export interface PlaceChange { location_name?: string; location_address?: string; pin?: Point | null }

const area = (r: PlaceResult) => [r.admin1, r.country].filter(Boolean).join(", ");

/** The plan's place: search for it or type anything, then fine-tune the pin (A31). Organisers only. */
export function PlaceField({ name, address, pin, guess = null, optional = false, onChange }: { name: string; address: string; pin: Point | null; guess?: Point | null; optional?: boolean; onChange: (c: PlaceChange) => void }) {
  const [query, setQuery] = useState<string | null>(null);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [none, setNone] = useState(false);
  const [at, setAt] = useState(-1);
  const [edited, setEdited] = useState(false);
  const [wantMap, setWantMap] = useState(false);
  const close = () => { setQuery(null); setResults([]); setNone(false); setAt(-1); };

  useEffect(() => {
    const q = query?.trim() ?? "";
    if (q.length < 2) { setResults([]); setNone(false); setAt(-1); return; }
    let live = true;
    const t = setTimeout(() => {
      // Without search data the field still works as plain text.
      api<PlaceResult[]>("GET", `/places/search?limit=6&q=${encodeURIComponent(q)}`)
        .then((r) => { if (live) { setResults(r); setNone(!r.length); setAt(-1); } })
        .catch(() => { if (live) { setResults([]); setNone(false); } });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [query]);

  const pick = (r: PlaceResult) => {
    onChange({ location_name: r.name.slice(0, LIMITS.location), location_address: area(r).slice(0, LIMITS.location), pin: { lat: r.lat, lon: r.lon } });
    setEdited(true);
    close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!results.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((x) => (x + (e.key === "ArrowDown" ? 1 : x < 0 ? 0 : -1) + results.length) % results.length); }
    else if (e.key === "Enter" && at >= 0) { e.preventDefault(); pick(results[at]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  };
  const shown = pin ?? (edited ? null : guess);
  const open = results.length > 0;
  return (
    <div class="placefield stack">
      <div class="field">
        <label for="place-name">Place{optional ? " (optional)" : ""}</label>
        <input id="place-name" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls="place-results" aria-activedescendant={at >= 0 ? `place-${at}` : undefined} autoComplete="off" maxLength={LIMITS.location} value={name} placeholder="Search, or type your own"
          onInput={(e) => { const v = (e.target as HTMLInputElement).value; onChange({ location_name: v, pin: null }); setEdited(true); setQuery(v); }} onKeyDown={onKey} onBlur={close} />
        <ul id="place-results" class="results" role="listbox" aria-label="Places found" hidden={!open}>
          {results.map((r, i) => (
            <li key={r.id} id={`place-${i}`} role="option" aria-selected={at === i} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)}><strong>{r.name}</strong><span class="small muted">{[r.kind, area(r)].filter(Boolean).join(" · ")}</span></li>
          ))}
        </ul>
        <p class="small muted" role="status" style="margin:4px 0 0">{open ? `${results.length} ${results.length === 1 ? "place" : "places"} found.` : none ? "No match. You can keep what you typed and put a pin on the map." : ""}</p>
      </div>
      <label class="field"><span>Address or suburb{optional ? " (optional)" : ""}</span><input maxLength={LIMITS.location} value={address} placeholder="Cronulla NSW 2230" onInput={(e) => { onChange({ location_address: (e.target as HTMLInputElement).value }); setEdited(true); }} /></label>
      {shown || wantMap ? (
        <div>
          <PinPreview pin={shown} start={guess} onMove={(p) => { onChange({ pin: p }); setWantMap(true); }} />
          <div class="spread">
            <p class="small muted" style="margin:6px 0">{pin ? "Drag the pin or tap the map to move it." : shown ? "Our best guess. Drag the pin or tap the map to fix it." : "Tap the map to place the pin."}</p>
            {pin && <button type="button" class="btn small ghost" onClick={() => { onChange({ pin: null }); setEdited(true); setWantMap(false); }}>Remove pin</button>}
          </div>
          <p class="small muted" style="margin:0">© OpenStreetMap contributors · Protomaps. Place names: <a href="https://www.geonames.org" target="_blank" rel="noopener noreferrer">GeoNames</a> (CC BY 4.0).</p>
        </div>
      ) : <button type="button" class="btn small" style="justify-self:start;align-self:flex-start" onClick={() => setWantMap(true)}>📍 Put a pin on the map</button>}
    </div>
  );
}

/** Loads the map only when it's needed, and only if the tiles are installed. */
function PinPreview(props: { pin: Point | null; start: Point | null; onMove: (p: Point) => void }) {
  const [Map, setMap] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(href("/tiles/basemap.pmtiles"), { method: "HEAD" }).then(async (r) => {
      if (!r.ok) throw new Error("no tiles");
      const m = await import("./PinMap");
      if (live) setMap(() => m.PinMap);
    }).catch(() => live && setMissing(true));
    return () => { live = false; };
  }, []);
  return <div class="pinmap">{Map ? <Map {...props} /> : <p class="small muted" style="padding:12px">{missing ? "The map couldn't load." : "Loading the map…"}</p>}</div>;
}
