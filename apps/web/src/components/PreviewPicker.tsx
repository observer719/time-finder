import { useEffect, useState } from "preact/hooks";
import { PREVIEW_MAX_BYTES, PREVIEW_PICTURES, PREVIEW_VERSION } from "@timefinder/shared";
import { ApiErr, href } from "../lib/api";

const W = 1200, H = 630;
const thumb = (id: string) => href(id === "logo" ? "/assets/icon-180.png" : `/assets/thumb-${id}-${PREVIEW_VERSION}.png`);

/** Crops and shrinks a photo to a link preview here in the browser, which also leaves its location and camera details behind. */
export async function shrinkPicture(file: Blob): Promise<Blob> {
  if (file.size > 30_000_000) throw new Error("That photo is over 30 MB. Try a smaller one.");
  const img = await createImageBitmap(file).catch(() => { throw new Error("That file isn't a photo we can use. Try a JPEG or PNG."); });
  const canvas = document.createElement("canvas"), k = Math.max(W / img.width, H / img.height);
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = "high";
  g.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
  img.close();
  for (const q of [0.85, 0.7, 0.55, 0.4, 0.25, 0.1]) {
    const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", q));
    if (out && out.size <= PREVIEW_MAX_BYTES) return out;
  }
  throw new Error("That photo has too much detail to shrink. Try another one.");
}

export async function uploadPicture(slug: string, jpeg: Blob) {
  const res = await fetch(href(`/api/v1/plans/${slug}/picture`), { method: "PUT", headers: { "content-type": "image/jpeg" }, body: jpeg, credentials: "same-origin" })
    .catch(() => { throw new ApiErr(0, "offline", "Can't reach Time Finder. Check your connection."); });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiErr(res.status, json?.error?.code ?? "error", json?.error?.message ?? "Something went wrong");
}

/** The picture chat apps show with the event's link (A47). `own` is the organiser's photo: an address, or a photo not sent yet. */
export function PreviewPicker({ value, own, locked, onPick, onPhoto }: {
  value: string; own: string | Blob | null; locked: boolean; onPick: (id: string) => void; onPhoto: (jpeg: Blob) => unknown;
}) {
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    if (!(own instanceof Blob)) return setLocal(null);
    const u = URL.createObjectURL(own); setLocal(u);
    return () => URL.revokeObjectURL(u);
  }, [own]);
  const photo = typeof own === "string" ? href(`/${own}`) : local;
  return (
    <fieldset class="previewPick">
      <legend>Link preview picture</legend>
      <small class="muted">{locked ? "Events with a password always show the \"When are you free?\" picture, with no name or dates." : "Chat apps show this with the event's name, your name and the dates. Links you've already sent may keep the old picture."}</small>
      {!locked && <div class="previewGrid">
        {Object.entries(PREVIEW_PICTURES).map(([id, label]) => (
          <label key={id} class={id === "logo" ? "logoPick" : ""}><input type="radio" name="preview" checked={value === id} onChange={() => onPick(id)} /><img src={thumb(id)} alt="" loading="lazy" width={180} height={95} /><span>{label}</span></label>
        ))}
        {photo && <label><input type="radio" name="preview" checked={value === "own"} onChange={() => {}} /><img src={photo} alt="" width={180} height={95} /><span>Your photo</span></label>}
      </div>}
      {!locked && <label class={`btn small upload ${busy ? "busy" : ""}`}>{busy ? "Adding…" : photo ? "Change your photo" : "Upload your own"}
        <input type="file" accept="image/*" disabled={busy} onChange={async (e) => {
          const input = e.currentTarget, file = input.files?.[0];
          if (!file) return;
          setBusy(true); setErr("");
          try { await onPhoto(await shrinkPicture(file)); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); input.value = ""; }
        }} />
      </label>}
      {!locked && <small class="muted">Anyone who gets the link can see your photo.</small>}
      {err && <p class="error" role="alert">{err}</p>}
    </fieldset>
  );
}
