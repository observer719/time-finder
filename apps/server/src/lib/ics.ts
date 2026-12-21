import { addDays } from "@timefinder/shared";

function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** All-day calendar event for the chosen day, or the whole run of days (A48). DTEND is the day after the last one. */
export function chosenDayIcs(o: { uid: string; title: string; date: string; end?: string | null; location?: string | null; note?: string | null; url: string; stamp: Date }) {
  const d = o.date.replace(/-/g, "");
  const end = addDays(o.end ?? o.date, 1).replace(/-/g, "");
  const stamp = o.stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Time Finder//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:${o.uid}@timefinder`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${esc(o.title)}`,
    ...(o.location ? [`LOCATION:${esc(o.location)}`] : []),
    `DESCRIPTION:${esc([o.note ?? "", o.url].filter(Boolean).join("\n"))}`,
    `URL:${o.url}`,
    "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}

/**
 * Subscribable calendar feed for one plan (AMENDMENTS A8). Holds the chosen day as an all-day event,
 * or no event until a day is picked. Calendar apps re-fetch it, so a changed or cleared day follows.
 */
export function planFeedIcs(o: { uid: string; title: string; date: string | null; end?: string | null; location?: string | null; note?: string | null; url: string; stamp: Date; updatedAt: string }) {
  const stamp = o.stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const modified = new Date(o.updatedAt.replace(" ", "T") + (o.updatedAt.endsWith("Z") ? "" : "Z"));
  const lastMod = (isNaN(+modified) ? o.stamp : modified).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  // SEQUENCE must grow whenever the event changes: seconds since 2026 from the plan's last update.
  const seq = Math.max(0, Math.floor(((isNaN(+modified) ? +o.stamp : +modified) - Date.UTC(2026, 0, 1)) / 1000));
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Time Finder//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(o.title)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
  ];
  if (o.date) {
    lines.push(
      "BEGIN:VEVENT", `UID:${o.uid}@timefinder`, `DTSTAMP:${stamp}`, `LAST-MODIFIED:${lastMod}`, `SEQUENCE:${seq}`,
      `DTSTART;VALUE=DATE:${o.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${addDays(o.end ?? o.date, 1).replace(/-/g, "")}`,
      `SUMMARY:${esc(o.title)}`,
      ...(o.location ? [`LOCATION:${esc(o.location)}`] : []),
      `DESCRIPTION:${esc([o.note ?? "", o.url].filter(Boolean).join("\n"))}`,
      `URL:${o.url}`, "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  // Neutralise spreadsheet formulas.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
