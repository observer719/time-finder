// Fills a running Time Finder with a demo "Beach day" plan. Usage:
//   BASE=http://localhost:8787 TOKEN=<ADMIN_BOOTSTRAP_TOKEN> node scripts/seed-demo.mjs
const BASE = (process.env.BASE ?? "http://localhost:8787").replace(/\/$/, "");
const TOKEN = process.env.TOKEN ?? "";

function session() {
  let cookie = "";
  return async (method, path, body) => {
    const res = await fetch(`${BASE}/api/v1${path}`, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.getSetCookie?.() ?? [];
    if (sc.length) cookie = sc.map((c) => c.split(";")[0]).join("; ");
    const json = await res.json();
    if (json.error) throw new Error(`${method} ${path}: ${json.error.message}`);
    return json.data;
  };
}

const org = session();
await org("POST", "/admin/session", { token: TOKEN });
const plan = await org("POST", "/plans", {
  title: "Beach day", note: "Bondi or Cronulla, BYO food", start: "2027-01-01", end: "2027-01-31",
  location_name: "Cronulla Beach", location_address: "Cronulla NSW", most_wanted: ["BBQ", "Beach shade", "Speaker"], guests: ["Jess"],
});
const P = `/plans/${plan.slug}`;
const friends = [
  { name: "Jo Lee", days: { "2027-01-16": "free", "2027-01-17": "maybe", "2027-01-23": "free" }, ride: { ride: "need_lift", postcode: "2560" } },
  { name: "Alex Lee", days: { "2027-01-09": "free", "2027-01-16": "free", "2027-01-23": "maybe" }, ride: { ride: "need_lift", postcode: "2560" }, sticker: { kind: "emoji", value: "🦙", colour: "mint" } },
  { name: "Sam Moss", days: { "2027-01-16": "free", "2027-01-17": "free", "2027-01-30": "busy" }, ride: { ride: "driving", seats: 3, postcode: "2560" } },
  { name: "Priya Rao", days: { "2027-01-10": "maybe", "2027-01-16": "free", "2027-01-23": "free" }, ride: { ride: "driving", seats: 3, postcode: "2150" } },
  { name: "Jordan K", days: { "2027-01-23": "free", "2027-01-30": "free", "2027-01-16": "maybe" }, ride: { ride: "need_lift", postcode: "2150" } },
];
const ids = {};
for (const f of friends) {
  const s = session();
  const j = await s("POST", `${P}/participants`, { name: f.name, sticker: f.sticker });
  ids[f.name] = { s, id: j.participant.id };
  await s("PUT", `${P}/participants/${j.participant.id}/responses`, Object.entries(f.days).map(([date, state]) => ({ date, state })));
  await s("PATCH", `${P}/participants/${j.participant.id}`, f.ride);
}
await ids["Jo Lee"].s("PUT", `${P}/carpool/${ids["Sam Moss"].id}`, {});
await ids["Alex Lee"].s("PUT", `${P}/carpool/${ids["Sam Moss"].id}`, {});
await ids["Alex Lee"].s("POST", `${P}/notes`, { text: "Bring cash for parking. Meters near the surf club", colour: "lilac" });
await ids["Sam Moss"].s("POST", `${P}/notes`, { text: "Can do after 3", date: "2027-01-16", colour: "pink" });
const items = await org("GET", P);
const byTitle = Object.fromEntries(items.items.map((i) => [i.title, i.id]));
await ids["Sam Moss"].s("PUT", `${P}/items/${byTitle["Beach shade"]}/pledge`, { qty: 1 });
await ids["Priya Rao"].s("PUT", `${P}/items/${byTitle["Speaker"]}/pledge`, { qty: 1 });
const chairs = await org("POST", `${P}/items`, { title: "Folding chairs", qty_needed: 6, list: "can_bring" });
await ids["Jordan K"].s("PUT", `${P}/items/${chairs.id}/pledge`, { qty: 2 });
const snacks = await ids["Jo Lee"].s("POST", `${P}/items`, { title: "Snacks" });
await ids["Jo Lee"].s("PUT", `${P}/items/${snacks.id}/pledge`, { qty: 1 });
await ids["Alex Lee"].s("POST", `${P}/items`, { title: "Footy" });
console.log(`Plan link (friends and organiser): ${plan.links.public}`);
