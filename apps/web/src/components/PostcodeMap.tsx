import { useEffect, useRef, useState } from "preact/hooks";
import { Sticker } from "./Sticker";
import { api, ApiErr, href } from "../lib/api";
import { describeDistance } from "@timefinder/shared";
import type { Bubble, Carpool, Person } from "../lib/types";

const narrow = () => typeof window !== "undefined" && window.innerWidth < 600;

/** Plain projected map: bubbles at postcode centres, a pin on the place, dashed lines. Used when no tiles are installed. */
function OutlineMap({ bubbles, dest, lit, onPick }: { bubbles: Bubble[]; dest: Carpool["map"]["destination"]; lit: string[] | null; onPick: (postcode: string) => void }) {
  const W = narrow() ? 360 : 640, H = 300, PAD = 44;
  const pts = [...bubbles.map((b) => [b.lon, b.lat]), ...(dest ? [[dest.lon, dest.lat]] : [])];
  if (!pts.length) return <p class="muted small" style="padding:16px">Nobody's on the map yet.</p>;
  const meanLat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const k = Math.cos((meanLat * Math.PI) / 180);
  const xs = pts.map((p) => p[0] * k), ys = pts.map((p) => -p[1]);
  let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(x1 - x0, (y1 - y0) * (W / H), 0.05);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  x0 = cx - span / 2; x1 = cx + span / 2;
  const spanY = span * (H / W);
  y0 = cy - spanY / 2; y1 = cy + spanY / 2;
  const px = (lon: number) => PAD + ((lon * k - x0) / (x1 - x0)) * (W - 2 * PAD);
  const py = (lat: number) => PAD + ((-lat - y0) / (y1 - y0)) * (H - 2 * PAD);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Map of where people are coming from">
      {dest && bubbles.map((b) => <line key={`l${b.postcode}`} x1={px(b.lon)} y1={py(b.lat)} x2={px(dest.lon)} y2={py(dest.lat)} stroke="var(--accent)" stroke-width="2" stroke-dasharray="6 6" opacity={lit && !lit.includes(b.postcode) ? 0.2 : 0.8} />)}
      {bubbles.map((b) => {
        const r = 16 + Math.sqrt(b.count) * 6, on = !!lit?.includes(b.postcode), dim = !!lit && !on;
        return (
          <g key={b.postcode} class={`bubble-btn${dim ? " dim" : ""}`} role="button" tabIndex={0} aria-pressed={on} aria-label={`${b.postcode} ${b.locality}: ${b.count} ${b.count === 1 ? "person" : "people"}`}
            onClick={() => onPick(b.postcode)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPick(b.postcode)}>
            <circle cx={px(b.lon)} cy={py(b.lat)} r={r} fill={dim ? "var(--card)" : "var(--bubble)"} stroke={dim ? "var(--line-2)" : "var(--accent)"} stroke-width={on ? 5 : 2} />
            <text x={px(b.lon)} y={py(b.lat) + 5} text-anchor="middle" font-weight="800" font-size="15" fill="var(--ink)">×{b.count}</text>
            <text x={px(b.lon) + r + 4} y={py(b.lat) - r + 8} font-size="13" fill="currentColor">{b.postcode}</text>
          </g>
        );
      })}
      {dest && (
        <g aria-label={dest.label}>
          <path d={`M${px(dest.lon)} ${py(dest.lat)} l-9 -16 a10 10 0 1 1 18 0 z`} fill="var(--btn)" stroke="#fff" stroke-width="2" />
          <text x={px(dest.lon)} y={py(dest.lat) - 26} text-anchor="middle" font-weight="800" font-size="14" fill="currentColor">{dest.label}</text>
        </g>
      )}
    </svg>
  );
}

interface Dist { postcode: string; locality: string; to: string; straight_km: number; road_km: number; drive_min: number }

/** "How far is it?" (A9): a postcode in, a rough distance and drive time out. Nothing is saved. */
export function HowFar({ slug, myPostcode }: { slug: string; myPostcode: string | null }) {
  const [pc, setPc] = useState(myPostcode ?? "");
  const [res, setRes] = useState<Dist | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const check = async (code: string) => {
    if (!/^\d{4}$/.test(code)) { setErr("Postcodes are 4 digits"); setRes(null); return; }
    try { setRes(await api<Dist>("GET", `/plans/${slug}/distance?postcode=${code}`)); setErr(null); }
    catch (e) { setErr((e as ApiErr).message); setRes(null); }
  };
  useEffect(() => { if (myPostcode) check(myPostcode); }, [myPostcode]);
  return (
    <form class="howfar" onSubmit={(e) => { e.preventDefault(); check(pc); }}>
      <div class="field" style="margin:0">
        <label for="howfar-pc">How far is it from you?</label>
        <div class="row" style="flex-wrap:nowrap">
          <input id="howfar-pc" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="Your postcode" value={pc} style="max-width:150px"
            onInput={(e) => setPc((e.target as HTMLInputElement).value.replace(/\D/g, ""))} aria-describedby="howfar-out" />
          <button class="btn small primary">Check</button>
        </div>
      </div>
      <p id="howfar-out" class="small" aria-live="polite" style="margin:6px 0 0">
        {err ? <span class="error">{err}</span> : res ? <>From <strong>{res.postcode} {res.locality}</strong> to {res.to}: <strong>{describeDistance(res)}</strong> ({res.straight_km} km as the crow flies). Just a rough guide.</> : "Only used to work out the distance, never saved."}
      </p>
    </form>
  );
}

/**
 * The map half of the Getting there card. What's selected lives in the card, shared with the list.
 * On phones it's a short strip that opens full screen: same element, so the map isn't loaded twice.
 */
export function PostcodeMap({ carpool, people, showPeople, picked: pc, lit, onPick }: { carpool: Carpool; people: Map<string, Person>; showPeople: boolean; picked: string | null; lit: string[] | null; onPick: (postcode: string) => void }) {
  const [Tiles, setTiles] = useState<any>(null);
  const [full, setFull] = useState(false);
  const box = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null), closer = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let live = true;
    fetch(href("/tiles/basemap.pmtiles"), { method: "HEAD" })
      .then((r) => (r.ok && live ? import("./TileMap").then((m) => live && setTiles(() => m.TileMap)) : null))
      .catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!full) return;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closer.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setFull(false);
      if (e.key !== "Tab" || !box.current) return;
      const stops = [...box.current.querySelectorAll<HTMLElement>("button, a[href], canvas[tabindex], [role=button]")].filter((x) => x.getClientRects().length);
      const first = stops[0], last = stops[stops.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = scroll; opener.current?.focus(); };
  }, [full]);
  const { bubbles, destination } = carpool.map;
  const picked = bubbles.find((b) => b.postcode === pc);
  return (
    <div class={`getting-map ${full ? "full-map" : ""}`} ref={box} {...(full ? { role: "dialog", "aria-modal": "true", "aria-label": "Map" } : {})}>
      {full && <button class="btn small map-close" ref={closer} onClick={() => setFull(false)}>✕ Close map</button>}
      <div class="map" role="group" aria-label="Who's coming from where">
        {Tiles ? <Tiles bubbles={bubbles} dest={destination} lit={lit} full={full} onPick={onPick} /> : <OutlineMap bubbles={bubbles} dest={destination} lit={lit} onPick={onPick} />}
        {Tiles && <span class="credit">© OpenStreetMap contributors · Protomaps</span>}
        <div class="picked" aria-live="polite">
          {picked && (
            <div class="row">
              <strong class="small">{picked.postcode} {picked.locality}{picked.distance ? ` (${describeDistance(picked.distance)})` : ""}</strong>
              {showPeople && picked.people ? (
                picked.people.map((x) => { const p = people.get(x.id); return p ? <span class="row" style="gap:4px" key={x.id}><Sticker p={p} size="sm" /> <span class="small">{x.ride === "driving" ? "driving" : "needs a lift"}</span></span> : null; })
              ) : (
                <span class="small">{picked.driving} driving, {picked.need_lift} need a lift</span>
              )}
            </div>
          )}
        </div>
        {!full && <button class="map-open" ref={opener} aria-label="Open the map full screen" onClick={() => setFull(true)}><span>⤢ Expand</span></button>}
      </div>
      <p class="small muted map-note">Postcodes only, never addresses. Place names: <a href="https://www.geonames.org" target="_blank" rel="noopener noreferrer">GeoNames</a> (CC BY 4.0). <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer">IP geolocation by DB-IP</a>.</p>
    </div>
  );
}
