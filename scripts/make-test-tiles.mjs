// Writes a tiny, valid PMTiles v3 file with no tiles, so browser tests can run the tiled map code
// (MapLibre, markers, pins) without the real 0.6 GB map extract. The map itself draws only its background.
import fs from "node:fs";
import path from "node:path";

const out = process.argv[2] ?? "tmp/test-tiles/basemap.pmtiles";
const meta = Buffer.from(JSON.stringify({ name: "e2e-empty", vector_layers: [] }));
const dir = Buffer.from([0]); // root directory: zero entries
const h = Buffer.alloc(127);
h.write("PMTiles", 0, "ascii");
h.writeUInt8(3, 7);
let o = 8;
const u64 = (n) => { h.writeBigUInt64LE(BigInt(n), o); o += 8; };
u64(127); u64(dir.length); // root dir
u64(127 + dir.length); u64(meta.length); // metadata
u64(0); u64(0); // leaf dirs
u64(127 + dir.length + meta.length); u64(0); // tile data
u64(0); u64(0); u64(0); // addressed tiles, entries, contents
h.writeUInt8(1, o++); // clustered
h.writeUInt8(1, o++); // internal compression: none
h.writeUInt8(1, o++); // tile compression: none
h.writeUInt8(1, o++); // tile type: mvt
h.writeUInt8(0, o++); h.writeUInt8(14, o++); // min/max zoom
for (const v of [-180, -85, 180, 85]) { h.writeInt32LE(Math.round(v * 1e7), o); o += 4; }
h.writeUInt8(0, o++); h.writeInt32LE(0, o); o += 4; h.writeInt32LE(0, o); o += 4;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([h, dir, meta]));
console.log(`wrote ${out} (${127 + dir.length + meta.length} bytes)`);
