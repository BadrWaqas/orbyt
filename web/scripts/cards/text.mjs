// Text for the drawn share cards (docs/share-cards.md): how wide it is, where it breaks and the
// SVG for it. The fonts are the cut TrueType files of the site report, which hold Latin with
// accents, Greek and Cyrillic. They have no kerning, so a line is as wide as its letters.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ASSETS = new URL("../../src/report/assets/", import.meta.url);
const FILES = { record: "record-regular.ttf", sans: "instrument-regular.ttf", wide: "instrument-wide.ttf" };
export const FONT_FILES = Object.values(FILES).map((f) => fileURLToPath(new URL(f, ASSETS)));

/** The family name and the width of every character, in units of the font size. */
function readFont(file) {
  const b = readFileSync(new URL(file, ASSETS));
  const tables = {};
  for (let i = 0; i < b.readUInt16BE(4); i += 1) {
    const at = 12 + i * 16;
    tables[b.toString("latin1", at, at + 4)] = b.readUInt32BE(at + 8);
  }
  const em = b.readUInt16BE(tables.head + 18);
  const nMetrics = b.readUInt16BE(tables.hhea + 34);
  const width = (glyph) => b.readUInt16BE(tables.hmtx + 4 * Math.min(glyph, nMetrics - 1)) / em;

  const widths = new Map();
  for (let i = 0; i < b.readUInt16BE(tables.cmap + 2); i += 1) {
    const at = tables.cmap + b.readUInt32BE(tables.cmap + 8 + i * 8);
    if (b.readUInt16BE(at) !== 4) continue; // format 4 covers every character the fonts hold
    const n = b.readUInt16BE(at + 6) / 2;
    for (let s = 0; s < n; s += 1) {
      const end = b.readUInt16BE(at + 14 + s * 2);
      const start = b.readUInt16BE(at + 16 + (n + s) * 2);
      const delta = b.readUInt16BE(at + 16 + (2 * n + s) * 2);
      const offsetAt = at + 16 + (3 * n + s) * 2;
      const offset = b.readUInt16BE(offsetAt);
      for (let c = start; c <= end && c !== 0xffff; c += 1) {
        let glyph = c;
        if (offset) glyph = b.readUInt16BE(offsetAt + offset + (c - start) * 2);
        if (glyph || !offset) glyph = (glyph + delta) & 0xffff;
        if (glyph) widths.set(c, width(glyph));
      }
    }
  }

  let family = null;
  const strings = tables.name + b.readUInt16BE(tables.name + 4);
  for (let i = 0; i < b.readUInt16BE(tables.name + 2); i += 1) {
    const at = tables.name + 6 + i * 12;
    if (b.readUInt16BE(at) !== 3 || b.readUInt16BE(at + 6) !== 1) continue;
    const from = strings + b.readUInt16BE(at + 10);
    family = Buffer.from(b.subarray(from, from + b.readUInt16BE(at + 8))).swap16().toString("utf16le");
  }
  if (!family || widths.size === 0) throw new Error(`could not read ${file}`);
  return { family, widths };
}
export const FONTS = Object.fromEntries(Object.entries(FILES).map(([key, file]) => [key, readFont(file)]));

/** Capitals that look the same in Greek and Latin. One register name mixes them: "UNIT \u0399V". */
const TWINS = Object.fromEntries([..."\u0391\u0392\u0395\u0396\u0397\u0399\u039a\u039c\u039d\u039f\u03a1\u03a4\u03a5\u03a7"].map((ch, i) => [ch, "ABEZHIKMNOPTYX"[i]]));

const SUB = 0.7; // size of the x in NOx against the line's
/** Pieces of a line that share a font and a size. NOx and CO2 get their subscripts. */
function runs(text, font) {
  const out = [];
  const add = (letter, sub) => {
    const ch = !FONTS[font].widths.has(letter.codePointAt(0)) && TWINS[letter] ? TWINS[letter] : letter;
    // The sans has no Greek or Cyrillic. Those letters come from the serif, which has.
    const from = [font, "record"].find((f) => FONTS[f].widths.has(ch.codePointAt(0)));
    if (!from) throw new Error(`no font has "${ch}" (U+${ch.codePointAt(0).toString(16)}), in "${text}"`);
    const last = out[out.length - 1];
    if (last && last.font === from && last.sub === sub) last.text += ch;
    else out.push({ font: from, sub, text: ch });
  };
  for (const part of text.split(/(NOx|CO2)/)) {
    const symbol = part === "NOx" || part === "CO2";
    [...part].forEach((ch, i) => add(ch, symbol && i === 2));
  }
  return out;
}

export function widthOf(text, font, size) {
  let width = 0;
  for (const r of runs(text, font)) {
    for (const ch of r.text) width += FONTS[r.font].widths.get(ch.codePointAt(0)) * size * (r.sub ? SUB : 1);
  }
  return width;
}

/** Lines no wider than max. A single word that is wider is cut where it reaches the edge. */
export function wrap(text, font, size, max) {
  const lines = [];
  let line = "";
  for (let word of text.split(" ").filter(Boolean)) {
    if (line && widthOf(`${line} ${word}`, font, size) <= max) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    while (widthOf(word, font, size) > max) {
      let n = word.length - 1;
      while (widthOf(word.slice(0, n), font, size) > max) n -= 1;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

const esc = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One line of text as SVG, with y on the baseline. */
export function line(x, y, text, { font = "sans", size, fill, anchor = "start" }) {
  let at = x;
  if (anchor === "middle") at -= widthOf(text, font, size) / 2;
  if (anchor === "end") at -= widthOf(text, font, size);
  let svg = "";
  for (const r of runs(text, font)) {
    const px = size * (r.sub ? SUB : 1);
    const down = r.sub ? size * 0.16 : 0;
    svg += `<text xml:space="preserve" x="${at.toFixed(1)}" y="${(y + down).toFixed(1)}" font-family="${FONTS[r.font].family}" font-size="${px.toFixed(1)}" fill="${fill}">${esc(r.text)}</text>`;
    for (const ch of r.text) at += FONTS[r.font].widths.get(ch.codePointAt(0)) * px;
  }
  return svg;
}

/** Several lines, the first with its baseline at y. */
export const block = (x, y, lines, leading, style) => lines.map((t, i) => line(x, y + i * leading, t, style)).join("");
