import { request } from "../data/request";
import type { jsPDF } from "jspdf";

import wideUrl from "./assets/instrument-wide.ttf?url";
import regularUrl from "./assets/instrument-regular.ttf?url";
import recordUrl from "./assets/record-regular.ttf?url";

// Text for the PDF: the site's own typefaces, wrapping, subscripts, and a fallback for alphabets.
// Mona Sans has no Greek or Cyrillic, Source Serif 4 has both, so a letter the chosen font lacks
// is set in the serif. Text stays real text: it can be selected, searched and copied.

export type FontName = "record" | "instrument" | "wide";
export type Colour = readonly [number, number, number];

const FILES: Record<FontName, string> = { record: recordUrl, instrument: regularUrl, wide: wideUrl };
const PT_TO_MM = 25.4 / 72;
const SUB_SCALE = 0.68;
const SUB_DROP = 0.16; // of the font size

export interface Style {
  font: FontName;
  /** Points. */
  size: number;
  colour: Colour;
  /** Line height as a multiple of the size. */
  leading?: number;
}

interface Piece {
  text: string;
  font: FontName;
  sub: boolean;
  width: number;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

const loaded = new Map<FontName, string>();
async function fontFile(name: FontName): Promise<string> {
  const known = loaded.get(name);
  if (known) return known;
  const response = await request(FILES[name]);
  if (!response.ok) throw new Error(`${FILES[name]} answered ${response.status}`);
  const file = toBase64(new Uint8Array(await response.arrayBuffer()));
  loaded.set(name, file);
  return file;
}

/** Which characters a font file holds, read from jsPDF's own parse of it. */
type CodeMap = Record<number, number>;

export class Typesetter {
  /** Characters no font holds. Printed as a question mark, and empty for every site today. */
  readonly missing = new Set<string>();
  private readonly maps = {} as Record<FontName, CodeMap>;

  private constructor(readonly doc: jsPDF) {}

  static async create(doc: jsPDF): Promise<Typesetter> {
    const setter = new Typesetter(doc);
    const names = Object.keys(FILES) as FontName[];
    const files = await Promise.all(names.map(fontFile));
    names.forEach((name, i) => {
      doc.addFileToVFS(`${name}.ttf`, files[i]);
      doc.addFont(`${name}.ttf`, name, "normal");
      doc.setFont(name, "normal");
      const font = doc.getFont() as unknown as { metadata: { cmap: { unicode: { codeMap: CodeMap } } } };
      setter.maps[name] = font.metadata.cmap.unicode.codeMap;
    });
    return setter;
  }

  has(font: FontName, char: string): boolean {
    return (this.maps[font][char.codePointAt(0) ?? 0] ?? 0) > 0;
  }

  private measure(text: string, font: FontName, size: number): number {
    this.doc.setFont(font, "normal");
    this.doc.setFontSize(size);
    return this.doc.getTextWidth(text);
  }

  /** Splits marked-up text into runs that share a font and a baseline. */
  private pieces(marked: string, style: Style): Piece[] {
    const runs: { text: string; font: FontName; sub: boolean }[] = [];
    let sub = false;
    for (const char of marked) {
      if (char === "{" || char === "}") {
        sub = char === "{";
        continue;
      }
      const font = this.has(style.font, char) ? style.font : "record";
      // A character no font holds would print as nothing. A question mark at least shows the gap.
      const known = this.has(font, char);
      if (!known) this.missing.add(char);
      const text = known ? char : "?";
      const last = runs.at(-1);
      if (last && last.font === font && last.sub === sub) last.text += text;
      else runs.push({ text, font, sub });
    }
    return runs.map((r) => ({
      ...r,
      width: this.measure(r.text, r.font, style.size * (r.sub ? SUB_SCALE : 1)),
    }));
  }

  width(marked: string, style: Style): number {
    return this.pieces(marked, style).reduce((sum, p) => sum + p.width, 0);
  }

  lineHeight(style: Style): number {
    return style.size * PT_TO_MM * (style.leading ?? 1.35);
  }

  /** Breaks text at spaces. A word wider than the line is broken where it runs out of room. */
  wrap(marked: string, style: Style, maxWidth: number): string[] {
    const lines: string[] = [];
    let line = "";
    for (let word of marked.split(" ")) {
      const joined = line ? `${line} ${word}` : word;
      if (this.width(joined, style) <= maxWidth) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      while (this.width(word, style) > maxWidth) {
        let cut = word.length - 1;
        while (cut > 1 && this.width(word.slice(0, cut), style) > maxWidth) cut -= 1;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    if (line) lines.push(line);
    return lines;
  }

  /** One line, with `y` on the baseline. */
  line(marked: string, x: number, y: number, style: Style, align: "left" | "right" | "center" = "left") {
    const pieces = this.pieces(marked, style);
    const width = pieces.reduce((sum, p) => sum + p.width, 0);
    let at = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
    this.doc.setTextColor(...style.colour);
    for (const p of pieces) {
      this.doc.setFont(p.font, "normal");
      this.doc.setFontSize(style.size * (p.sub ? SUB_SCALE : 1));
      this.doc.text(p.text, at, y + (p.sub ? style.size * PT_TO_MM * SUB_DROP : 0));
      at += p.width;
    }
  }

  /** Wrapped text with `top` at the top of the first line. Returns the y below the last line. */
  block(marked: string, x: number, top: number, maxWidth: number, style: Style): number {
    const height = this.lineHeight(style);
    const ascent = style.size * PT_TO_MM * 0.95;
    let y = top;
    for (const line of this.wrap(marked, style, maxWidth)) {
      this.line(line, x, y + ascent, style);
      y += height;
    }
    return y;
  }

  /** The largest size, from `max` down to `min` points, at which the text fits in `lines` lines. */
  fit(marked: string, style: Style, maxWidth: number, lines: number, min: number): Style {
    let size = style.size;
    while (size > min && this.wrap(marked, { ...style, size }, maxWidth).length > lines) size -= 0.5;
    return { ...style, size };
  }
}
