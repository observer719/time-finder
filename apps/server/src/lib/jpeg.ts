import { PREVIEW_MAX_BYTES } from "@timefinder/shared";

// The parts of a JPEG needed to draw it. Everything else (location, camera, comments, other files stuck on) is dropped.
const KEEP = new Set([0xc0, 0xc1, 0xc2, 0xc4, 0xdb, 0xdd]);
const JFIF = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];

/**
 * Rebuilds an uploaded 1200 x 630 JPEG from only its picture data (A47). The organiser's browser has already resized
 * it, but nothing from a browser is trusted. Returns null when it isn't exactly that.
 */
export function cleanPicture(b: Uint8Array): Uint8Array | null {
  if (b.length > PREVIEW_MAX_BYTES || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts: Uint8Array[] = [Uint8Array.of(0xff, 0xd8, ...JFIF)];
  let i = 2, sized = false, scans = 0;
  while (i + 3 < b.length || (b[i] === 0xff && b[i + 1] === 0xd9)) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd9) return sized && scans ? Buffer.concat([...parts, Uint8Array.of(0xff, 0xd9)]) : null;
    const end = i + 2 + ((b[i + 2] << 8) | b[i + 3]);
    if (end < i + 4 || end > b.length) return null;
    if (m >= 0xc0 && m <= 0xc2) {
      const height = (b[i + 5] << 8) | b[i + 6], width = (b[i + 7] << 8) | b[i + 8];
      if (sized || b[i + 4] !== 8 || width !== 1200 || height !== 630 || ![1, 3].includes(b[i + 9])) return null;
      sized = true;
    }
    if (m === 0xda) {
      if (!sized || ++scans > 100) return null;
      let j = end;
      // Picture data runs until the next real marker: FF 00 is an escaped FF, and D0 to D7 are restart marks.
      while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] !== 0 && !(b[j + 1] >= 0xd0 && b[j + 1] <= 0xd7))) j++;
      parts.push(b.subarray(i, j));
      i = j;
      continue;
    }
    if (KEEP.has(m)) parts.push(b.subarray(i, end));
    else if (!((m >= 0xe0 && m <= 0xef) || m === 0xfe)) return null;
    i = end;
  }
  return null;
}
