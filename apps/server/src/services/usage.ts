import { and, eq, gte, lt, sql } from "drizzle-orm";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { addDays, todayIn } from "@timefinder/shared";
import { accounts, auditLog, dailyGeo, hourlyLoad, participants } from "../db/schema";
import type { Services } from "./context";

/**
 * Self-hosted analytics (A30): totals only. Who took part comes from the change log the app already keeps.
 * Nothing here stores a person, plan, IP address, browser or city.
 */
export type GeoKind = "visit" | "join" | "plan_created";
/** country is a two-letter code, "local" for this computer or home network, or "unknown". */
export interface Place { country: string; region: string }

export const BUCKETS = [25, 50, 100, 200, 300, 500, 1000] as const;
/** Past any of these, it's time to do something. */
export const SCALE_LIMITS = { p95_ms: 300, peak_per_minute: 300, db_mb: 1024, memory_percent: 70, error_percent: 1 } as const;
const KEEP_HOURLY_DAYS = 30;
const MIN_REQUESTS = 100;
const MAX_PENDING = 500;
const MB = 1024 * 1024;

export class Usage {
  private geo = new Map<string, { day: string; country: string; region: string; kind: GeoKind; count: number }>();
  private load = new Map<string, { hour: string; metric: string; count: number }>();
  private minute = { at: 0, count: 0 };
  private lag: ReturnType<typeof monitorEventLoopDelay> | null = null;
  constructor(private s: Services) {}

  /** Saves every 30 seconds until the returned function is called. */
  start(): () => void {
    this.lag = monitorEventLoopDelay({ resolution: 20 });
    this.lag.enable();
    const t = setInterval(() => this.save(), 30_000);
    t.unref();
    return () => { clearInterval(t); this.save(); this.lag?.disable(); };
  }

  count(kind: GeoKind, place: Place) {
    const day = todayIn(this.s.config.tzDefault, this.s.now());
    // Headers can be made up, so a flood of invented states can't fill the table.
    const region = this.geo.size < MAX_PENDING ? place.region : "", country = this.geo.size < MAX_PENDING * 2 ? place.country : "unknown";
    const key = [day, country, region, kind].join("|"), row = this.geo.get(key);
    if (row) row.count++;
    else this.geo.set(key, { day, country, region, kind, count: 1 });
  }

  request(ms: number, status: number) {
    const now = this.s.now(), at = Math.floor(now.getTime() / 60_000);
    this.minute = this.minute.at === at ? { at, count: this.minute.count + 1 } : { at, count: 1 };
    this.add("requests", 1);
    this.add(`ms_${BUCKETS.find((b) => ms < b) ?? "over"}`, 1);
    if (status >= 500) this.add("errors", 1);
    this.max("max_per_minute", this.minute.count);
  }

  private row(metric: string) {
    const hour = this.s.now().toISOString().slice(0, 13), key = `${hour}|${metric}`;
    let r = this.load.get(key);
    if (!r) this.load.set(key, (r = { hour, metric, count: 0 }));
    return r;
  }
  private add(metric: string, n: number) { this.row(metric).count += n; }
  private max(metric: string, n: number) { const r = this.row(metric); r.count = Math.max(r.count, Math.round(n)); }

  save() {
    if (this.lag) {
      this.max("max_lag_ms", this.lag.percentile(99) / 1e6);
      this.lag.reset();
      this.max("max_memory_mb", process.memoryUsage.rss() / MB);
    }
    if (!this.geo.size && !this.load.size) return;
    try {
      this.s.db.transaction((tx) => {
        for (const v of this.geo.values())
          tx.insert(dailyGeo).values(v).onConflictDoUpdate({ target: [dailyGeo.day, dailyGeo.country, dailyGeo.region, dailyGeo.kind], set: { count: sql`${dailyGeo.count} + excluded.count` } }).run();
        for (const v of this.load.values())
          tx.insert(hourlyLoad).values(v).onConflictDoUpdate({ target: [hourlyLoad.hour, hourlyLoad.metric], set: { count: v.metric.startsWith("max_") ? sql`max(${hourlyLoad.count}, excluded.count)` : sql`${hourlyLoad.count} + excluded.count` } }).run();
        tx.delete(hourlyLoad).where(lt(hourlyLoad.hour, new Date(this.s.now().getTime() - KEEP_HOURLY_DAYS * 86_400_000).toISOString().slice(0, 13))).run();
      });
      this.geo.clear();
      this.load.clear();
    } catch (e) {
      // Counting must never break the app. What's pending is tried again next time.
      console.error("Couldn't save usage counts:", (e as Error).message);
    }
  }

  report(days: number) {
    this.save();
    const { db, config, now } = this.s, tz = config.tzDefault;
    const today = todayIn(tz, now()), from = addDays(today, 1 - days);
    const series = new Map(Array.from({ length: days }, (_, i) => [addDays(from, i), { visits: 0, joined: 0 }]));

    const guests = new Set<string>(), active = new Set<string>();
    let plansMade = 0, joined = 0;
    const dayOf = new Map<string, string>();
    for (const r of db.select({ planId: auditLog.planId, actor: auditLog.actor, action: auditLog.action, at: auditLog.at }).from(auditLog).where(gte(auditLog.at, `${addDays(from, -1)}T00:00:00`)).all()) {
      // Every row in the same ten minutes falls on the same day, in any time zone.
      const slot = r.at.slice(0, 15);
      if (!dayOf.has(slot)) dayOf.set(slot, todayIn(tz, new Date(r.at)));
      const day = series.get(dayOf.get(slot)!);
      if (!day) continue;
      if (r.action === "plan.create") plansMade++;
      if (/^participant\.(join|add_on_behalf)/.test(r.action)) { joined++; day.joined++; if (r.planId) active.add(r.planId); }
      if (r.actor.startsWith("friend:")) { guests.add(r.actor); if (r.planId) active.add(r.planId); }
    }

    // A first join is logged before the guest has an id, so new guests come from the people table. Names added for someone else have no device.
    for (const p of db.select({ id: participants.id, at: participants.createdAt, devices: participants.deviceTokenHashes }).from(participants).where(gte(participants.createdAt, `${addDays(from, -1)}T00:00:00`)).all())
      if (p.devices !== "[]" && todayIn(tz, new Date(p.at)) >= from) guests.add(`friend:${p.id}`);

    const countries = new Map<string, number>(), states = new Map<string, number>();
    for (const r of db.select().from(dailyGeo).where(and(gte(dailyGeo.day, from), eq(dailyGeo.kind, "visit"))).all()) {
      const d = series.get(r.day);
      if (d) d.visits += r.count;
      countries.set(r.country, (countries.get(r.country) ?? 0) + r.count);
      // A state with only a few visits in a day could point at one person, so it's shown as Other.
      if (r.country === "AU") { const name = r.region && r.count >= 5 ? r.region : "Other"; states.set(name, (states.get(name) ?? 0) + r.count); }
    }
    const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]);
    const made = db.select({ at: accounts.createdAt }).from(accounts).all();
    return {
      days, from, to: today,
      totals: {
        active_plans: active.size, guests: guests.size, joined, plans_made: plansMade,
        visits: [...countries.values()].reduce((a, b) => a + b, 0),
        new_accounts: made.filter((a) => todayIn(tz, new Date(a.at)) >= from).length, accounts: made.length,
      },
      series: [...series].map(([date, v]) => ({ date, ...v })),
      countries: top(countries).map(([code, visits]) => ({ code, visits })),
      australia: top(states).map(([name, visits]) => ({ name, visits })),
      scale: this.scale(),
    };
  }

  /** How the server has coped over the last 7 days. Times come from added-up buckets, so quiet hours don't skew them. */
  private scale() {
    const since = new Date(this.s.now().getTime() - 7 * 86_400_000).toISOString().slice(0, 13);
    const m = new Map<string, number>();
    for (const r of this.s.db.select().from(hourlyLoad).where(gte(hourlyLoad.hour, since)).all())
      m.set(r.metric, r.metric.startsWith("max_") ? Math.max(m.get(r.metric) ?? 0, r.count) : (m.get(r.metric) ?? 0) + r.count);
    const requests = m.get("requests") ?? 0;
    let seen = 0;
    const p95 = BUCKETS.find((b) => (seen += m.get(`ms_${b}`) ?? 0) >= requests * 0.95) ?? null;
    const enough = requests >= MIN_REQUESTS;
    const page = this.s.db.$client.pragma("page_count", { simple: true }) as number, size = this.s.db.$client.pragma("page_size", { simple: true }) as number;
    const limit = process.constrainedMemory?.() ?? 0, total = limit > 0 && limit < os.totalmem() ? limit : os.totalmem();
    const memory = Math.max(m.get("max_memory_mb") ?? 0, Math.round(process.memoryUsage.rss() / MB));
    const values = {
      p95_ms: p95, peak_per_minute: m.get("max_per_minute") ?? 0, db_mb: Math.round((page * size) / MB * 10) / 10,
      memory_percent: Math.round((memory / (total / MB)) * 100), error_percent: requests ? Math.round(((m.get("errors") ?? 0) / requests) * 1000) / 10 : 0,
    };
    const over = (Object.keys(SCALE_LIMITS) as (keyof typeof SCALE_LIMITS)[]).filter((k) => {
      // A handful of requests says nothing about speed or errors.
      if ((k === "p95_ms" || k === "error_percent") && !enough) return false;
      return values[k] === null || values[k]! > SCALE_LIMITS[k];
    });
    return { requests, enough, ...values, memory_mb: memory, lag_ms: m.get("max_lag_ms") ?? 0, disk_free_gb: this.diskFree(), limits: SCALE_LIMITS, over };
  }

  private diskFree(): number | null {
    const file = this.s.db.$client.name;
    if (file === ":memory:") return null;
    try { const d = fs.statfsSync(path.dirname(path.resolve(file))); return Math.round((d.bavail * d.bsize) / (MB * 1024)); } catch { return null; }
  }
}
