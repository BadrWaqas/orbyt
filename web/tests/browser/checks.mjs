// Checks that run on any page: text cut off at the side, the contrast of the text with what is
// really behind it, where the keyboard focus goes, and the words of a PDF.
import { inflateSync } from "node:zlib";

/** Everything on show that reaches past the side of the window. The page itself cannot scroll
    sideways (overflow is hidden), so what sticks out is cut off and the document's width is no clue. */
export const cutOff = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((el) => {
        const { left, right, width, height } = el.getBoundingClientRect();
        if (width < 1 || height < 1 || (left >= -1 && right <= innerWidth + 1)) return false;
        if (el.closest("[aria-hidden=true], [inert], .maplibregl-map")) return false; // decoration, or out of use
        for (let up = el; up; up = up.parentElement) {
          if (getComputedStyle(up).clipPath.startsWith("inset(50%")) return false; // for screen readers only
        }
        return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      })
      .map((el) => `${el.tagName} "${el.textContent.trim().slice(0, 40)}" ends at ${Math.round(el.getBoundingClientRect().right)} px`),
  );

/**
 * Text in view that is too faint (WCAG 1.4.3). The site puts words over pictures of the Earth and
 * of plumes, where axe-core gives up, so this reads the pixels: it takes a picture of the page
 * with the text made transparent and compares each line's colour with what is behind it.
 */
export async function faint(page) {
  const lines = await page.evaluate(() => {
    const found = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.data.trim() || el.closest("[inert], [aria-hidden=true], :disabled, option, title, script, style")) continue;
      if (el.closest(".story-chapter[data-active=false]")) continue; // dimmed until it reaches the middle
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const style = getComputedStyle(el);
      let opacity = 1;
      for (let up = el; up; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const { x, y, width, height } of range.getClientRects()) {
        if (width < 3 || height < 5 || x < 0 || y < 0 || x + width > innerWidth || y + height > innerHeight) continue;
        const top = document.elementFromPoint(x + width / 2, y + height / 2); // not under the header
        if (!top || !(el.contains(top) || top.contains(el))) continue;
        const colour = el instanceof SVGElement ? style.fill : style.color;
        found.push({ text: node.data.trim().slice(0, 40), colour, opacity, needs: large ? 3 : 4.5, box: [x, y, width, height] });
      }
    }
    return found;
  });
  const hide = await page.addStyleTag({
    content: "* { color: transparent !important; transition: none !important } text, tspan { fill: transparent !important }",
  });
  const picture = (await page.screenshot()).toString("base64");
  await hide.evaluate((el) => el.remove());
  return page.evaluate(
    async ({ lines, picture }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const pen = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height })
        .getContext("2d", { willReadFrequently: true });
      const rgba = (colour) => {
        pen.clearRect(0, 0, 1, 1);
        pen.fillStyle = colour;
        pen.fillRect(0, 0, 1, 1);
        return [...pen.getImageData(0, 0, 1, 1).data];
      };
      const inks = lines.map((line) => rgba(line.colour));
      pen.drawImage(image, 0, 0);
      const light = (rgb) => {
        const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return lines.flatMap((line, i) => {
        const alpha = (inks[i][3] / 255) * line.opacity;
        const behind = pen.getImageData(...line.box.map(Math.round)).data;
        const ratios = [];
        for (let p = 0; p < behind.length; p += 16) {
          const ground = [...behind.slice(p, p + 3)];
          const pair = [light(ground), light(ground.map((v, c) => inks[i][c] * alpha + v * (1 - alpha)))];
          ratios.push((Math.max(...pair) + 0.05) / (Math.min(...pair) + 0.05));
        }
        // A tenth of the line may sit on something brighter, such as a thin line that crosses it.
        const ratio = ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 10)];
        return ratio < line.needs ? [`"${line.text}" ${ratio.toFixed(2)} to 1, needs ${line.needs}`] : [];
      });
    },
    { lines, picture },
  );
}

/** Presses Tab through the page and returns the stops that a visitor could not see. */
export async function unseenFocus(page) {
  // How everything looks without the focus, so a ring, a border or a stroke that arrives shows.
  await page.evaluate(() => {
    const look = (el) =>
      [el, el.closest("label"), ...el.children].filter(Boolean).map((part) => {
        const s = getComputedStyle(part);
        return [s.outlineStyle, s.outlineWidth, s.boxShadow, s.borderColor, s.stroke].join();
      }).join("|");
    document.activeElement?.blur();
    const before = new Map([...document.querySelectorAll("a, button, input, select, summary, [tabindex]")].map((el) => [el, look(el)]));
    document.querySelector("main").focus(); // so the first Tab goes to the first link of the header
    window.focusStop = () => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const r = (el.closest("label") ?? el).getBoundingClientRect();
      const inView = r.width > 1 && r.height > 1 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
      const name = `${el.tagName} "${(el.getAttribute("aria-label") ?? el.textContent).trim().slice(0, 40)}"`;
      return { name, problem: !inView ? "out of view" : before.get(el) === look(el) ? "no sign of the focus" : null };
    };
  });
  const problems = [];
  let stops = 0;
  for (; stops < 80; stops += 1) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => window.focusStop());
    if (!stop) break; // past the last one
    if (stop.problem) problems.push(`${stop.name}: ${stop.problem}`);
  }
  return { stops, problems };
}

/** The words of a PDF made by jsPDF, in the order they were drawn. Each font numbers its letters
    its own way and carries the table that turns the numbers back into text. */
export function pdfText(file) {
  const raw = file.toString("latin1");
  const objects = new Map([...raw.matchAll(/(?:^|\n)(\d+) 0 obj([\s\S]*?)endobj/g)].map(([, id, body]) => [id, body]));
  const stream = (body) => {
    const [, bytes] = /stream\r?\n([\s\S]*?)\r?\nendstream/.exec(body);
    return (/FlateDecode/.test(body) ? inflateSync(Buffer.from(bytes, "latin1")) : Buffer.from(bytes, "latin1")).toString("latin1");
  };
  const letters = {};
  for (const [, font, id] of raw.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    const table = /\/ToUnicode (\d+) 0 R/.exec(objects.get(id));
    if (!table) continue;
    const pairs = stream(objects.get(table[1])).matchAll(/<([0-9a-f]{4})>\s*<([0-9a-f]{4})>/gi);
    letters[font] = new Map([...pairs].map(([, glyph, code]) => [glyph.toLowerCase(), String.fromCharCode(parseInt(code, 16))]));
  }
  const words = [];
  for (const body of objects.values()) {
    if (!body.includes("stream") || /Length1|ToUnicode/.test(body)) continue;
    let font = null;
    for (const [, next, glyphs] of stream(body).matchAll(/\/(F\d+) [\d.]+ Tf|<([0-9a-f]+)> Tj/gi)) {
      if (next) font = letters[next];
      else if (font) words.push(glyphs.toLowerCase().match(/.{4}/g).map((g) => font.get(g) ?? "?").join(""));
    }
  }
  return words.join(" ").replace(/\s+/g, " ");
}
