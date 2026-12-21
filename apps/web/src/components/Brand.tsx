import { useEffect, useState } from "preact/hooks";

const system = matchMedia("(prefers-color-scheme: dark)");
function preferred() {
  try {
    const choice = localStorage.getItem("timefinder.theme");
    if (choice) return choice === "dark";
  } catch { /* Use the device setting when storage is unavailable. */ }
  return system.matches;
}

function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
applyTheme(preferred());

// MapLibre reads the palette when it creates its canvas.
export function useMapTheme() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setTheme(root.dataset.theme));
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return theme;
}

export function BrandTools({ account, plan }: { account: boolean; plan: boolean }) {
  const [dark, setDark] = useState(preferred);
  useEffect(() => {
    const sync = () => { applyTheme(preferred()); setDark(preferred()); };
    system.addEventListener("change", sync);
    return () => system.removeEventListener("change", sync);
  }, []);
  function toggle() {
    applyTheme(!dark);
    setDark(!dark);
    try { localStorage.setItem("timefinder.theme", dark ? "light" : "dark"); } catch { /* Session only. */ }
  }
  return (
    <>
      <button class="themeSwitch" aria-label="Dark mode" aria-pressed={dark} onClick={toggle}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          {dark ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></> : <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z"/>}
        </svg>
      </button>
      {plan && <a class="accountLink" href={account ? location.pathname : location.pathname + "?view=account"}>{account ? "Back to event" : "My account"}</a>}
    </>
  );
}

export function PageLoading() {
  return <main class="wrap pageLoading"><p class="muted" role="status">Loading…</p></main>;
}
