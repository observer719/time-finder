import { useState } from "preact/hooks";
import { api } from "../lib/api";

type Link = { href: string; text: string };
const notes = ["I’ll bring\nthe snacks!", "I’ve got\ntwo seats!", "I’ll make\na playlist!", "Drinks\nare on me!", "Save me\na seat!"];

/** The sticky note by the sample calendar (A36 in docs/AMENDMENTS.md). */
export function Note({ show }: { show: (links: Link[]) => void }) {
  const [sample, setSample] = useState(() => Math.floor(Math.random() * notes.length)), [text, setText] = useState(""), [liked, setLiked] = useState(false);
  const save = async () => {
    const code = text.trim();
    if (!code) return;
    try {
      const r = await api<{ go: string | null; links: Link[] }>("POST", "/open", { code });
      if (r.go) return location.assign(document.baseURI.replace(/\/$/, "") + r.go);
      if (r.links.length === 1) return location.assign(r.links[0].href);
      setText("");
      if (r.links.length) return show(r.links);
      setLiked(true);
      setTimeout(() => setLiked(false), 2000);
    } catch { /* The note just stays as it is. */ }
  };
  return (
    <div class="postit">
      <textarea aria-label="Note" rows={2} maxLength={300} placeholder={notes[sample]} value={text} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellcheck={false} enterkeyhint="done"
        onInput={(e) => setText(e.currentTarget.value)}
        onBlur={() => text || setSample((sample + 1) % notes.length)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); void save(); } }} />
      <span aria-hidden="true">{liked ? "♥" : "♡"}</span>
    </div>
  );
}
