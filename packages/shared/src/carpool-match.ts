import { straightKm } from "./distance";

type Pt = { lat: number; lon: number };
export type MatchDriver = { id: string; at: Pt | null; seats_left: number };
export type MatchRider = { id: string; at: Pt | null };
export type RideSuggestion = { rider_id: string; options: { driver_id: string; km_from_rider: number; detour_km: number | null }[] };

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Nearest-driver suggestions (A25). For each rider still without a seat, rank drivers with a free seat
 * by the extra distance picking them up adds (driver → rider → place, minus driver → place), or by
 * straight distance when the plan has no place. Straight-line km between postcode centres, so it's a hint, not a route.
 */
export function suggestRides(riders: MatchRider[], drivers: MatchDriver[], dest: Pt | null, perRider = 3): RideSuggestion[] {
  const open = drivers.filter((d) => d.at && d.seats_left > 0);
  return riders
    .filter((r) => r.at)
    .map((r) => {
      const options = open
        .map((d) => {
          const near = straightKm(d.at!, r.at!);
          const detour = dest ? near + straightKm(r.at!, dest) - straightKm(d.at!, dest) : null;
          return { driver_id: d.id, km_from_rider: round1(near), detour_km: detour === null ? null : round1(Math.max(0, detour)) };
        })
        .sort((a, b) => (a.detour_km ?? a.km_from_rider) - (b.detour_km ?? b.km_from_rider) || a.km_from_rider - b.km_from_rider)
        .slice(0, perRider);
      return { rider_id: r.id, options };
    })
    .filter((s) => s.options.length > 0);
}
