import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { deflateSync } from "node:zlib";
import { OG_CARDS, type OgSlug } from "../src/og-copy.ts";

const WIDTH = 1200;
const HEIGHT = 630;
const INK = "#0A0E17";
const PAPER = "#F4F1EA";
const TEAL = "#0E6E77";

const FONT: Record<string, string[]> = {
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  ",": ["00000", "00000", "00000", "00000", "00110", "00110", "01100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
};

const root = new URL("..", import.meta.url);

for (const slug of Object.keys(OG_CARDS) as OgSlug[]) {
  const card = OG_CARDS[slug];
  const pngPath = new URL(`public/og/${slug}.png`, root);
  mkdirSync(dirname(pngPath.pathname), { recursive: true });
  writeFileSync(pngPath, cardPng(card.word, card.lines, card.accent));
  if (slug === "record") continue;
  const htmlPath = new URL(`s/${slug}/index.html`, root);
  mkdirSync(dirname(htmlPath.pathname), { recursive: true });
  writeFileSync(htmlPath, pageHtml(slug, card.title, card.description));
}

function cardPng(word: string, lines: readonly string[], accent: string): Buffer {
  const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
  fill(pixels, INK);
  fillRect(pixels, 0, 0, 18, HEIGHT, accent);
  fillRect(pixels, 0, HEIGHT - 8, WIDTH, 8, TEAL);
  seal(pixels, 108, 118, 36, TEAL);
  const titleScale = word.length > 12 ? 8 : 11;
  const titleWidth = measure(word, titleScale);
  drawText(pixels, word, Math.round((WIDTH - titleWidth) / 2), 210, titleScale, PAPER);
  lines.forEach((line, index) => {
    const scale = 4;
    const width = measure(line, scale);
    drawText(pixels, line, Math.round((WIDTH - width) / 2), 360 + index * 48, scale, PAPER);
  });
  const brand = "GATEPASS";
  const brandWidth = measure(brand, 4);
  drawText(pixels, brand, Math.round((WIDTH - brandWidth) / 2), 540, 4, TEAL);
  return encodePng(pixels);
}

function pageHtml(slug: string, title: string, description: string): string {
  return `<!doctype html>
<html lang="en" data-theme-default="light" data-theme="light">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <script>
      (function () {
        var root = document.documentElement;
        var page = root.getAttribute("data-theme-default") || "dark";
        var stored = null;
        try { stored = localStorage.getItem("gp-theme"); } catch (e) {}
        var theme = stored === "light" || stored === "dark" ? stored : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : page);
        root.setAttribute("data-theme", theme);
      })();
    </script>
    <meta name="description" content="${description}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="/og/${slug}.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="/og/${slug}.png" />
    <title>${title}</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`;
}

function fill(pixels: Uint8Array, color: string): void {
  const [r, g, b] = rgb(color);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = r;
    pixels[i + 1] = g;
    pixels[i + 2] = b;
    pixels[i + 3] = 255;
  }
}

function fillRect(pixels: Uint8Array, x: number, y: number, width: number, height: number, color: string): void {
  const [r, g, b] = rgb(color);
  for (let row = 0; row < height; row += 1) {
    const py = y + row;
    if (py < 0 || py >= HEIGHT) continue;
    for (let col = 0; col < width; col += 1) {
      const px = x + col;
      if (px < 0 || px >= WIDTH) continue;
      const index = (py * WIDTH + px) * 4;
      pixels[index] = r;
      pixels[index + 1] = g;
      pixels[index + 2] = b;
      pixels[index + 3] = 255;
    }
  }
}

function seal(pixels: Uint8Array, cx: number, cy: number, radius: number, color: string): void {
  for (let y = cy - radius; y <= cy + radius; y += 1) {
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      const distance = Math.hypot(x - cx, y - cy);
      if (distance <= radius && distance >= radius - 6) fillRect(pixels, x, y, 1, 1, color);
    }
  }
}

function drawText(pixels: Uint8Array, text: string, x: number, y: number, scale: number, color: string): void {
  let cursor = x;
  for (const char of text) {
    const glyph = FONT[char] ?? FONT[" "];
    glyph.forEach((row, rowIndex) => {
      for (let col = 0; col < row.length; col += 1) {
        if (row[col] === "1") fillRect(pixels, cursor + col * scale, y + rowIndex * scale, scale, scale, color);
      }
    });
    cursor += 6 * scale;
  }
}

function measure(text: string, scale: number): number {
  return Math.max(0, text.length * 6 * scale - scale);
}

function rgb(color: string): [number, number, number] {
  return [Number.parseInt(color.slice(1, 3), 16), Number.parseInt(color.slice(3, 5), 16), Number.parseInt(color.slice(5, 7), 16)];
}

function encodePng(pixels: Uint8Array): Buffer {
  const raw = Buffer.alloc((WIDTH * 4 + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    const start = y * (WIDTH * 4 + 1);
    raw[start] = 0;
    Buffer.from(pixels.buffer, pixels.byteOffset + y * WIDTH * 4, WIDTH * 4).copy(raw, start + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
