import { eq, sql } from "drizzle-orm";
import { postcodeCentroids } from "../db/schema";
import type { Services } from "./context";
import type { PlanRow } from "./plans";

export interface Centroid { postcode: string; locality: string; state: string; lat: number; lon: number }

export function lookupPostcode(s: Services, postcode: string): Centroid | null {
  const row = s.db.select().from(postcodeCentroids).where(eq(postcodeCentroids.postcode, postcode)).get();
  if (!row) return null;
  return { ...row, locality: row.locality.split("|")[0] };
}

/**
 * Best-effort map point for the plan's location, without any geocoding service:
 * a 4-digit postcode in the address, else a locality name from the bundled postcode table.
 */
/** Where a plan is on the map: the organiser's pin if there is one, otherwise a guess from the place and address (A31). */
export function planPoint(s: Services, plan: PlanRow): Centroid | null {
  if (plan.locationLat !== null && plan.locationLon !== null)
    return { lat: plan.locationLat, lon: plan.locationLon, locality: plan.locationName ?? plan.locationAddress ?? "the meeting spot", postcode: "", state: "" };
  return plan.locationName || plan.locationAddress ? locatePlace(s, plan.locationName, plan.locationAddress) : null;
}

export function locatePlace(s: Services, name: string | null, address: string | null): Centroid | null {
  const text = `${address ?? ""} ${name ?? ""}`;
  const pc = text.match(/\b(\d{4})\b/);
  if (pc) {
    const hit = lookupPostcode(s, pc[1]);
    if (hit) return hit;
  }
  const words = text.replace(/[^A-Za-z' -]/g, " ").split(/\s+/).filter(Boolean);
  const stateMatch = text.match(/\b(NSW|VIC|QLD|SA|WA|TAS|ACT|NT)\b/i);
  const state = stateMatch ? stateMatch[1].toUpperCase() : null;
  // Try longest phrases first ("Greenhills Beach" before "Beach").
  for (let len = Math.min(4, words.length); len >= 1; len--) {
    for (let i = 0; i + len <= words.length; i++) {
      const phrase = words.slice(i, i + len).join(" ");
      if (phrase.length < 3 || /^(NSW|VIC|QLD|SA|WA|TAS|ACT|NT|beach|park|the|road|street|st|rd)$/i.test(phrase)) continue;
      const rows = s.db
        .select()
        .from(postcodeCentroids)
        .where(sql`('|' || lower(${postcodeCentroids.locality}) || '|') LIKE ${"%|" + phrase.toLowerCase() + "|%"}`)
        .all();
      const pick = rows.find((r) => !state || r.state === state) ?? (state ? undefined : rows[0]);
      if (pick) return { ...pick, locality: phrase.replace(/\b\w/g, (m) => m.toUpperCase()) };
    }
  }
  return null;
}
