import { describe, expect, it } from "vitest";
import { suggestRides } from "./carpool-match";

const cronulla = { lat: -34.05, lon: 151.15 };
const sutherland = { lat: -34.03, lon: 151.06 };
const city = { lat: -33.87, lon: 151.21 };
const penrith = { lat: -33.75, lon: 150.69 };

describe("A25 suggestRides", () => {
  it("prefers the driver whose trip passes the rider", () => {
    const s = suggestRides([{ id: "r", at: sutherland }], [
      { id: "west", at: penrith, seats_left: 2 },
      { id: "cbd", at: city, seats_left: 1 },
    ], cronulla);
    expect(s[0].options[0].driver_id).toBe("west");
    expect(s[0].options[0].detour_km).toBeLessThan(s[0].options[1].detour_km!);
  });
  it("skips full cars and riders without a postcode; nearest first with no place", () => {
    const s = suggestRides([{ id: "r", at: sutherland }, { id: "x", at: null }], [
      { id: "full", at: sutherland, seats_left: 0 },
      { id: "cbd", at: city, seats_left: 1 },
      { id: "west", at: penrith, seats_left: 1 },
    ], null);
    expect(s).toHaveLength(1);
    expect(s[0].options.map((o) => o.driver_id)).toEqual(["cbd", "west"]);
    expect(s[0].options[0].detour_km).toBeNull();
  });
});
