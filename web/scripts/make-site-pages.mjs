// Writes a page for every site of the register lookup: dist/site/<name>-<id>.html, the built app
// shell with that site's own title, description and address in its tags, so a shared link says
// which site it is about. The app then opens on the site from the address. (docs/company-check.md)
//
//   npm run build        runs it last

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { shareSlug } from "../src/data/slug.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(root, "dist");
const SITE_URL = (process.env.SITE_URL ?? "https://orbyt-earth.pages.dev").replace(/\/+$/, "");

const regions = new Intl.DisplayNames(["en"], { type: "region" });
const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const esc = (text) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Replace the value of one tag, and stop the build if the shell no longer has it. */
function set(html, pattern, replacement) {
  if (!pattern.test(html)) throw new Error(`dist/index.html has no match for ${pattern}`);
  return html.replace(pattern, () => replacement);
}

const shell = await readFile(path.join(DIST, "index.html"), "utf8");
const { columns, rows, unusual } = JSON.parse(
  await readFile(path.join(root, "public", "data", "v1", "register", "index.json"), "utf8"),
);

const amount = (t) => (t > 0 && t < 1 ? "under 1" : whole.format(t));
await mkdir(path.join(DIST, "site"), { recursive: true });
const slugs = new Set();
for (const row of rows) {
  const s = Object.fromEntries(columns.map((c, i) => [c, row[i]]));
  const slug = shareSlug({ id: s.id, name: s.name, display_name: null });
  if (slugs.has(slug)) throw new Error(`Two sites share the address ${slug}`);
  slugs.add(slug);
  // A figure that may be a slip in the register is left to the page, which can say so.
  const figures = unusual[s.id] ? [] : [
    s.nox_t !== null && `${amount(s.nox_t)} t of NOx for ${s.year_nox}`,
    s.co2_t !== null && `${amount(s.co2_t)} t of CO2 for ${s.year_co2}`,
  ].filter(Boolean);
  const place = [s.city, regions.of(s.country)].filter(Boolean).join(", ");
  const title = esc(`${s.name}, ${place} | Orbyt Earth`);
  const description = esc(
    `${figures.length ? `Reported by the site to the EU register: ${figures.join(" and ")}. ` : ""}` +
      "See every year, and whether a satellite check of NOx was possible. Orbyt does not check CO2 by satellite.",
  );
  const url = `${SITE_URL}/site/${slug}`;
  let html = shell;
  html = set(html, /<title>[\s\S]*?<\/title>/, `<title>${title}</title>`);
  html = set(html, /<meta\s+name="description"[\s\S]*?\/>/, `<meta name="description" content="${description}" />`);
  html = set(html, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`);
  for (const [tag, value] of [
    ['property="og:title"', title],
    ['property="og:description"', description],
    ['property="og:url"', url],
    ['name="twitter:title"', title],
    ['name="twitter:description"', description],
  ]) {
    html = set(html, new RegExp(`<meta ${tag}[^>]*>`), `<meta ${tag} content="${value}" />`);
  }
  await writeFile(path.join(DIST, "site", `${slug}.html`), html);
}
console.log(`wrote ${slugs.size} site pages`);
