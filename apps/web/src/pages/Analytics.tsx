import { PageLoading } from "../components/Brand";
import { PlanIcon } from "../components/PlannerArt";
import { useEffect, useMemo, useState } from "preact/hooks";
import { formatDay } from "@timefinder/shared";
import { api, ApiErr, href } from "../lib/api";
import type { Bubble } from "../lib/types";
import CENTRES from "../lib/countries.json";

type Check = "p95_ms" | "peak_per_minute" | "db_mb" | "memory_percent" | "error_percent";
interface Stats {
  days: number;
  totals: { active_plans: number; guests: number; joined: number; plans_made: number; visits: number; new_accounts: number; accounts: number };
  series: { date: string; visits: number; joined: number }[];
  countries: { code: string; visits: number }[];
  australia: { name: string; visits: number }[];
  scale: { requests: number; enough: boolean; p95_ms: number | null; peak_per_minute: number; db_mb: number; memory_percent: number; memory_mb: number; error_percent: number; lag_ms: number; disk_free_gb: number | null; limits: Record<Check, number>; over: Check[] };
}

const num = (n: number) => n.toLocaleString("en-AU");
const names = new Intl.DisplayNames(["en-AU"], { type: "region" });
const countryName = (code: string) => { if (code === "local") return "This computer or home network"; if (code === "unknown") return "Unknown"; try { return names.of(code) ?? code; } catch { return code; } };

export function Analytics() {
  const [days, setDays] = useState<7 | 30>(30);
  const [data, setData] = useState<Stats | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  useEffect(() => {
    let live = true;
    api<Stats>("GET", `/admin/stats?days=${days}`).then((d) => { if (live) { setData(d); setErr(null); } }).catch((e) => live && setErr(e as ApiErr));
    return () => { live = false; };
  }, [days]);
  if (err) return <div class="wrap"><h1>Analytics</h1><p>{err.status === 401 ? <>Only the site organiser can see this. <a href={href("/admin")}>Sign in</a></> : err.message}</p></div>;
  if (!data) return <PageLoading />;
  const t = data.totals;
  return (
    <main class="wrap stack analytics">
      <header class="spread">
        <div><p class="small"><a href={href("/admin")}>← All plans</a></p><h1>Analytics</h1></div>
        <div class="row" role="group" aria-label="Time period">
          {([7, 30] as const).map((d) => <button key={d} class={`btn small ${days === d ? "primary" : ""}`} aria-pressed={days === d} onClick={() => setDays(d)}>Last {d} days</button>)}
        </div>
      </header>
      <dl class="tiles">
        <Tile label="People taking part" value={t.guests} note="guests who joined in or changed something" />
        <Tile label="Active plans" value={t.active_plans} note={`${num(t.plans_made)} new`} />
        <Tile label="People joining" value={t.joined} note="names added to plans" />
        <Tile label="New accounts" value={t.new_accounts} note={`${num(t.accounts)} in total`} />
      </dl>
      <div class="charts">
        <Bars title="Plan page visits" unit={["visit", "visits"]} points={data.series.map((d) => ({ date: d.date, n: d.visits }))} />
        <Bars title="People joining" unit={["person", "people"]} points={data.series.map((d) => ({ date: d.date, n: d.joined }))} />
      </div>
      <Where data={data} />
      <Scale s={data.scale} />
      <p class="small muted">Totals only. No cookies, IP addresses, cities or browsers are kept for this, and nothing is sent anywhere else. Your own visits while signed in as the site organiser aren't counted.</p>
      <Pictures />
    </main>
  );
}

const Tile = ({ label, value, note }: { label: string; value: number; note: string }) => (
  <div class="card tile"><dt>{label}</dt><dd><strong>{num(value)}</strong><span class="small muted">{note}</span></dd></div>
);

/** One bar a day. Point at a day, or use the arrow keys, to read it. The table holds the same numbers. */
function Bars({ title, unit, points }: { title: string; unit: [string, string]; points: { date: string; n: number }[] }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(1, ...points.map((p) => p.n)), total = points.reduce((a, p) => a + p.n, 0);
  const say = (n: number) => `${num(n)} ${n === 1 ? unit[0] : unit[1]}`;
  const p = at !== null ? points[at] : null;
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) { e.preventDefault(); setAt((x) => Math.min(points.length - 1, Math.max(0, (x ?? (step > 0 ? -1 : points.length)) + step))); }
  };
  return (
    <section class="card">
      <h2><PlanIcon name="chart"/>{title}</h2>
      <p class="small readout" aria-live="polite">{p ? <><strong>{say(p.n)}</strong> on {formatDay(p.date)}</> : `${say(total)} in ${points.length} days`}</p>
      <div class="plot" tabIndex={0} role="group" aria-label={`${title} each day. Use the arrow keys to read each day.`} onKeyDown={onKey} onMouseLeave={() => setAt(null)} onBlur={() => setAt(null)}>
        <span class="peak small muted">{num(top)}</span>
        {points.map((x, i) => <span key={x.date} class={`col ${at === i ? "on" : ""}`} onMouseEnter={() => setAt(i)} onClick={() => setAt(i)}><i style={`height:${(x.n / top) * 100}%`} /></span>)}
      </div>
      <div class="spread small muted"><span>{formatDay(points[0].date)}</span><span>{formatDay(points[points.length - 1].date)}</span></div>
      <details><summary class="small">Show as a table</summary>
        <div class="matrix" tabIndex={0} role="region" aria-label={`${title}, table`}><table><thead><tr><th scope="col">Day</th><th scope="col">{title}</th></tr></thead><tbody>{points.map((x) => <tr key={x.date}><th scope="row">{formatDay(x.date)}</th><td>{num(x.n)}</td></tr>)}</tbody></table></div>
      </details>
    </section>
  );
}

function Where({ data }: { data: Stats }) {
  const [Tiles, setTiles] = useState<any>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const bubbles = useMemo<Bubble[]>(() => data.countries.filter((c) => c.code in CENTRES).slice(0, 40).map((c) => {
    const [lat, lon] = (CENTRES as unknown as Record<string, [number, number]>)[c.code];
    return { postcode: countryName(c.code), locality: "", lat, lon, count: c.visits, driving: 0, need_lift: 0 };
  }), [data]);
  useEffect(() => {
    let live = true;
    fetch(href("/tiles/basemap.pmtiles"), { method: "HEAD" }).then((r) => (r.ok && live ? import("../components/TileMap").then((m) => live && setTiles(() => m.TileMap)) : null)).catch(() => {});
    return () => { live = false; };
  }, []);
  return (
    <section class="card where" aria-labelledby="where-h">
      <h2 id="where-h"><PlanIcon name="pin"/>Where people are</h2>
      <p class="small muted">Plan page visits by country, and by state within Australia.</p>
      {!data.countries.length && <p>No visits yet.</p>}
      {Tiles && bubbles.length > 0 && (
        <div class="map" role="group" aria-label="Visits by country">
          <Tiles bubbles={bubbles} dest={null} lit={picked ? [picked] : null} full={false} unit={["visit", "visits"]} maxZoom={3} onPick={(x: string) => setPicked((cur) => (cur === x ? null : x))} />
          <span class="credit">© OpenStreetMap contributors · Protomaps</span>
        </div>
      )}
      {data.countries.length > 0 && (
        <div class="charts">
          <Ranks title="Top countries" rows={data.countries.map((c) => ({ name: countryName(c.code), n: c.visits }))} picked={picked} />
          <Ranks title="Australian states" rows={data.australia.map((s) => ({ name: s.name, n: s.visits }))} picked={null} empty="No visits from Australia yet." note="States with fewer than 5 visits in a day are grouped as Other." />
        </div>
      )}
      <p class="small muted">Worked out from the visitor's internet address, which isn't kept, so it's a good guess rather than exact. Place names: <a href="https://www.geonames.org" target="_blank" rel="noopener noreferrer">GeoNames</a> (CC BY 4.0). <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer">IP geolocation by DB-IP</a>.</p>
    </section>
  );
}

function Ranks({ title, rows, picked, empty, note }: { title: string; rows: { name: string; n: number }[]; picked: string | null; empty?: string; note?: string }) {
  const total = rows.reduce((a, r) => a + r.n, 0), top = rows[0]?.n || 1;
  return (
    <div>
      <h3>{title}</h3>
      {rows.length ? (
        <table class="ranks"><thead><tr><th scope="col">Place</th><th scope="col">Visits</th><th scope="col">Share</th></tr></thead>
          <tbody>{rows.slice(0, 10).map((r) => (
            <tr key={r.name} class={picked === r.name ? "on" : ""}><th scope="row">{r.name}<i style={`width:${(r.n / top) * 100}%`} /></th><td>{num(r.n)}</td><td class="muted">{Math.round((r.n / total) * 100)}%</td></tr>
          ))}</tbody></table>
      ) : <p class="small muted">{empty}</p>}
      {note && rows.length > 0 && <p class="small muted">{note}</p>}
    </div>
  );
}

function Scale({ s }: { s: Stats["scale"] }) {
  const L = s.limits;
  const rows: [Check, string, string, string][] = [
    ["p95_ms", "Speed", s.enough ? (s.p95_ms === null ? "Some pages take over 1 second" : `95% of requests take under ${s.p95_ms} ms`) : "Not enough visits to say", `${L.p95_ms} ms`],
    ["peak_per_minute", "Busiest minute", `${num(s.peak_per_minute)} requests`, `${L.peak_per_minute} requests`],
    ["memory_percent", "Memory", `${num(s.memory_mb)} MB (${s.memory_percent}%)`, `${L.memory_percent}%`],
    ["db_mb", "Database", `${num(s.db_mb)} MB`, `${num(L.db_mb)} MB`],
    ["error_percent", "Errors", s.enough ? `${s.error_percent}%` : "Not enough visits to say", `${L.error_percent}%`],
  ];
  const over = new Set(s.over);
  const steps = [
    (over.has("p95_ms") || over.has("memory_percent") || over.has("peak_per_minute")) && "Give the app more memory and processor on your server first. It's the quickest fix.",
    over.has("db_mb") && "The database is getting big. Plan a move to Postgres.",
    over.has("error_percent") && "Check the server log for errors before adding more power.",
    over.size > 0 && "If it's still slow after that, move the database to Postgres, then run more than one copy of the app.",
  ].filter(Boolean);
  return (
    <section class="card" aria-labelledby="scale-h">
      <div class="spread"><h2 id="scale-h"><PlanIcon name="settings"/>When to scale</h2><span class={`badge ${over.size ? "need" : "ok"}`}>{over.size ? "⚠ Time to act" : s.enough ? "✓ Plenty of room" : "✓ Very quiet so far"}</span></div>
      <p class="small muted">The last 7 days, {num(s.requests)} requests.</p>
      <div class="matrix scale" tabIndex={0} role="region" aria-label="Server limits">
        <table><thead><tr><th scope="col">Check</th><th scope="col">Now</th><th scope="col">Act above</th><th scope="col">Status</th></tr></thead>
          <tbody>{rows.map(([k, label, now, limit]) => <tr key={k}><th scope="row">{label}</th><td>{now}</td><td>{limit}</td><td>{over.has(k) ? "⚠ Over" : "✓ Fine"}</td></tr>)}</tbody></table>
      </div>
      {s.disk_free_gb !== null && <p class="small muted">{num(s.disk_free_gb)} GB of disk space free.</p>}
      {steps.length > 0 && <ol>{steps.map((x) => <li key={String(x)}>{x}</li>)}</ol>}
    </section>
  );
}

/** Photos organisers uploaded for their link previews (A47), so a bad one can be taken down. */
function Pictures() {
  const [list, setList] = useState<{ id: string; title: string; created_at: string; url: string | null }[] | null>(null);
  const [err, setErr] = useState("");
  const load = () => api("GET", "/admin/pictures").then(setList).catch((e: ApiErr) => setErr(e.message));
  useEffect(() => { void load(); }, []);
  return (
    <section class="card" aria-labelledby="pictures-h">
      <h2 id="pictures-h"><PlanIcon name="sparkle"/>Uploaded pictures</h2>
      {err && <p class="error" role="alert">{err}</p>}
      {list && !list.length && <p class="muted">None yet.</p>}
      <ul class="plain pictureList">{list?.map((x) => (
        <li key={x.id} class="row">
          {x.url ? <img src={href(`/${x.url}`)} alt={`Picture for ${x.title}`} loading="lazy" /> : <span class="muted small">Hidden by a password</span>}
          <span>{x.title}<br /><small class="muted">{x.created_at.slice(0, 10)}</small></span>
          <button class="btn small ghost" onClick={async () => { if (confirm(`Remove the picture from "${x.title}"? This can't be undone.`)) { try { await api("DELETE", `/admin/pictures/${x.id}`); } catch (e) { setErr((e as ApiErr).message); } await load(); } }}>Remove</button>
        </li>))}
      </ul>
    </section>
  );
}
