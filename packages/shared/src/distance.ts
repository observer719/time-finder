/** Distance estimates between postcode centres (AMENDMENTS A9). Rough by design: no routing service. */

const R_KM = 6371;
/** Typical ratio of road distance to straight-line distance around Sydney and regional NSW. */
export const ROAD_FACTOR = 1.3;

export function straightKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface DistanceEstimate { straight_km: number; road_km: number; drive_min: number }

/**
 * Straight line, a road estimate, and a drive time. Average speed rises with distance
 * (suburban streets to highway), plus a few minutes to park. Times round to 5 minutes.
 */
export function estimateDistance(a: { lat: number; lon: number }, b: { lat: number; lon: number }): DistanceEstimate {
  const straight = straightKm(a, b);
  const road = straight * ROAD_FACTOR;
  const kmh = road < 10 ? 30 : road < 40 ? 45 : road < 120 ? 65 : 85;
  const mins = road < 0.5 ? 0 : (road / kmh) * 60 + 5;
  return {
    straight_km: Math.round(straight * 10) / 10,
    road_km: road < 10 ? Math.round(road * 10) / 10 : Math.round(road),
    drive_min: Math.max(mins ? 5 : 0, Math.round(mins / 5) * 5),
  };
}

/** "about 25 km, roughly 35 min drive" (Australian English). */
export function describeDistance(e: DistanceEstimate): string {
  if (e.road_km < 0.5) return "right there";
  const t = e.drive_min >= 60 ? `${Math.floor(e.drive_min / 60)} h${e.drive_min % 60 ? ` ${e.drive_min % 60} min` : ""}` : `${e.drive_min} min`;
  return `about ${e.road_km} km, roughly ${t} drive`;
}
