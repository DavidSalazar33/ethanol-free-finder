// Generates maskable PNG app icons (192 & 512) without external deps.
// Draws a green tile with a simple white fuel-pump glyph.
import zlib from "zlib";
import { writeFileSync, mkdirSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, "..", "public");
mkdirSync(outDir, { recursive: true });

const BG = [46, 160, 67]; // accent green
const FG = [255, 255, 255]; // white glyph

function roundedRect(x, y, w, h, nx, ny, rw, rh, r) {
  // Is normalized point (nx,ny) inside rounded rect [x,x+w]x[y,y+h] (all normalized)?
  if (nx < x || nx > x + w || ny < y || ny > y + h) return false;
  const dxL = x + r - nx,
    dxR = nx - (x + w - r);
  const dyT = y + r - ny,
    dyB = ny - (y + h - r);
  const cx = Math.max(dxL, dxR, 0);
  const cy = Math.max(dyT, dyB, 0);
  return cx * cx + cy * cy <= r * r;
}

function glyph(nx, ny) {
  // Fuel pump: tank body + nozzle, drawn in normalized [0,1] space.
  const body = roundedRect(0.30, 0.26, 0.26, 0.50, nx, ny, 0, 0, 0.05);
  const display = roundedRect(0.34, 0.31, 0.18, 0.12, nx, ny, 0, 0, 0.02);
  const base = nx >= 0.27 && nx <= 0.59 && ny >= 0.76 && ny <= 0.80;
  const hose = nx >= 0.56 && nx <= 0.60 && ny >= 0.38 && ny <= 0.58;
  const spout = nx >= 0.60 && nx <= 0.68 && ny >= 0.34 && ny <= 0.42;
  const cap = nx >= 0.66 && nx <= 0.70 && ny >= 0.26 && ny <= 0.42;
  // display is a "cut-out" (back to green) inside the body
  if (display) return false;
  return body || base || hose || spout || cap;
}

function makePng(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1)); // +1 filter byte per row
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0 (none)
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;
      const isFg = glyph(nx, ny);
      const [r, g, b] = isFg ? FG : BG;
      const p = rowStart + 1 + x * 4;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
      raw[p + 3] = 255;
    }
  }

  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const size of [192, 512]) {
  const png = makePng(size);
  writeFileSync(join(outDir, `icon-${size}.png`), png);
  console.log(`wrote public/icon-${size}.png (${png.length} bytes)`);
}
