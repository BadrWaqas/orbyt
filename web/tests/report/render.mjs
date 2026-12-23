// Makes the reports of the given sites with the real button in a real browser and saves the PDFs.
//
//   node tests/report/render.mjs <out folder> <site id> [<site id> ...]
//
// CHROME_PATH names the browser. Then look at every page: pdftoppm -r 110 -png <file> <name>

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright-core";
import { createServer } from "vite";

const [out, ...ids] = process.argv.slice(2);
if (!out || ids.length === 0) throw new Error("usage: render.mjs <out folder> <site id> ...");
mkdirSync(out, { recursive: true });

const root = fileURLToPath(new URL("../..", import.meta.url));
const server = await createServer({ root, server: { port: 4187, strictPort: true }, logLevel: "warn" });
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--no-sandbox", "--disable-gpu"],
});
try {
  const page = await browser.newPage({ acceptDownloads: true });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  page.on("console", (m) => m.type() === "error" && console.error("console:", m.text()));
  for (const id of ids) {
    await page.goto(`http://localhost:4187/tests/report/harness.html?id=${id}`);
    const waiting = page.waitForEvent("download", { timeout: 60_000 });
    await page.getByRole("button", { name: "Download report" }).click();
    const download = await waiting;
    await download.saveAs(join(out, download.suggestedFilename()));
    console.log(download.suggestedFilename());
  }
} finally {
  await browser.close();
  await server.close();
}
