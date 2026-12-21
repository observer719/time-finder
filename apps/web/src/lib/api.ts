/** Path prefix the app is served under (from the server-injected meta tag), '' in dev. */
export const BASE = (document.querySelector('meta[name="cl-base"]') as HTMLMetaElement | null)?.content ?? "";
export const href = (p: string) => `${BASE}${p}`;

export class ApiErr extends Error {
  constructor(public status: number, public code: string, message: string, public details?: any) {
    super(message);
  }
}

let adminSecret: string | null = null;
export function setAdminSecret(s: string | null) {
  adminSecret = s;
}

export async function api<T = any>(method: string, path: string, body?: unknown, opts: { ifMatch?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (adminSecret) headers["x-admin-secret"] = adminSecret;
  if (opts.ifMatch) headers["if-match"] = `"${opts.ifMatch}"`;
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin" });
  } catch {
    throw new ApiErr(0, "offline", "Can't reach Time Finder. Check your connection.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.error) throw new ApiErr(res.status, json?.error?.code ?? "error", json?.error?.message ?? "Something went wrong", json?.error?.details);
  return json.data as T;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/** Driving directions to a place, opened in the person's own maps app, which starts from wherever they are. */
export function directionsLinks(place: string, pin?: { lat: number; lon: number } | null): { app: string; url: string }[] {
  const at = pin ? `${pin.lat},${pin.lon}` : null;
  const q = at ?? encodeURIComponent(place);
  const apple = { app: "Apple Maps", url: `https://maps.apple.com/?daddr=${q}&dirflg=d` };
  const rest = [
    { app: "Google Maps", url: `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving` },
    { app: "Waze", url: `https://waze.com/ul?${at ? "ll" : "q"}=${q}&navigate=yes` },
  ];
  if (/iPhone|iPad|Macintosh/.test(navigator.userAgent)) return [apple, ...rest];
  // Android's geo: link opens whichever maps app the person has chosen.
  return /Android/.test(navigator.userAgent) ? [{ app: "My maps app", url: `geo:0,0?q=${q}${at && place ? `(${encodeURIComponent(place)})` : ""}` }, ...rest] : rest;
}

export const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
