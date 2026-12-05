// Генерация PNG-иконок трея без внешних зависимостей (ручной PNG-энкодер).
// Точка-«пульс» в фирменном цвете #22e5d2. Запуск: npm run icon
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CRC_TABLE = (() => {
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
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function png(size, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  let o = 0;
  for (let y = 0; y < size; y++) {
    raw[o++] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      raw[o++] = rgba[i];
      raw[o++] = rgba[i + 1];
      raw[o++] = rgba[i + 2];
      raw[o++] = rgba[i + 3];
    }
  }
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeIcon(size) {
  const rgba = new Uint8Array(size * size * 4);
  const c = (size - 1) / 2;
  const rOut = size * 0.42;
  const rIn = size * 0.28;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      let a = 0;
      if (d <= rOut - 1) a = 255;
      else if (d < rOut + 1) a = Math.round((255 * (rOut - d)) / 2);
      a = Math.max(0, Math.min(255, a));
      let cr = 0x22, cg = 0xe5, cb = 0xd2; // #22e5d2
      const inner = d <= rIn - 1 ? 1 : d < rIn + 1 ? (rIn - d) / 2 : 0;
      if (inner > 0) { cr = 0x0b; cg = 0x2e; cb = 0x2b; }
      const i = (y * size + x) * 4;
      rgba[i] = cr; rgba[i + 1] = cg; rgba[i + 2] = cb; rgba[i + 3] = a;
    }
  }
  return png(size, Buffer.from(rgba));
}

mkdirSync("assets", { recursive: true });
writeFileSync(join("assets", "tray-icon-16.png"), makeIcon(16));
writeFileSync(join("assets", "tray-icon-32.png"), makeIcon(32));
writeFileSync(join("assets", "tray-icon-256.png"), makeIcon(256));
console.log("OK: assets/tray-icon-{16,32,256}.png");
