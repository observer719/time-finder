import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { PREVIEW_MAX_BYTES, PREVIEW_PICTURES, linkName, slugName } from "@timefinder/shared";
import { createApp } from "../src/app";
import { accounts, plans } from "../src/db/schema";
import { cleanPicture } from "../src/lib/jpeg";
import { client, join, organiser, setup } from "./helpers";

const seg = (m: number, body: number[]) => [0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const text = (t: string) => [...Buffer.from(t)];
/** The shape of a JPEG: hidden details, tables, size, one scan with an escaped FF and a restart mark, then junk. */
const jpeg = (w = 1200, h = 630, pad = 0) => Uint8Array.from([
  0xff, 0xd8, ...seg(0xe1, text("Exif GPS-SECRET")), ...seg(0xfe, text("COMMENT-SECRET")), ...seg(0xdb, Array(65).fill(1)),
  ...seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]), ...seg(0xc4, Array(20).fill(0)), ...seg(0xda, [1, 1, 0, 0, 63, 0]),
  ...Array(pad).fill(7), 1, 2, 0xff, 0x00, 3, 0xff, 0xd0, 4, 0xff, 0xd9, ...text("ZIP-SECRET"),
]);
const tag = (html: string, name: string) => html.match(new RegExp(`(?:property|name)="${name}" content="([^"]*)"`))?.[1];

describe("A47 link previews", () => {
  let w: ReturnType<typeof setup>, org: Awaited<ReturnType<typeof organiser>>;
  beforeEach(async () => { w = setup(); w.app = createApp(w.s, { indexHtml: () => "<html><head><!--og--></head></html>" }); org = await organiser(w.app); });
  const make = async (extra: Record<string, unknown> = {}) => (await org.post("/api/v1/plans", { title: "Beach Day", start: "2026-12-27", end: "2027-01-10", ...extra })).data as { slug: string; links: { public: string } };
  /** A chat app: it doesn't run the page and has no cookies. */
  const bot = async (path: string, agent = "WhatsApp/2.24.1 A") => { const r = await w.app.request(path, { headers: { "user-agent": agent } }); return { status: r.status, to: r.headers.get("location"), html: await r.text() }; };
  const put = (slug: string, body: Uint8Array, as = org, type = "image/jpeg") => w.app.request(`/api/v1/plans/${slug}/picture`, { method: "PUT", headers: { "content-type": type, cookie: [...as.jar].map(([k, v]) => `${k}=${v}`).join("; ") }, body: body as Uint8Array<ArrayBuffer> });
  const own = async (slug: string) => (await org.get(`/api/v1/plans/${slug}`)).data.plan.preview_url as string | null;

  it("shows the name, organiser and dates to chat apps without running the page", async () => {
    const { slug } = await make();
    w.db.insert(accounts).values({ id: "acct_host", displayName: "Morgan" } as typeof accounts.$inferInsert).run();
    w.db.update(plans).set({ ownerAccountId: "acct_host" }).where(eq(plans.slug, slug)).run();
    for (const agent of ["WhatsApp/2.24.1 A", "facebookexternalhit/1.1 Facebot Twitterbot/1.0"]) {
      const { html } = await bot(`/p/${slug}`, agent);
      expect(tag(html, "og:title")).toBe("Beach Day");
      expect(tag(html, "og:description")).toMatch(/^Morgan&#39;s invite · .*27 Dec.*10 Jan.*\. Which days might work/);
      expect(tag(html, "og:image")).toMatch(/^https?:\/\/.*\/assets\/preview-sun-1\.png$/);
      expect([tag(html, "og:image:width"), tag(html, "og:image:height"), tag(html, "twitter:card"), tag(html, "og:site_name")]).toEqual(["1200", "630", "summary_large_image", "Time Finder"]);
      expect(tag(html, "og:url")).toMatch(new RegExp(`/p/beach-day-${slug}$`));
    }
  });

  it("never shows who's coming, the place, or a made-up account name", async () => {
    const { slug } = await make({ location_name: "Bronte" });
    w.db.insert(accounts).values({ id: "acct_new", displayName: "Time Finder 1a2b3c4d" } as typeof accounts.$inferInsert).run();
    w.db.update(plans).set({ ownerAccountId: "acct_new" }).where(eq(plans.slug, slug)).run();
    await join(client(w.app), `/api/v1/plans/${slug}`, "Zebedee");
    const { html } = await bot(`/p/${slug}`);
    expect(html).not.toMatch(/Bronte|Zebedee|1a2b3c4d/);
    expect(tag(html, "og:description")).toMatch(/^You&#39;re invited · /);
  });

  it("treats an event's name as plain text", async () => {
    const { slug } = await make({ title: `"><script>alert(1)</script> $& $'` });
    const { html } = await bot(`/p/${slug}`);
    expect(html).not.toContain("<script>alert");
    expect(tag(html, "og:title")).toBe("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; $&amp; $&#39;");
    expect(html.match(/<\/html>/g) ?? [1]).toHaveLength(1);
  });

  it("makes readable links, and finds the event by the random end", async () => {
    expect(["Beach Day @ Cronulla!", "Café Zoë's", "🎉", "日本", "A very long event name that keeps going", "x".repeat(40)].map(slugName))
      .toEqual(["beach-day-cronulla", "cafe-zoes", "", "", "a-very-long-event-name", "x".repeat(24)]);
    expect(linkName({ slug: "abc", title: "🎉", locked: false })).toBe("abc");
    const { slug, links } = await make();
    expect(slug).toMatch(/^[0-9A-Za-z]{16}$/);
    expect(links.public).toMatch(new RegExp(`/p/beach-day-${slug}$`));
    await org.patch(`/api/v1/plans/${slug}`, { title: "Pool Day" });
    for (const path of [slug, `beach-day-${slug}`, `pool-day-${slug}`]) expect((await bot(`/p/${path}`)).status).toBe(200);
    for (const path of ["beach-day", `beach-day-${slug.slice(0, 15)}`, "beach-day-"]) expect((await bot(`/p/${path}`)).status).toBe(404);
  });

  it("gives nothing away once there's a password, even from a link or picture already shared", async () => {
    const { slug } = await make({ preview: "beach" });
    await put(slug, jpeg());
    const picture = `/${await own(slug)}`;
    expect((await w.app.request(picture)).status).toBe(200);
    await org.put(`/api/v1/plans/${slug}/password`, { password: "sesame seeds", ask_everyone: false });
    const old = await bot(`/p/beach-day-${slug}?welcome=1`);
    expect([old.status, old.to]).toEqual([302, `/p/${slug}?welcome=1`]);
    const { html } = await bot(`/p/${slug}`);
    expect(html).not.toMatch(/beach|27 Dec|preview\//i);
    expect([tag(html, "og:title"), tag(html, "og:image")?.split("/").pop()]).toEqual(["You&#39;re invited", "preview-sun-1.png"]);
    expect((await w.app.request(picture)).status).toBe(404);
    const listed = (await org.get("/api/v1/plans")).data.find((p: { slug: string }) => p.slug === slug);
    expect(listed.links.public).toMatch(new RegExp(`/p/${slug}$`));
    expect(JSON.stringify(listed)).not.toMatch(/password|scrypt|argon/i);
  });

  it("lets the organiser choose a ready-made picture, and has a file for each", async () => {
    const { slug } = await make({ preview: "bbq" });
    expect(tag((await bot(`/p/${slug}`)).html, "og:image")).toMatch(/preview-bbq-1\.png$/);
    await org.patch(`/api/v1/plans/${slug}`, { preview: "logo" });
    const { html } = await bot(`/p/${slug}`);
    expect([tag(html, "twitter:card"), tag(html, "og:image:width")]).toEqual(["summary", "512"]);
    for (const bad of ["own", "../x", ""]) expect((await org.patch(`/api/v1/plans/${slug}`, { preview: bad })).status).toBe(400);
    const size = (file: string) => { const b = readFileSync(new URL(`../../web/public/assets/${file}`, import.meta.url)); return [b.readUInt32BE(16), b.readUInt32BE(20), b.length < 300_000]; };
    for (const id of Object.keys(PREVIEW_PICTURES)) expect(size(id === "logo" ? "icon-512.png" : `preview-${id}-1.png`)).toEqual(id === "logo" ? [512, 512, true] : [1200, 630, true]);
  });

  it("strips hidden details from an uploaded photo and changes its address each time", async () => {
    const { slug } = await make();
    expect((await put(slug, jpeg())).status).toBe(200);
    const first = (await own(slug))!;
    expect(tag((await bot(`/p/${slug}`)).html, "og:image")).toMatch(new RegExp(`/${first}$`));
    const r = await w.app.request(`/${first}`);
    expect([r.headers.get("content-type"), r.headers.get("x-content-type-options")]).toEqual(["image/jpeg", "nosniff"]);
    const saved = Buffer.from(await r.arrayBuffer());
    expect(saved.toString("latin1")).not.toContain("SECRET");
    expect([...saved.subarray(-10)]).toEqual([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4, 0xff, 0xd9]);
    await put(slug, jpeg());
    expect(await own(slug)).not.toBe(first);
    expect((await w.app.request(`/${first}`)).status).toBe(404);
  });

  it("turns away anything that isn't a 1200 by 630 JPEG", () => {
    const good = jpeg();
    expect(cleanPicture(good)).not.toBeNull();
    for (const bad of [jpeg(1201), jpeg(1200, 631), good.subarray(0, 60), good.subarray(0, good.length - 12), jpeg(1200, 630, PREVIEW_MAX_BYTES), Uint8Array.from(text("<svg onload=alert(1)>")), new Uint8Array(0), Uint8Array.of(0xff, 0xd8, 0xff, 0xd9)])
      expect(cleanPicture(bad)).toBeNull();
    for (let n = 0; n < good.length; n++) cleanPicture(good.subarray(0, n)); // cut short anywhere, it must still finish
  });

  it("only lets the organiser upload, and only the site's admin remove", async () => {
    const { slug } = await make(), guest = client(w.app);
    await join(guest, `/api/v1/plans/${slug}`, "Sam");
    expect((await put(slug, jpeg(), guest)).status).toBe(403);
    expect((await put(slug, jpeg(), org, "image/svg+xml")).status).toBe(400);
    expect((await put(slug, new Uint8Array(PREVIEW_MAX_BYTES + 1))).status).toBe(413);
    await put(slug, jpeg());
    expect((await guest.get(`/api/v1/plans/${slug}`)).data.plan.preview_url).toBeNull();
    expect((await guest.get("/api/v1/admin/pictures")).status).toBe(401);
    const [pic] = (await org.get("/api/v1/admin/pictures")).data;
    expect(pic.title).toBe("Beach Day");
    expect((await guest.del(`/api/v1/admin/pictures/${pic.id}`)).status).toBe(401);
    expect((await org.del(`/api/v1/admin/pictures/${pic.id}`)).status).toBe(200);
    expect(tag((await bot(`/p/${slug}`)).html, "og:image")).toMatch(/preview-sun-1\.png$/);
  });

  it("deletes the photo when a ready-made picture is picked or the event goes", async () => {
    const { slug } = await make(), count = () => (w.db.$client.prepare("SELECT count(*) n FROM plan_pictures").get() as { n: number }).n;
    await put(slug, jpeg());
    expect(count()).toBe(1);
    await org.patch(`/api/v1/plans/${slug}`, { preview: "hike" });
    expect(count()).toBe(0);
    await put(slug, jpeg());
    await org.del(`/api/v1/plans/${slug}`);
    expect(count()).toBe(0);
  });
});
