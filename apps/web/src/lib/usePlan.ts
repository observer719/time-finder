import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { api, ApiErr } from "./api";
import type { PlanView } from "./types";

/** Loads a plan view and refreshes it every 20 s while the tab is visible. */
export function usePlan(slug: string, pause: () => boolean) {
  const [view, setView] = useState<PlanView | null>(null);
  const [error, setError] = useState<ApiErr | null>(null);
  const pauseRef = useRef(pause);
  pauseRef.current = pause;
  const load = useCallback(async () => {
    try {
      const v = await api<PlanView>("GET", `/plans/${slug}`);
      setView(v);
      setError(null);
      return v;
    } catch (e) {
      setError(e as ApiErr);
      // A37: locked or removed while the page was open, so stop showing the plan.
      if (["password_needed", "removed"].includes((e as ApiErr).code)) setView(null);
      return null;
    }
  }, [slug]);
  useEffect(() => {
    load();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible" && !pauseRef.current()) load();
    }, 20000);
    const onVis = () => document.visibilityState === "visible" && !pauseRef.current() && load();
    document.addEventListener("visibilitychange", onVis);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [load]);
  return { view, setView, error, reload: load };
}
