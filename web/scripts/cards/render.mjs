// Draws a share card's SVG as a PNG, without a browser, so the hosting build can do it. The
// picture is saved with a fixed palette of 16 colours, because a card is flat areas and a few inks.
// PNG and not WebP: LinkedIn and others name only JPEG, PNG and GIF for link pictures.

import { crc32, deflateSync } from "node:zlib";

import { Resvg } from "@resvg/resvg-js";

import { HEIGHT, INK, MAP, WIDTH } from "./ink.mjs";
import { FONT_FILES } from "./text.mjs";


/** Every colour a card is saved in: the inks and map fills exactly, then steps between them for the
 *  edges of letters and lines. Sixteen fit two pixels in a byte. */
const PALETTE = [
  INK.void, INK.text, INK.text2, INK.text3, INK.ledger, INK.glow,
  MAP.sea, MAP.land, MAP.home, MAP.border,
  "#1f2225", "#55595f", "#d0d3d6", // white to black
  "#4d350e", "#a6721e", // amber to black
  "#756f68", // paper to black
];

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

const PNG_PALETTE = PALETTE.map((hex) => parseInt(hex.slice(1), 16));
const distance = (a, b) =>
  ((a >> 16) - (b >> 16)) ** 2 + (((a >> 8) & 255) - ((b >> 8) & 255)) ** 2 + ((a & 255) - (b & 255)) ** 2;

/** The nearest palette entry of every colour met so far. The cards share most of them. */
const slots = new Map();
function slotOf(colour) {
  let best = slots.get(colour);
  if (best !== undefined) return best;
  best = 0;
  PNG_PALETTE.forEach((c, i) => {
    if (distance(colour, c) < distance(colour, PNG_PALETTE[best])) best = i;
  });
  slots.set(colour, best);
  return best;
}

/** RGBA pixels as a PNG of 4 bits a pixel. */
export function toPng(pixels, width, height) {
  const stride = 1 + Math.ceil(width / 2); // each row starts with filter 0
  const rows = Buffer.alloc(stride * height);
  let was = -1; // neighbours are mostly the same colour
  let slot = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const c = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
      if (c !== was) {
        was = c;
        slot = slotOf(c);
      }
      rows[y * stride + 1 + (x >> 1)] |= x & 1 ? slot : slot << 4;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([4, 3, 0, 0, 0], 8); // 4 bits a pixel, palette
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("PLTE", Buffer.from(PNG_PALETTE.flatMap((c) => [c >> 16, (c >> 8) & 255, c & 255]))),
    chunk("IDAT", deflateSync(rows, { level: 8 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A card's SVG as PNG bytes. */
export function render(svg) {
  const image = new Resvg(svg, {
    font: { fontFiles: FONT_FILES, loadSystemFonts: false },
    logLevel: "error",
  }).render();
  if (image.width !== WIDTH || image.height !== HEIGHT) throw new Error(`card is ${image.width} x ${image.height}`);
  return toPng(image.pixels, WIDTH, HEIGHT);
}
