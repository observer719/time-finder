// Loaded only when /tiles/basemap.pmtiles exists on the server, so the map never calls third parties.
// basemap.pmtiles is the whole world at low zoom; sydney.pmtiles (optional) adds street detail on top.
import { useMapTheme } from "./Brand";
import { useEffect, useRef } from "preact/hooks";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Bubble, Carpool } from "../lib/types";
import { mapColours, mapReady, mapStyle, token } from "./map-style";

export function TileMap({ bubbles, dest, lit, full, onPick, unit = ["person", "people"], maxZoom = 12 }: { bubbles: Bubble[]; dest: Carpool["map"]["destination"]; lit: string[] | null; full: boolean; onPick: (postcode: string) => void; unit?: [string, string]; maxZoom?: number }) {
  const theme = useMapTheme();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pins = useRef(new Map<string, HTMLElement>());
  const current = useRef(lit);
  current.current = lit;
  /** Light up the chosen postcodes and their lines, and fade the rest. */
  const light = () => {
    const on = current.current;
    pins.current.forEach((pin, code) => { pin.setAttribute("aria-pressed", String(!!on?.includes(code))); pin.classList.toggle("dim", !!on && !on.includes(code)); });
    if (mapRef.current?.getLayer("lines")) mapRef.current.setPaintProperty("lines", "line-opacity", on ? ["case", ["in", ["get", "pc"], ["literal", on]], 1, 0.2] : 1);
  };
  const fit = (m: maplibregl.Map) => {
    const pts: [number, number][] = [...bubbles.map((b) => [b.lon, b.lat] as [number, number]), ...(dest ? [[dest.lon, dest.lat] as [number, number]] : [])];
    if (pts.length < 2) return;
    const tall = m.getContainer().clientHeight;
    m.fitBounds(pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0])), { padding: tall < 220 ? { top: 24, bottom: 48, left: 30, right: 30 } : 50, animate: false, maxZoom });
  };
  useEffect(() => {
    const box = el.current;
    if (!box) return;
    const c = mapColours();
    let map: maplibregl.Map | undefined;
    let markers: maplibregl.Marker[] = [];
    let live = true;
    const start = (detail: boolean) => {
      const m = new maplibregl.Map({
        container: box,
        attributionControl: false,
        style: mapStyle(c, detail),
        center: dest ? [dest.lon, dest.lat] : [151.2, -33.87],
        zoom: Math.min(9, maxZoom),
        maxZoom: 16,
        dragRotate: false,
        cooperativeGestures: true,
      });
      fit(m);
      m.on("load", () => {
        if (dest) {
          m.addSource("lines", { type: "geojson", data: { type: "FeatureCollection", features: bubbles.map((b) => ({ type: "Feature", properties: { pc: b.postcode }, geometry: { type: "LineString", coordinates: [[b.lon, b.lat], [dest.lon, dest.lat]] } })) } });
          m.addLayer({ id: "lines", type: "line", source: "lines", paint: { "line-color": c.accent, "line-width": 2, "line-dasharray": [3, 3] } });
          light();
        }
      });
      markers = bubbles.map((b) => {
        const pin = document.createElement("button");
        pin.className = "mapbubble";
        pin.textContent = `×${b.count}`;
        pin.setAttribute("aria-label", `${[b.postcode, b.locality].filter(Boolean).join(" ")}: ${b.count} ${b.count === 1 ? unit[0] : unit[1]}`);
        pin.addEventListener("click", () => onPick(b.postcode));
        pins.current.set(b.postcode, pin);
        return new maplibregl.Marker({ element: pin }).setLngLat([b.lon, b.lat]).addTo(m);
      });
      if (dest) markers.push(new maplibregl.Marker({ color: token("--btn", "#6341e1") }).setLngLat([dest.lon, dest.lat]).addTo(m));
      map = m;
      mapRef.current = m;
      light();
    };
    mapReady().then((detail) => { if (live) start(detail); });
    return () => { live = false; markers.forEach((x) => x.remove()); map?.remove(); mapRef.current = null; pins.current.clear(); };
  }, [theme, JSON.stringify(bubbles), JSON.stringify(dest)]);
  useEffect(light, [lit?.join()]);
  // Full screen: one finger moves the map, and everyone fits the new size.
  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    if (full) m.cooperativeGestures.disable(); else m.cooperativeGestures.enable();
    m.resize();
    fit(m);
  }, [full]);
  return <div ref={el} style="position:absolute;inset:0;z-index:0" />;
}
