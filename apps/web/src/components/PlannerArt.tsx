const paths = {
  edit: "M15 5l4 4M4 20l4-1L21 6a2.83 2.83 0 0 0-4-4L4 15l-1 5Z",
  saved: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7.5 12l3 3 6-6",
  addGuest: "M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M19 7v6m-3-3h6",
  decline: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2Zm2-3v6m10-6v6M3 10h18M10 14l4 4m0-4-4 4",
  search: "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM16 16l6 6",
  guests: "M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4a4 4 0 0 1 0 8m2 2a5 5 0 0 1 4 5v2",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2",
  chart: "M3 3v18h18M8 16v-4m5 4V5m5 11V9",
  sparkle: "M10 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM19 2v5m-2.5-2.5h5",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2",
  note: "M4 3h16v12l-6 6H4zM14 21v-6h6M8 8h8m-8 4h4",
  pin: "M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  dates: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2Zm2-3v6m10-6v6M3 11h18M8 16l2 2 5-4",
  ride: "M4 17H2v-5l3-6h10l3 4 4 2v5h-2M8 17h8M8 17a2 2 0 1 0-4 0 2 2 0 0 0 4 0Zm12 0a2 2 0 1 0-4 0 2 2 0 0 0 4 0Z",
  list: "M4 8h16l1 13H3L4 8Zm4 2V6a4 4 0 1 1 8 0v4",
  settings: "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
};
export function PlanIcon({ name }: { name: keyof typeof paths }) {
  return <svg class="planIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
export function PlanNav({ rides, supplies, organiser = false }: { rides: boolean; supplies: boolean; organiser?: boolean }) {
  const jump = (id: keyof typeof paths, label: string) => (
    <button type="button" onClick={() => {
      const section = document.getElementById(id);
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: "start" });
    }}>
      <PlanIcon name={id} />
      {label}
    </button>
  );
  return (
    <nav class="planJumps" aria-label="Event sections">
      {jump("dates", "Dates")}
      {rides && jump("ride", "Carpool")}
      {supplies && jump("list", "Bring list")}
      {organiser && jump("settings", "Settings")}
    </nav>
  );
}

/** A small decorative paper calendar, using the same stickers as the planner. */
export function WelcomeArt() {
  return (
    <div class="welcomeArt" aria-hidden="true">
      <strong>Find a day<br/>that <em>clicks.</em></strong>
      <div class="sampleSheet">
        <div class="tape" />
        <span class="weather" />
        <b>Beach day</b>
        <div class="sampleWeek">
          {["M", "T", "W", "T", "F", "S", "S"].map((initial, i) => <div key={i}>{initial}</div>)}
          {["AL", "", "PR", "JK", "", "SM", "PR"].map((name, i) => <div key={i} class="sampleDate">{i + 8}{name && <small>{name}</small>}</div>)}
        </div>
        <div class="sampleNote">I’ll bring the snacks!</div>
      </div>
    </div>
  );
}

export function DateBadge({ date }: { date: string }) {
  if (!date) return null;
  const month = new Date(date+"T12:00:00").toLocaleString("en-AU", {month:"short"});
  return <span class="dateBadge" aria-hidden="true">{month}<b>{Number(date.slice(-2))}</b></span>;
}
export function EventSearch({value, change}: {value:string; change:(s:string) => void}) {
  return <div class="findEvent"><PlanIcon name="search"/><input aria-label="Search events" type="search" value={value} onInput={e=>change(e.currentTarget.value)} placeholder="Search events" /></div>;
}
