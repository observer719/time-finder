// The map's look and tiles, shared by the plan map and the organiser's pin map. Tiles come from our own server only.
import maplibregl from "maplibre-gl";
import { Protocol } from "pmtiles";
import { href } from "../lib/api";

let registered = false;

/** Map colours come from the theme (styles/theme.css), so light and dark mode match the rest of the app. */
export const token = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

export function mapColours() {
  return {
    bg: token("--map-bg", "#f1eef9"), earth: token("--map-earth", "#f8f6f0"), water: token("--map-water", "#cbdcf7"), road: token("--map-road", "#ffffff"), casing: token("--map-casing", "#ddd7ea"),
    park: token("--map-park", "#d9efcd"), label: token("--ink-2", "#615e74"), halo: token("--card", "#ffffff"), accent: token("--accent", "#5634cf"),
  };
}

export function mapStyle(c: ReturnType<typeof mapColours>, detail: boolean): maplibregl.StyleSpecification {
  if (!registered) {
    const protocol = new Protocol();
    maplibregl.addProtocol("pmtiles", protocol.tile);
    registered = true;
  }
  const layersFor = (source: string): maplibregl.LayerSpecification[] => [
    { id: `${source}-earth`, type: "fill", source, "source-layer": "earth", paint: { "fill-color": c.earth } },
    { id: `${source}-park`, type: "fill", source, "source-layer": "landuse", filter: ["in", "kind", "park", "nature_reserve", "national_park", "wood", "forest"], paint: { "fill-color": c.park } },
    { id: `${source}-water`, type: "fill", source, "source-layer": "water", paint: { "fill-color": c.water } },
    { id: `${source}-streets`, type: "line", source, "source-layer": "roads", minzoom: 12, filter: ["in", "kind", "minor_road"], paint: { "line-color": c.casing, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.5, 15, 3] } },
    { id: `${source}-roads-casing`, type: "line", source, "source-layer": "roads", filter: ["in", "kind", "highway", "major_road"], layout: { "line-join": "round" }, paint: { "line-color": c.casing, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 2, 14, 7] } },
    { id: `${source}-roads`, type: "line", source, "source-layer": "roads", filter: ["in", "kind", "highway", "major_road"], layout: { "line-join": "round" }, paint: { "line-color": c.road, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1, 14, 5] } },
    // No "glyphs" URL: MapLibre draws the labels with the app's own self-hosted Nunito.
    { id: `${source}-road-names`, type: "symbol", source, "source-layer": "roads", minzoom: 13, filter: ["in", "kind", "highway", "major_road", "minor_road"], layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Nunito"], "text-size": 11 }, paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.5 } },
    { id: `${source}-places`, type: "symbol", source, "source-layer": "places", filter: ["in", "kind", "locality", "neighbourhood"], layout: { "text-field": ["get", "name"], "text-font": ["Nunito"], "text-size": ["interpolate", ["linear"], ["zoom"], 8, 12, 14, 15], "text-max-width": 8, "text-padding": 8 }, paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.5 } },
  ];
  const tiles = (file: string): maplibregl.VectorSourceSpecification => ({ type: "vector", url: `pmtiles://${location.origin}${href(`/tiles/${file}`)}` });
  const sources: Record<string, maplibregl.VectorSourceSpecification> = { base: tiles("basemap.pmtiles"), ...(detail ? { detail: tiles("sydney.pmtiles") } : {}) };
  return {
    version: 8,
    sources,
    layers: [
      { id: "bg", type: "background", paint: { "background-color": c.bg } },
      ...Object.keys(sources).flatMap(layersFor),
    ],
  };
}

/** True when the street-level Sydney tiles are installed. Waits for the label font too, so names draw properly. */
export const mapReady = () => Promise.all([
  fetch(href("/tiles/sydney.pmtiles"), { method: "HEAD" }).then((x) => x.ok, () => false),
  document.fonts.load('600 24px "Nunito"').catch(() => []),
]).then(([detail]) => detail);
