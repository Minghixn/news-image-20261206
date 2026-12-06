// THE WORLD TODAY — Sunday 6 December 2026.
//
// A newspaper front page summing up 6 December 2026's world news in one
// image. main.ts (Node 22+, standard library only) draws the whole page
// pixel by pixel — a hand-made 5x7 bitmap font and simple vector scenes —
// and writes /output/entry.png (1024x1024). Deterministic: no clock, no
// randomness, no network at runtime, no dependencies. Two runs produce
// byte-identical output.
//
// Run locally:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;

// ---- palette -------------------------------------------------------------
const PAPER = [246, 241, 229];
const INK = [22, 22, 22];
const RED = [163, 24, 30];
const BLUE = [28, 58, 92];
const SKY = [126, 168, 205];
const SKY_DUSK = [214, 148, 92];
const SEA = [38, 84, 124];
const SAND = [214, 196, 158];
const GREY = [96, 96, 96];
const LIGHT_GREY = [196, 196, 196];
const WHITE = [250, 250, 248];
const ORANGE = [224, 110, 30];
const FLAME = [240, 178, 44];
const DARK = [30, 30, 34];
const GREEN = [28, 110, 66];
const GOLD = [212, 175, 55];

// ---- canvas --------------------------------------------------------------
const px = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) {
  px[i * 3] = PAPER[0];
  px[i * 3 + 1] = PAPER[1];
  px[i * 3 + 2] = PAPER[2];
}

function set(x: number, y: number, c: number[]): void {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  px[o] = c[0]!;
  px[o + 1] = c[1]!;
  px[o + 2] = c[2]!;
}

function fillRect(x: number, y: number, w: number, h: number, c: number[]): void {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w);
  const y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const o = (yy * W + xx) * 3;
      px[o] = c[0]!;
      px[o + 1] = c[1]!;
      px[o + 2] = c[2]!;
    }
  }
}

function hline(x: number, y: number, w: number, c: number[]): void {
  fillRect(x, y, w, 1, c);
}

function vline(x: number, y: number, h: number, c: number[]): void {
  fillRect(x, y, 1, h, c);
}

function line(x0: number, y0: number, x1: number, y1: number, c: number[]): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    set(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: number[]): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r) set(cx + x, cy + y, c);
    }
  }
}

function fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: number[]): void {
  const minX = Math.max(0, Math.min(x0, x1, x2));
  const maxX = Math.min(W - 1, Math.max(x0, x1, x2));
  const minY = Math.max(0, Math.min(y0, y1, y2));
  const maxY = Math.min(H - 1, Math.max(y0, y1, y2));
  const d = (ax: number, ay: number, bx: number, by: number, px_: number, py: number): number =>
    (px_ - bx) * (ay - by) - (ax - bx) * (py - by);
  const area = d(x0, y0, x1, y1, x2, y2);
  if (area === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = d(x1, y1, x2, y2, x, y);
      const w1 = d(x2, y2, x0, y0, x, y);
      const w2 = d(x0, y0, x1, y1, x, y);
      const inside =
        area > 0 ? w0 >= 0 && w1 >= 0 && w2 >= 0 : w0 <= 0 && w1 <= 0 && w2 <= 0;
      if (inside) set(x, y, c);
    }
  }
}

// ---- PNG encoder ---------------------------------------------------------
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE.push(c >>> 0);
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ---- 5x7 bitmap font (uppercase only; each glyph is 7 rows of 5 cells) ----
const FONT: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '##..#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '.##..', '.#...'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.#...'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  '&': ['.##..', '#..#.', '#..#.', '.#...', '#.#.#', '#..#.', '.##.#'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '#.##.', '#..##'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.#.#.', '.....', '.....', '.....', '.....'],
  '@': ['.###.', '#...#', '#.###', '#.#.#', '#.###', '#....', '.###.'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
};

function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale;
}

function drawText(x: number, y: number, text: string, scale: number, c: number[]): void {
  const s = text.toUpperCase();
  for (let i = 0; i < s.length; i++) {
    const g = FONT[s[i]!];
    if (!g) continue;
    for (let r = 0; r < 7; r++) {
      const row = g[r]!;
      for (let col = 0; col < 5; col++) {
        if (row[col] === '#') fillRect(x + i * 6 * scale + col * scale, y + r * scale, scale, scale, c);
      }
    }
  }
}

function drawTextCentered(cx: number, y: number, text: string, scale: number, c: number[]): void {
  drawText(cx - Math.floor(textWidth(text, scale) / 2), y, text, scale, c);
}

/** Wrap words to fit maxWidth px at the given scale; returns lines. */
function wrapText(text: string, scale: number, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const trial = cur === '' ? w : cur + ' ' + w;
    if (textWidth(trial, scale) <= maxWidth) {
      cur = trial;
    } else {
      if (cur !== '') lines.push(cur);
      cur = w;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

function drawPara(x: number, y: number, text: string, scale: number, maxWidth: number, c: number[], gap = 2): number {
  const lines = wrapText(text, scale, maxWidth);
  for (let i = 0; i < lines.length; i++) {
    drawText(x, y + i * (7 * scale + gap), lines[i]!, scale, c);
  }
  return y + lines.length * (7 * scale + gap);
}

// ---- scene helpers -------------------------------------------------------
function rule(x: number, y: number, w: number, thick = 2): void {
  fillRect(x, y, w, thick, INK);
}

function kicker(x: number, y: number, text: string): void {
  drawText(x, y, text, 1, RED);
}

/** A small US flag on a pole, at half-mast, against a dusk sky. */
function drawFlagScene(x: number, y: number, w: number, h: number): void {
  // dusk sky bands
  const bands = [SKY_DUSK, [226, 168, 110], [232, 190, 140], [238, 210, 170]];
  for (let i = 0; i < 4; i++) fillRect(x, y + Math.floor((h * i) / 4), w, Math.ceil(h / 4), bands[i]!);
  // low sun
  fillCircle(x + Math.floor(w * 0.72), y + Math.floor(h * 0.3), 26, FLAME);
  fillCircle(x + Math.floor(w * 0.72), y + Math.floor(h * 0.3), 18, [246, 214, 110]);
  // distant base buildings
  fillRect(x + 8, y + h - 78, 70, 78, [74, 74, 80]);
  fillRect(x + 86, y + h - 58, 52, 58, [74, 74, 80]);
  fillRect(x + w - 84, y + h - 66, 76, 66, [74, 74, 80]);
  // ground
  fillRect(x, y + h - 34, w, 34, [52, 48, 44]);
  // flag pole
  fillRect(x + 44, y + 14, 4, h - 40, INK);
  fillCircle(x + 46, y + 12, 4, GOLD);
  // flag at half-mast: 13 stripes simplified + blue canton
  const fx = x + 50;
  const fy = y + 34;
  const fw = 92;
  const fh = 48;
  for (let s = 0; s < 7; s++) {
    fillRect(fx, fy + s * 7, fw, 7, s % 2 === 0 ? RED : WHITE);
  }
  fillRect(fx, fy, 38, 26, BLUE);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) fillRect(fx + 4 + c * 9, fy + 4 + r * 8, 3, 3, WHITE);
  }
  // row of five silhouetted soldiers (firing squad), backs to viewer
  for (let i = 0; i < 5; i++) {
    const sx = x + 180 + i * 36;
    const sy = y + h - 96;
    fillCircle(sx + 8, sy, 8, DARK); // head
    fillRect(sx, sy + 9, 16, 34, DARK); // body
    fillRect(sx + 2, sy + 43, 5, 19, DARK); // legs
    fillRect(sx + 9, sy + 43, 5, 19, DARK);
    fillRect(sx + 12, sy + 16, 22, 3, DARK); // rifle held across
  }
}

/** A tanker on a burning sea at night. */
function drawTankerScene(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [18, 24, 34]); // night sky
  fillCircle(x + Math.floor(w * 0.8), y + 22, 14, [240, 226, 180]); // moon
  // sea
  fillRect(x, y + Math.floor(h * 0.55), w, h - Math.floor(h * 0.55), SEA);
  hline(x, y + Math.floor(h * 0.55), w, [120, 170, 210]);
  // tanker hull
  const hy = y + Math.floor(h * 0.42);
  fillRect(x + 30, hy, w - 90, 26, [40, 40, 46]);
  fillRect(x + w - 66, hy - 22, 34, 22, [40, 40, 46]); // bridge
  fillRect(x + w - 60, hy - 30, 6, 8, [40, 40, 46]);
  // deck containers
  fillRect(x + 44, hy - 12, 40, 12, [120, 60, 50]);
  fillRect(x + 90, hy - 12, 40, 12, [70, 100, 70]);
  fillRect(x + 136, hy - 12, 40, 12, [150, 130, 60]);
  // flames from the deck (kept inside the scene: tops at or below scene top)
  for (let i = 0; i < 4; i++) {
    const fx = x + 60 + i * 52;
    fillTriangle(fx, hy - 8, fx + 14, hy - 40, fx + 28, hy - 8, ORANGE);
    fillTriangle(fx + 6, hy - 8, fx + 14, hy - 28, fx + 22, hy - 8, FLAME);
  }
  // smoke
  fillCircle(x + 74, hy - 24, 9, GREY);
  fillCircle(x + 130, hy - 28, 11, GREY);
  fillCircle(x + 190, hy - 24, 9, GREY);
  fillCircle(x + 240, hy - 20, 7, GREY);
  // fire glow on the water
  fillRect(x + 50, hy + 28, 210, 4, ORANGE);
  fillRect(x + 70, hy + 36, 170, 3, FLAME);
}

/** A road tunnel mouth with fire glow and smoke. */
function drawTunnelScene(x: number, y: number, w: number, h: number): void {
  // rock face
  fillRect(x, y, w, h, [96, 88, 78]);
  fillRect(x, y, w, 10, [70, 64, 56]);
  // tunnel mouth (arch)
  const cx = x + Math.floor(w / 2);
  const ty = y + 12;
  fillRect(cx - 74, ty + 34, 148, h - 12 - 34, DARK);
  // arch top: semicircle of dark pixels
  for (let a = 0; a <= 180; a++) {
    const rad = (a * Math.PI) / 180;
    const px_ = cx + Math.floor(74 * Math.cos(rad));
    const py_ = ty + 34 - Math.floor(74 * Math.sin(rad));
    for (let d = 0; d < 34; d++) set(px_, py_ + d, DARK);
  }
  fillRect(cx - 74, ty + 34, 148, h - 12 - 34, DARK);
  // fire glow inside the mouth
  fillTriangle(cx - 40, y + h - 12, cx, y + h - 66, cx + 40, y + h - 12, ORANGE);
  fillTriangle(cx - 22, y + h - 12, cx, y + h - 48, cx + 22, y + h - 12, FLAME);
  // road leading out
  fillRect(cx - 26, y + h - 10, 52, 10, [60, 60, 60]);
  // smoke above the arch
  fillCircle(cx - 30, ty - 2, 12, LIGHT_GREY);
  fillCircle(cx + 6, ty - 8, 15, LIGHT_GREY);
  fillCircle(cx + 38, ty - 2, 11, LIGHT_GREY);
}

/** A small mountain with a mine entrance. */
function drawMineIcon(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [214, 196, 158]);
  fillTriangle(x + 6, y + h - 8, x + Math.floor(w / 2), y + 6, x + w - 6, y + h - 8, [110, 96, 78]);
  fillTriangle(x + Math.floor(w * 0.36), y + h - 8, x + Math.floor(w / 2), y + 6, x + Math.floor(w * 0.62), y + h - 8, [232, 226, 210]);
  fillRect(x + Math.floor(w / 2) - 16, y + h - 26, 32, 18, DARK);
  fillRect(x + Math.floor(w / 2) - 16, y + h - 26, 32, 4, [60, 60, 60]);
  fillCircle(x + Math.floor(w * 0.8), y + 14, 10, FLAME);
}

/** A classical dome (library / capitol) for the Reagan Library speech. */
function drawDomeIcon(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [214, 196, 158]);
  const cx = x + Math.floor(w / 2);
  // dome
  for (let a = 0; a <= 180; a++) {
    const rad = (a * Math.PI) / 180;
    const px_ = cx + Math.floor(44 * Math.cos(rad));
    const py_ = y + 34 - Math.floor(34 * Math.sin(rad));
    for (let d = 0; d < 34 - (y + 34 - py_); d++) set(px_, py_ + d, BLUE);
  }
  fillRect(cx - 44, y + 34, 88, 6, BLUE);
  fillRect(cx - 3, y + 2, 6, 8, GOLD);
  // columns
  for (let i = 0; i < 4; i++) fillRect(cx - 40 + i * 24, y + 40, 8, h - 48, WHITE);
  fillRect(cx - 46, y + h - 10, 92, 4, INK);
  // podium + microphone dots
  fillRect(cx - 12, y + h - 26, 24, 16, INK);
}

/** A green-and-yellow diamond on green, echoing Brazil's flag. */
function drawBrazilIcon(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, GREEN);
  fillTriangle(x + Math.floor(w / 2), y + 6, x + w - 8, y + Math.floor(h / 2), x + Math.floor(w / 2), y + h - 6, GOLD);
  fillTriangle(x + Math.floor(w / 2), y + 6, x + 8, y + Math.floor(h / 2), x + Math.floor(w / 2), y + h - 6, GOLD);
  fillCircle(x + Math.floor(w / 2), y + Math.floor(h / 2), 16, BLUE);
  fillRect(x + Math.floor(w / 2) - 16, y + Math.floor(h / 2) - 2, 32, 4, WHITE);
}

// ---- the front page ------------------------------------------------------
const M = 32; // margin
const CW = W - 2 * M; // 960 content width

// Masthead
drawTextCentered(512, 26, 'THE WORLD TODAY', 7, INK);
rule(M, 96, CW, 4);
rule(M, 104, CW, 1);
drawText(M, 116, 'VOL. I - NO. 340', 1, INK);
drawTextCentered(512, 116, 'SUNDAY, 6 DECEMBER 2026', 2, INK);
drawText(1024 - M - textWidth("ONE DAY'S NEWS", 1), 116, "ONE DAY'S NEWS", 1, INK);
rule(M, 140, CW, 2);

// ---- Lead story: Fort Hood execution -------------------------------------
let y = 158;
kicker(M, y, 'LEAD STORY - UNITED STATES');
y += 16;
y = drawPara(M, y, 'FIRING SQUAD EXECUTES FORT HOOD GUNMAN', 4, 560, INK, 4);
y += 6;
y = drawPara(
  M,
  y,
  "FIRST U.S. MILITARY EXECUTION IN 65 YEARS - TRUMP CALLS IT 'AN ACT OF JUSTICE'",
  2,
  560,
  RED,
  2,
);
y += 8;
y = drawPara(
  M,
  y,
  'NIDAL HASAN, WHO KILLED 13 PEOPLE IN THE 2009 RAMPAGE, WAS PUT TO DEATH AT FORT HOOD, TEXAS, ON SATURDAY. THE SUPREME COURT HAD REFUSED TO HALT IT.',
  2,
  560,
  INK,
  2,
);
drawFlagScene(620, 158, 372, 246);
drawText(620, 412, 'THE FLAG AT FORT HOOD FLEW AT HALF-MAST.', 1, GREY);
rule(M, 432, CW, 2);

// ---- Second row: Hormuz + China tunnel ----------------------------------
y = 452;
const colW = Math.floor((CW - 24) / 2); // 468
const leftX = M;
const rightX = M + colW + 24;

kicker(leftX, y, 'MIDDLE EAST - STRAIT OF HORMUZ');
drawPara(leftX, y + 16, 'FIVE TANKERS ABLAZE IN STRAIT OF HORMUZ', 3, colW, INK, 3);
drawPara(leftX, y + 76, 'F-16 DOWN - PILOT RESCUED; U.S. PROBES FRIENDLY FIRE', 2, colW, RED, 2);
drawTankerScene(leftX, y + 132, colW, 96);
drawText(leftX, y + 234, 'IRAN SAYS THE TANKERS BROKE MARITIME RULES.', 1, GREY);

kicker(rightX, y, 'CHINA');
drawPara(rightX, y + 16, '26 KILLED IN CHINA TUNNEL FIRE', 3, colW, INK, 3);
drawPara(rightX, y + 76, 'DEADLIEST ROAD TUNNEL BLAZE ON RECORD', 2, colW, RED, 2);
drawTunnelScene(rightX, y + 132, colW, 96);
drawText(rightX, y + 234, 'A BLAZE IN AN EASTERN CHINA EXPRESSWAY TUNNEL.', 1, GREY);
rule(M, 700, CW, 2);

// ---- Third row: three stories -------------------------------------------
y = 720;
const thirdW = Math.floor((CW - 48) / 3); // 304
const t1 = M;
const t2 = M + thirdW + 24;
const t3 = M + 2 * (thirdW + 24);

drawMineIcon(t1, y, thirdW, 74);
kicker(t1, y + 86, 'PAKISTAN');
drawPara(t1, y + 102, '8 HOSTAGES DEAD AS PAKISTAN ENDS MINE SIEGE', 2, thirdW, INK, 2);
drawPara(t1, y + 158, 'GUNMEN HIT THE REKO DIQ GOLD MINE CAMP; ALL THE ATTACKERS WERE KILLED.', 1, thirdW, INK, 1);

drawDomeIcon(t2, y, thirdW, 74);
kicker(t2, y + 86, 'UNITED STATES');
drawPara(t2, y + 102, 'TRUMP DEFENDS FOREIGN POLICY AT REAGAN LIBRARY', 2, thirdW, INK, 2);
drawPara(t2, y + 158, 'THE PRESIDENT SPOKE AFTER A WEEK OF ELECTORAL SETBACKS.', 1, thirdW, INK, 1);

drawBrazilIcon(t3, y, thirdW, 74);
kicker(t3, y + 86, 'BRAZIL');
drawPara(t3, y + 102, 'LULA HAS CANCEROUS SKIN LESION REMOVED', 2, thirdW, INK, 2);
drawPara(t3, y + 158, 'DOCTORS SAY THE PRESIDENT IS WELL AFTER THE PROCEDURE.', 1, thirdW, INK, 1);
rule(M, 900, CW, 2);

// ---- Also today ----------------------------------------------------------
drawText(M, 912, 'ALSO TODAY', 2, RED);
drawPara(
  M,
  932,
  "GAZA FLOODING RAISES HEALTH RISKS FOR FAMILIES IN TENTS * MI6 CHIEF WARNS OF AI 'COGNITIVE WARFARE' * INDIA AND CANADA ADVANCE A $70BN TRADE PACT * FIRST EBOLA VACCINE TRIAL DOSES GIVEN * CORGIS IN CHRISTMAS JUMPERS HONOUR THE LATE QUEEN",
  2,
  CW,
  INK,
  2,
);
rule(M, 990, CW, 1);
drawTextCentered(512, 998, 'THE WORLD TODAY - SUNDAY 6 DECEMBER 2026', 1, GREY);

// ---- write the file ------------------------------------------------------
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
const png = encodePng();
const outPath = join(outDir, 'entry.png');
writeFileSync(outPath, png);
const sha = createHash('sha256').update(png).digest('hex');
console.log(`wrote ${outPath}: ${png.length} bytes, 1024x1024, sha256 ${sha}`);
if (png.length > 1048576) console.error('picture cap: entry.png is over 1 MiB');
