import { PageLoading } from "../components/Brand";
import { useEffect, useState } from "preact/hooks";
import { api, setAdminSecret } from "../lib/api";
import { PlanPage } from "./Plan";
import { AdminPlanPage } from "./AdminPlan";

type Tab = "summary" | "edit";
const tabNow = (): Tab => (new URLSearchParams(location.search).get("tab") === "edit" ? "edit" : "summary");

/**
 * One link for everyone (AMENDMENTS A7). Friends get the event page. The signed-in organiser gets the
 * same page first, so they can pick their own days, with a second tab for changing the event (A45).
 * The tab is in the address (?tab=edit), so reload, back and bookmarks keep it. Guests never see tabs.
 */
export function PlanEntry({ slug }: { slug: string }) {
  const [organiser, setOrganiser] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>(tabNow);
  const address = (t: Tab) => location.pathname + (t === "edit" ? "?tab=edit" : "");
  const open = (t: Tab) => { if (t !== tabNow()) history.pushState(null, "", address(t)); setTab(t); window.scrollTo(0, 0); };
  const pickDays = () => {
    open("summary");
    // The summary loads its own data, so wait for its calendar.
    let tries = 0;
    const find = () => { const el = document.getElementById("dates"); if (el) { el.scrollIntoView({ block: "start" }); el.focus({ preventScroll: true }); } else if (tries++ < 100) window.setTimeout(find, 50); };
    window.setTimeout(find, 50);
  };
  useEffect(() => {
    const back = () => setTab(tabNow());
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);

  useEffect(() => {
    // Old organiser links carried a per-plan secret in the #fragment: keep it for this tab only, then hide it.
    const secret = location.hash.slice(1);
    if (secret) { sessionStorage.setItem(`cl_admin_${slug}`, secret); history.replaceState(null, "", location.pathname + location.search); }
    const stored = sessionStorage.getItem(`cl_admin_${slug}`);
    setAdminSecret(stored);
    // view.admin covers the site organiser, an old admin secret, and the free account that owns the plan (A11).
    api<{ admin: boolean }>("GET", `/plans/${slug}`)
      .then((r) => setOrganiser(r.admin))
      .catch(() => setOrganiser(!!stored));
  }, [slug]);

  if (organiser === null) return <PageLoading />;
  if (!organiser) return <PlanPage slug={slug} />;

  return (
    <>
      <nav class="wrap modebar" aria-label="Event pages">
        <span class="small muted">You're the organiser</span>
        <div class="tabs">
          {([["summary", "Event summary"], ["edit", "Edit view"]] as const).map(([t, name]) =>
            <a key={t} class={`btn small ${tab === t ? "soft" : "ghost"}`} aria-current={tab === t ? "page" : undefined} href={address(t)}
              onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); open(t); }}>{name}</a>)}
        </div>
      </nav>
      {tab === "edit" ? <AdminPlanPage slug={slug} onPickDays={pickDays} /> : <PlanPage slug={slug} />}
    </>
  );
}
