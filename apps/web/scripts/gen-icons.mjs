// Genere les icones PNG de la PWA sans aucune dependance externe.
//   node scripts/gen-icons.mjs
// Produit public/icons/{icon-192,icon-512,maskable-512,apple-touch-icon}.png

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

const BRAND = [31, 168, 85]; // #1fa855
const WHITE = [255, 255, 255];

/* ---------------------------- encodeur PNG ---------------------------- */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // profondeur 8 bits
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Chaque scanline est prefixee de son octet de filtre (0 = aucun).
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------------------------- dessin ---------------------------- */

function createCanvas(size) {
  const px = Buffer.alloc(size * size * 4);
  const set = (x, y, [r, g, b], a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    // Composition alpha simple sur le fond deja pose.
    const inv = 1 - a / 255;
    px[i] = Math.round(r * (a / 255) + px[i] * inv);
    px[i + 1] = Math.round(g * (a / 255) + px[i + 1] * inv);
    px[i + 2] = Math.round(b * (a / 255) + px[i + 2] * inv);
    px[i + 3] = Math.max(px[i + 3], a);
  };
  return { px, set };
}

/** Couverture d'un pixel par un disque — donne des bords lisses. */
function diskCoverage(x, y, cx, cy, r) {
  const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
  if (d <= r - 0.75) return 1;
  if (d >= r + 0.75) return 0;
  return (r + 0.75 - d) / 1.5;
}

function roundedRectCoverage(x, y, x0, y0, x1, y1, radius) {
  const px = x + 0.5;
  const py = y + 0.5;
  if (px < x0 - 1 || px > x1 + 1 || py < y0 - 1 || py > y1 + 1) return 0;

  const cx = Math.min(Math.max(px, x0 + radius), x1 - radius);
  const cy = Math.min(Math.max(py, y0 + radius), y1 - radius);
  const d = Math.hypot(px - cx, py - cy);
  if (d <= radius - 0.75) return 1;
  if (d >= radius + 0.75) return 0;
  return (radius + 0.75 - d) / 1.5;
}

/** Remplit un triangle, anticrenele par sur-echantillonnage 3x3. */
function fillTriangle(set, size, [a, b, c], color) {
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])) - 1);
  const maxX = Math.min(size - 1, Math.ceil(Math.max(a[0], b[0], c[0])) + 1);
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])) - 1);
  const maxY = Math.min(size - 1, Math.ceil(Math.max(a[1], b[1], c[1])) + 1);

  const side = (p, q, r) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      let hits = 0;
      for (let sy = 0; sy < 3; sy += 1) {
        for (let sx = 0; sx < 3; sx += 1) {
          const pt = [x + (sx + 0.5) / 3, y + (sy + 0.5) / 3];
          const d1 = side(a, b, pt);
          const d2 = side(b, c, pt);
          const d3 = side(c, a, pt);
          const neg = d1 < 0 || d2 < 0 || d3 < 0;
          const pos = d1 > 0 || d2 > 0 || d3 > 0;
          if (!(neg && pos)) hits += 1;
        }
      }
      if (hits > 0) set(x, y, color, Math.round((255 * hits) / 9));
    }
  }
}

/**
 * Icone : carre arrondi vert + bulle de discussion blanche avec sa
 * pointe en bas a gauche. `padding` sert a la variante maskable, dont
 * les bords peuvent etre rognes par le systeme.
 */
function drawIcon(size, padding = 0) {
  const { px, set } = createCanvas(size);
  const s = size;
  const p = Math.round(s * padding);

  // Fond
  for (let y = 0; y < s; y += 1) {
    for (let x = 0; x < s; x += 1) {
      const a = roundedRectCoverage(x, y, p, p, s - p, s - p, (s - 2 * p) * 0.22);
      if (a > 0) set(x, y, BRAND, Math.round(255 * a));
    }
  }

  // Bulle
  const inner = s - 2 * p;
  const bx0 = p + inner * 0.2;
  const by0 = p + inner * 0.22;
  const bx1 = p + inner * 0.8;
  const by1 = p + inner * 0.66;
  const radius = inner * 0.11;

  for (let y = 0; y < s; y += 1) {
    for (let x = 0; x < s; x += 1) {
      const a = roundedRectCoverage(x, y, bx0, by0, bx1, by1, radius);
      if (a > 0) set(x, y, WHITE, Math.round(255 * a));
    }
  }

  // Pointe de la bulle : triangle qui part du bord bas et descend a
  // gauche. On chevauche le bord de 2 px pour eviter toute couture.
  const tail = [
    [bx0 + inner * 0.06, by1 - 2],
    [bx0 + inner * 0.3, by1 - 2],
    [bx0 - inner * 0.02, by1 + inner * 0.17],
  ];
  fillTriangle(set, s, tail, WHITE);

  // Trois points dans la bulle
  const dotY = (by0 + by1) / 2;
  const dotR = inner * 0.035;
  for (const k of [-1, 0, 1]) {
    const dotX = (bx0 + bx1) / 2 + k * inner * 0.15;
    for (let y = 0; y < s; y += 1) {
      for (let x = 0; x < s; x += 1) {
        const a = diskCoverage(x, y, dotX, dotY, dotR);
        if (a > 0) set(x, y, BRAND, Math.round(255 * a));
      }
    }
  }

  return encodePng(s, s, px);
}

/* ---------------------------- sortie ---------------------------- */

mkdirSync(OUT_DIR, { recursive: true });

const files = [
  ['icon-192.png', drawIcon(192)],
  ['icon-512.png', drawIcon(512)],
  // Zone de securite maskable : le motif reste dans les 80 % centraux.
  ['maskable-512.png', drawIcon(512, 0.1)],
  ['apple-touch-icon.png', drawIcon(180)],
];

for (const [name, buf] of files) {
  writeFileSync(join(OUT_DIR, name), buf);
  console.log(`  ✓ public/icons/${name}  (${(buf.length / 1024).toFixed(1)} Ko)`);
}
console.log('\nIcones generees.');
