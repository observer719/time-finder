import { estimateDistance, type DistanceEstimate } from "@timefinder/shared";

type Point = { lat: number; lon: number };

/**
 * Every distance the app shows goes through here, so a real road-routing engine can replace the estimate
 * in one place. For now it's a straight line plus a typical allowance for roads, always worded as "about".
 */
export const distanceBetween = (from: Point, to: Point): DistanceEstimate => estimateDistance(from, to);
