import { addDays, weekday } from "@timefinder/shared";

/** Four full Saturday and Sunday pairs, starting strictly after the visitor's local day. */
export function nextWeekends(today: string) {
  const offset = 6 - weekday(today) || 7;
  return Array.from({ length: 8 }, (_, i) => addDays(today, offset + 7 * Math.floor(i / 2) + i % 2));
}
