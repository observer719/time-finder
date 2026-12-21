import { useMapTheme } from "./Brand";
import { useEffect, useRef } from "preact/hooks";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { mapColours, mapReady, mapStyle, token } from "./map-style";
import type { Point } from "./PlaceField";

const round = (n: number) => Math.round(n * 1e5) / 1e5;

/** A map with one pin: drag it, tap the map, or use the arrow keys on it. */
export function PinMap({ pin, start, onMove }: { pin: Point | null; start: Point | null; onMove: (p: Point) => void }) {
  const theme = useMapTheme();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const mine = useRef("");
  const move = useRef(onMove);
  move.current = onMove;
  const latest = useRef(pin);
  latest.current = pin;

  const send = (at: maplibregl.LngLat) => {
    const w = at.wrap(), p = { lat: round(w.lat), lon: round(w.lng) };
    mine.current = `${p.lat},${p.lon}`;
    move.current(p);
  };
  const show = () => {
    const m = mapRef.current, p = latest.current;
    if (!m) return;
    if (!p) { marker.current?.remove(); marker.current = null; return; }
    if (!marker.current) {
      const k = new maplibregl.Marker({ color: token("--btn", "#6341e1"), draggable: true }).setLngLat([p.lon, p.lat]).addTo(m);
      const pinEl = k.getElement();
      pinEl.tabIndex = 0;
      pinEl.setAttribute("role", "button");
      pinEl.setAttribute("aria-label", "Pin for the plan's place. Drag it, or use the arrow keys, to move it.");
      pinEl.addEventListener("keydown", (e) => {
        const step = ({ ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] } as Record<string, [number, number]>)[e.key];
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        const at = m.project(k.getLngLat());
        send(m.unproject([at.x + step[0], at.y + step[1]]));
      });
      k.on("dragend", () => send(k.getLngLat()));
      marker.current = k;
    }
    marker.current.setLngLat([p.lon, p.lat]);
    // Follow a newly searched place, but stay still when the person moved the pin themselves.
    if (mine.current !== `${p.lat},${p.lon}`) m.jumpTo({ center: [p.lon, p.lat], zoom: Math.max(m.getZoom(), 12) });
  };

  useEffect(() => {
    let live = true;
    mapReady().then((detail) => {
      if (!live || !el.current) return;
      const at = latest.current ?? start;
      const m = new maplibregl.Map({
        container: el.current, attributionControl: false, style: mapStyle(mapColours(), detail),
        center: at ? [at.lon, at.lat] : [134, -26], zoom: at ? 12 : 2, maxZoom: 16, dragRotate: false, cooperativeGestures: true,
      });
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      m.on("click", (e) => { if (!marker.current?.getElement().contains(e.originalEvent.target as Node)) send(e.lngLat); });
      mapRef.current = m;
      show();
    });
    return () => { live = false; mapRef.current?.remove(); mapRef.current = null; marker.current = null; };
  }, [theme]);
  useEffect(show, [pin?.lat, pin?.lon]);
  return <div ref={el} style="position:absolute;inset:0" />;
}
