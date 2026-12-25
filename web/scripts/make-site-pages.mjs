// Writes a page for every site of the register lookup: dist/site/<name>-<id>.html, the built app
// shell with that site's own title, description, address and share picture in its tags, so a
// shared link says which site it is about. The app then opens on the site from the address.
// (docs/company-check.md, docs/share-cards.md)
//
//   npm run build        runs it last
//
// The pictures are drawn here from the same data, into dist/img/site/<id>.png.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { shareSlug } from "../src/data/slug.mjs";
import { loadCardData } from "./cards/data.mjs";
import { drawCards } from "./cards/draw.mjs";
import { HEIGHT, WIDTH } from "./cards/ink.mjs";
import { siteCard } from "./cards/site.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(root, "dist");
const SITE_URL = (process.env.SITE_URL ?? "https://orbyt-earth.pages.dev").replace(/\/+$/, "");

const esc = (text) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Replace the value of one tag, and stop the build if the shell no longer has it. */
function set(html, pattern, replacement) {
  if (!pattern.test(html)) throw new Error(`dist/index.html has no match for ${pattern}`);
  return html.replace(pattern, () => replacement);
}

const shell = await readFile(path.join(DIST, "index.html"), "utf8");
const { register, findings } = await loadCardData();
const bySubject = new Map(findings.map((f) => [f.subject.id, f]));

const pages = new Map();
function* cards() {
  for (const site of register.sites) {
    const slug = shareSlug({ id: site.id, name: site.name, display_name: null });
    if (pages.has(slug)) throw new Error(`Two sites share the address ${slug}`);
    const finding = site.ph_id ? bySubject.get(site.ph_id) : null;
    if (finding === undefined) throw new Error(`${site.ph_id} is not in findings.json`);
    const { svg, ...words } = siteCard(site, register.unusual[site.id] ?? [], finding, register.source);
    pages.set(slug, { id: site.id, ...words });
    yield { name: site.id, svg };
  }
}
const { versions, drawn } = await drawCards("site", DIST, cards());

await mkdir(path.join(DIST, "site"), { recursive: true });
for (const [slug, page] of pages) {
  const title = esc(`${page.title} | Orbyt Earth`);
  const description = esc(page.description);
  const alt = esc(page.alt);
  const url = `${SITE_URL}/site/${slug}`;
  const image = `${SITE_URL}/img/site/${page.id}.png?v=${versions.get(page.id)}`;
  let html = shell;
  html = set(html, /<title>[\s\S]*?<\/title>/, `<title>${title}</title>`);
  html = set(html, /<meta\s+name="description"[\s\S]*?\/>/, `<meta name="description" content="${description}" />`);
  html = set(html, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`);
  for (const [tag, value] of [
    ['property="og:title"', title],
    ['property="og:description"', description],
    ['property="og:url"', url],
    ['property="og:image"', image],
    ['property="og:image:type"', "image/png"],
    ['property="og:image:width"', WIDTH],
    ['property="og:image:height"', HEIGHT],
    ['property="og:image:alt"', alt],
    ['name="twitter:title"', title],
    ['name="twitter:description"', description],
    ['name="twitter:image"', image],
    ['name="twitter:image:alt"', alt],
  ]) {
    html = set(html, new RegExp(`<meta ${tag}[^>]*>`), `<meta ${tag} content="${value}" />`);
  }
  await writeFile(path.join(DIST, "site", `${slug}.html`), html);
}
console.log(`wrote ${pages.size} site pages with a picture each, ${drawn} of them drawn anew`);
