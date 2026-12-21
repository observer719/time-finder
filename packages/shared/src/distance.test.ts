import { describe, expect, it } from "vitest";
import { describeDistance, estimateDistance, straightKm } from "./distance";

describe("A9 distance estimate", () => {
  it("Sydney CBD (2000) to Cronulla (2230) is about 20 km in a straight line", () => {
    const cbd = { lat: -33.8688, lon: 151.2093 }, cronulla = { lat: -34.0587, lon: 151.1522 };
    expect(straightKm(cbd, cronulla)).toBeGreaterThan(20);
    expect(straightKm(cbd, cronulla)).toBeLessThan(23);
    const e = estimateDistance(cbd, cronulla);
    expect(e.road_km).toBeGreaterThan(25);
    expect(e.drive_min % 5).toBe(0);
    expect(describeDistance(e)).toMatch(/^about \d+ km, roughly \d+ min drive$/);
  });
  it("same place reads as right there", () => {
    expect(describeDistance(estimateDistance({ lat: -33.9, lon: 151.2 }, { lat: -33.9, lon: 151.2 }))).toBe("right there");
  });
  it("long trips show hours", () => {
    const e = estimateDistance({ lat: -33.8688, lon: 151.2093 }, { lat: -35.2809, lon: 149.13 }); // Canberra
    expect(describeDistance(e)).toMatch(/h/);
  });
});
