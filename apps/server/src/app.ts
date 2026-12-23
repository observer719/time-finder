import { PREVIEW_VERSION } from "@timefinder/shared";
import { planPreview, readPicture, type Preview } from "./services/preview";
import { demoAccount, issueAccountSession } from "./auth/account";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import type { Services } from "./services/context";
import { AppError } from "./lib/errors";
import { apiRoutes } from "./routes/api";
import { mcpRoutes } from "./routes/mcp";
import { openRoutes } from "./routes/open";
import { placesRoutes, type PlacesOptions } from "./routes/places";
import { bodyCap, sameOrigin, securityHeaders } from "./middleware/security";
import { clientIp, enforce, RATE_LIMITS, RateLimiter } from "./middleware/rate-limit";
import { visitorPlace } from "./lib/visitor-place";
import { Usage } from "./services/usage";
import { getPlanBySlug, planLinks } from "./services/plans";
import { claimByEditToken } from "./services/participants";
import { hasAdminSession, issueAdminSession } from "./auth/session";
import { readDeviceToken, setDeviceCookie } from "./auth/device";
import { dbStatus } from "./db/client";
import pkg from "../package.json";

export interface AppOptions {
  /** Returns the built index.html (with an <!--og--> marker), or null in API-only mode. */
  indexHtml?: () => string | null;
  /** The landing page at /, with its own styles (A36). Falls back to indexHtml. */
  homeHtml?: () => string | null;
  /** Serves built assets (Node: hono/node-server serveStatic). */
  assets?: MiddlewareHandler;
  limiter?: RateLimiter;
  /** Worldwide place search data (A21). Without it, /places/search answers 503. */
  places?: PlacesOptions;
  /** Analytics totals (A30). The server passes its own, so it can save them on the way out. */
  usage?: Usage;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** Runtime-agnostic Hono app: no Node APIs here beyond what the services use. Mounted under BASE_URL's path. */
export function createApp(s: Services, opts: AppOptions = {}) {
  const inner = buildApp(s, opts);
  if (!s.config.basePath) return inner;
  const outer = new Hono();
  outer.onError(onError);
  outer.notFound(notFound);
  outer.use("*", securityHeaders);
  outer.route(s.config.basePath, inner);
  return outer;
}

function onError(err: Error, c: any) {
  if (err instanceof AppError) {
    if (c.req.path.includes("/api/")) return c.json({ data: null, error: { code: err.code, message: err.message, details: err.details } }, err.status);
    return c.text(err.message, err.status);
  }
  console.error(err);
  return c.json({ data: null, error: { code: "server_error", message: "Something went wrong on our end" } }, 500);
}

const notFound = (c: any) => (c.req.path.includes("/api/") ? c.json({ data: null, error: { code: "not_found", message: "Not found" } }, 404) : c.text("Nothing here", 404));

function buildApp(s: Services, opts: AppOptions) {
  const app = new Hono();
  const limiter = opts.limiter ?? new RateLimiter(() => s.now().getTime());

  app.onError(onError);
  app.notFound(notFound);

  const usage = opts.usage ?? new Usage(s);
  const placeOf = (c: Context) => visitorPlace(c, { ipHeader: s.config.trustProxyHeader, trustProxy: s.config.trustForwardedFor }, opts.places?.bias.lookup);

  app.use("*", securityHeaders);
  app.use("*", async (c, next) => {
    const path = c.req.path.slice(s.config.basePath.length);
    if (/^\/(healthz|assets|tiles)/.test(path)) return next();
    const start = performance.now();
    await next();
    usage.request(performance.now() - start, c.res.status);
  });
  app.use("/api/*", bodyCap, sameOrigin(s.config.baseUrl));

  app.get("/healthz", (c) => {
    try {
      return c.json({ ok: true, db: "ok", version: pkg.version, ...dbStatus(s.db) });
    } catch {
      return c.json({ ok: false, db: "error" }, 503);
    }
  });

  // Search engines get the start page and nothing else. Under a secret path they get nothing (A35).
  const isPublic = s.config.basePath === "";
  app.get("/robots.txt", (c) => c.text(`User-agent: *\n${isPublic ? "Allow: /$\nAllow: /assets/\n" : ""}Disallow: /\n`));

  app.route("/api/v1/places", placesRoutes(opts.places, limiter, { rateLimits: s.config.rateLimits, ipHeader: s.config.trustProxyHeader }));
  app.route("/api/v1/open", openRoutes(s, limiter));
  app.route("/api/v1", apiRoutes(s, limiter, usage, placeOf));
  app.route("/", mcpRoutes(s, limiter));

  // Local testing only (A27): one click to be the organiser. The route doesn't exist anywhere else.
  if (s.config.devLogin) {
    app.get("/dev/owner/:slug", (c) => {
      const plan = getPlanBySlug(s, c.req.param("slug"));
      issueAdminSession(c, s);
      return c.redirect(`${s.config.basePath}/p/${plan.slug}`, 302);
    });
    // A32: the dummy account, without a passkey.
    app.get("/dev/account", (c) => {
      issueAccountSession(c, s, demoAccount(s));
      return c.redirect(`${s.config.basePath}/account`, 302);
    });
  }

  // Personal edit link: signs this device in to the profile, then shows the plan.
  app.get("/p/:slug/me/:token", (c) => {
    enforce(limiter, s.config.rateLimits, `edit:${clientIp(c, s.config.trustProxyHeader)}`, RATE_LIMITS.editLink);
    const plan = getPlanBySlug(s, c.req.param("slug"));
    const token = c.req.param("token");
    const r = /^[0-9A-Za-z]{16,64}$/.test(token) ? claimByEditToken(s, plan, token, readDeviceToken(c, plan.id)) : null;
    if (!r) return c.text("That edit link doesn't work any more. Ask the organiser for a fresh one.", 404);
    setDeviceCookie(c, s, plan.id, r.deviceToken);
    return c.redirect(`${s.config.basePath}/p/${plan.slug}?welcome=1`, 302);
  });

  if (opts.assets) app.use("/assets/*", opts.assets);
  if (opts.assets) app.use("/tiles/*", opts.assets);

  app.get("/preview/:file{[0-9A-Za-z]+\\.jpg}", (c) => {
    const jpeg = readPicture(s, c.req.param("file").slice(0, -4));
    c.header("Content-Type", "image/jpeg");
    c.header("Cache-Control", "private, max-age=300");
    return c.body(jpeg as Uint8Array<ArrayBuffer>);
  });

  const page = (og?: { title: string; description: string; url: string } & Partial<Preview>, source = opts.indexHtml) => (c: any) => {
    const html = source?.();
    if (!html) return c.text("Front end not built", 404);
    const tags = og
      ? [
          `<meta property="og:title" content="${escapeHtml(og.title)}">`,
          `<meta property="og:description" content="${escapeHtml(og.description)}">`,
          `<meta property="og:type" content="website">`,
          `<meta property="og:url" content="${escapeHtml(og.url)}">`,
          `<meta property="og:site_name" content="Time Finder">`,
          `<meta property="og:locale" content="en_AU">`,
          `<meta property="og:image" content="${escapeHtml(`${s.config.baseUrl}/${og.image ?? `assets/preview-sun-${PREVIEW_VERSION}.png`}`)}">`,
          `<meta property="og:image:type" content="image/${og.jpeg ? "jpeg" : "png"}">`,
          `<meta property="og:image:width" content="${og.big === false ? 512 : 1200}">`,
          `<meta property="og:image:height" content="${og.big === false ? 512 : 630}">`,
          `<meta property="og:image:alt" content="${escapeHtml(og.alt ?? "Time Finder: when are you free?")}">`,
          `<meta name="twitter:card" content="${og.big === false ? "summary" : "summary_large_image"}">`,
          `<meta name="twitter:title" content="${escapeHtml(og.title)}">`,
          `<title>${escapeHtml(og.title)}</title>`,
        ].join("\n    ")
      : "<title>Plans</title>";
    const base = `<base href="${escapeHtml(s.config.basePath)}/">\n    <meta name="cl-base" content="${escapeHtml(s.config.basePath)}">`;
    const icons = '<link rel="icon" type="image/png" sizes="32x32" href="assets/icon-32.png">\n    <link rel="apple-touch-icon" sizes="180x180" href="assets/icon-180.png">';
    // A function, so "$&" in an event's name is just text.
    return c.html(html.replace("<!--og-->", () => `${base}\n    ${icons}\n    ${tags}`));
  };

  // Chat apps read these tags without running the page, and keep a copy. See planPreview for what they're told.
  app.get("/p/:slug", (c) => {
    let plan;
    try {
      plan = getPlanBySlug(s, c.req.param("slug"));
    } catch {
      return c.text("Nothing here", 404);
    }
    // A password set after the link was shared: its name goes from the address bar too.
    if (plan.passwordHash && c.req.param("slug") !== plan.slug) return c.redirect(`${s.config.basePath}/p/${plan.slug}${new URL(c.req.url).search}`, 302);
    // Real browsers say they're opening a page. Link previews and most bots don't. The organiser isn't counted.
    if (c.req.header("sec-fetch-dest") === "document" && !hasAdminSession(c, s)) usage.count("visit", placeOf(c));
    return page({ ...planPreview(s, plan), url: planLinks(s, plan).public })(c);
  });
  // Old organiser links: same page as friends now (A7), on the organiser's Edit view tab (A45).
  app.get("/a/:slug", (c) => c.redirect(`${s.config.basePath}/p/${c.req.param("slug")}?tab=edit`, 301));
  const start = page({ title: "Time Finder: find a day that works for everyone", description: "Make a plan, share one link and see which day suits the group. Free, and guests don't need an account.", url: `${s.config.baseUrl}/` }, opts.homeHtml ?? opts.indexHtml);
  app.get("/", async (c) => {
    const res: Response = await start(c);
    if (!isPublic || !res.ok) return res;
    c.set("searchable" as never, true as never);
    return c.html((await res.text()).replace(/<meta name="robots"[^>]*>/, '<meta name="description" content="Make a plan, share one link and see which day suits the group.">'));
  });
  app.get("/login", (c) => page()(c));
  app.get("/account", (c) => page()(c));
  app.get("/admin", (c) => page()(c));
  app.get("/admin/analytics", (c) => page()(c));

  return app;
}
