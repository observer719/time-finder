import { createApp } from "../src/app";
import { configFromEnv } from "../src/config";
import { openDb } from "../src/db/client";
import type { Services } from "../src/services/context";

export const BOOT = "test-bootstrap-token";

export function setup(opts: { rateLimits?: boolean; now?: () => Date; baseUrl?: string } = {}) {
  const db = openDb(":memory:");
  const config = { ...configFromEnv({ ADMIN_BOOTSTRAP_TOKEN: BOOT, BASE_URL: opts.baseUrl ?? "http://localhost:8787", SESSION_SECRET: "x".repeat(32) }), rateLimits: opts.rateLimits ?? false };
  const s: Services = { db, config, now: opts.now ?? (() => new Date()) };
  const app = createApp(s);
  return { app, s, db };
}

export type Client = ReturnType<typeof client>;

/** A tiny cookie-keeping client, like one browser. */
export function client(app: ReturnType<typeof createApp>, extraHeaders: Record<string, string> = {}) {
  const jar = new Map<string, string>();
  async function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { ...extraHeaders, ...headers };
    if (body !== undefined) h["content-type"] = "application/json";
    if (jar.size) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    for (const sc of res.headers.getSetCookie()) {
      const [kv] = sc.split(";");
      const i = kv.indexOf("=");
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (/max-age=0/i.test(sc) || v === "") jar.delete(k);
      else jar.set(k, v);
    }
    const ct = res.headers.get("content-type") ?? "";
    const json = ct.includes("json") ? ((await res.json()) as any) : null;
    return { status: res.status, json, res, data: json?.data, error: json?.error };
  }
  return {
    jar,
    get: (p: string, h?: Record<string, string>) => req("GET", p, undefined, h),
    post: (p: string, b?: unknown, h?: Record<string, string>) => req("POST", p, b ?? {}, h),
    put: (p: string, b?: unknown, h?: Record<string, string>) => req("PUT", p, b ?? {}, h),
    patch: (p: string, b?: unknown, h?: Record<string, string>) => req("PATCH", p, b ?? {}, h),
    del: (p: string, h?: Record<string, string>) => req("DELETE", p, undefined, h),
    raw: req,
  };
}

export async function organiser(app: ReturnType<typeof createApp>) {
  const c = client(app);
  const r = await c.post("/api/v1/admin/session", { token: BOOT });
  if (r.status !== 200) throw new Error("login failed");
  return c;
}

export async function makePlan(app: ReturnType<typeof createApp>, extra: Record<string, unknown> = {}) {
  const org = await organiser(app);
  const r = await org.post("/api/v1/plans", { title: "Beach day", start: "2027-01-01", end: "2027-01-31", location_name: "Cronulla Beach", location_address: "Cronulla NSW", ...extra });
  if (r.status !== 201) throw new Error(JSON.stringify(r.json));
  return { org, slug: r.data.slug as string, secret: r.data.admin_secret as string, base: `/api/v1/plans/${r.data.slug}` };
}

export async function join(c: Client, base: string, name: string, extra: Record<string, unknown> = {}) {
  const r = await c.post(`${base}/participants`, { name, ...extra });
  if (r.status !== 201) throw new Error(`join ${name}: ${JSON.stringify(r.json)}`);
  return r.data as { participant: { id: string; sticker: { kind: string; value: string; colour: string }; updated_at: string }; edit_link: string };
}
