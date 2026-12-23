// Makes the report of every register site and checks that nothing runs into the foot of the page
// and that every character has a glyph. Slow: a few minutes. Run it after a change to the layout,
// the wording or the register data.
//
//   CHROME_PATH=... node tests/report/layout.mjs [every nth site, 1 by default]

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright-core";
import { createServer } from "vite";

const nth = Number(process.argv[2] ?? 1);
const root = fileURLToPath(new URL("../..", import.meta.url));
const { rows } = JSON.parse(readFileSync(`${root}/public/data/v1/register/index.json`, "utf8"));
const ids = rows.map((r) => r[0]).filter((_, i) => i % nth === 0);

const server = await createServer({ root, server: { port: 4187, strictPort: true }, logLevel: "warn" });
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--no-sandbox", "--disable-gpu"],
});
const all = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto("http://localhost:4187/tests/report/harness.html?id=a43eff1e");
  await page.waitForFunction(() => "measure" in window);
  for (let i = 0; i < ids.length; i += 50) {
    all.push(...(await page.evaluate((some) => window.measure(some), ids.slice(i, i + 50))));
  }
} finally {
  await browser.close();
  await server.close();
}
all.sort((a, b) => a.gap - b.gap);
const bad = all.filter((r) => r.gap < 1 || r.missing.length > 0);
console.log(`${all.length} reports. Tightest: ${all.slice(0, 5).map((r) => `${r.site} ${r.gap.toFixed(1)} mm`).join(", ")}`);
console.log(`Largest file: ${Math.round(Math.max(...all.map((r) => r.bytes)) / 1000)} KB`);
for (const r of bad) console.log("PROBLEM", r.site, r.gap.toFixed(1), r.missing.join(" "));
process.exitCode = bad.length > 0 ? 1 : 0;
