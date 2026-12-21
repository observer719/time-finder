/** Eight pastel sticker colours: [fill, ink]. Ink is chosen for WCAG AA contrast on the fill. */
export const STICKER_COLOURS = {
  peach: ["#f6b89c", "#5a2412"],
  mint: ["#9fdcc4", "#103d2e"],
  sky: ["#a9c8ef", "#142f52"],
  lilac: ["#cdb8ef", "#33195c"],
  rose: ["#f3b3c8", "#5c1430"],
  lemon: ["#f4e08e", "#4a3b00"],
  sage: ["#b9d59a", "#28400f"],
  slate: ["#b4bfd0", "#1e2838"],
} as const;
export type StickerColour = keyof typeof STICKER_COLOURS;
export const STICKER_COLOUR_NAMES = Object.keys(STICKER_COLOURS) as StickerColour[];

export const NOTE_COLOURS = ["yellow", "pink", "blue", "green", "lilac", "orange"] as const;
export type NoteColour = (typeof NOTE_COLOURS)[number];

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("en", { granularity: "grapheme" }) : null;

export function graphemes(s: string): string[] {
  if (segmenter) return [...segmenter.segment(s)].map((x) => x.segment);
  return [...s];
}

export function isSingleEmoji(s: string): boolean {
  const g = graphemes(s);
  return g.length === 1 && /\p{Extended_Pictographic}/u.test(g[0]);
}

/** "Alex Brown" -> "AB", "alex" -> "A", "Mary-Jane O'Neil" -> "MO" */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => graphemes(w)[0] ?? "");
  const s = letters.join("").toUpperCase();
  return s || "?";
}

/** Colour chosen from the name, so the same name always gets the same colour. */
export function colourFor(name: string): StickerColour {
  let h = 2166136261;
  for (const ch of name.trim().toLowerCase()) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return STICKER_COLOUR_NAMES[h % STICKER_COLOUR_NAMES.length];
}

/** Fixed tilt per person (-8..8 degrees) so stickers never jump around. */
export function tiltFor(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (Math.abs(h) % 17) - 8;
}

/**
 * A15: sticker shapes, so people differ by shape as well as colour (and colour-blind friends can
 * still tell stickers apart). 8 colours x 6 shapes = 48 distinct stickers per plan.
 */
export const STICKER_SHAPES = ["circle", "square", "leaf", "blob", "arch", "drop"] as const;
export type StickerShape = (typeof STICKER_SHAPES)[number];

function hashName(name: string): number {
  let h = 2166136261;
  for (const ch of name.trim().toLowerCase()) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * A15: pick a colour and shape for a new person that nobody on the plan has yet: the least-used
 * colour, then the least-used shape, preferring a combination that's still free. Ties go by name
 * so the choice is stable. A colour the person picked themselves is kept.
 */
export function distinctSticker(
  name: string,
  taken: { colour: string; shape: string }[],
  wantColour?: StickerColour,
): { colour: StickerColour; shape: StickerShape } {
  const h = hashName(name);
  const used = new Set(taken.map((t) => `${t.colour}|${t.shape}`));
  const colourUse = (c: string) => taken.filter((t) => t.colour === c).length;
  const shapeUse = (sh: string) => taken.filter((t) => t.shape === sh).length;
  const rot = <T,>(xs: readonly T[], k: number) => xs.map((_, i) => xs[(i + k) % xs.length]);
  const colours = wantColour ? [wantColour] : [...rot(STICKER_COLOUR_NAMES, h % STICKER_COLOUR_NAMES.length)].sort((a, b) => colourUse(a) - colourUse(b));
  const shapes = rot(STICKER_SHAPES, (h >>> 8) % STICKER_SHAPES.length);
  for (const c of colours) {
    const free = [...shapes].filter((sh) => !used.has(`${c}|${sh}`)).sort((a, b) => shapeUse(a) - shapeUse(b));
    if (free.length) return { colour: c, shape: free[0] };
  }
  return { colour: colours[0], shape: [...shapes].sort((a, b) => shapeUse(a) - shapeUse(b))[0] };
}
