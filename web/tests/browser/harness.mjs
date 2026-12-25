// What the browser tests share: the built site on a local port, a browser that cannot reach any
// other host, and a page that keeps a record of everything that goes wrong on it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright-core";
import { preview } from "vite";

const root = fileURLToPath(new URL("../..", import.meta.url));
export const data = (path) => JSON.parse(readFileSync(`${root}/public/data/v1/${path}`, "utf8"));

/** The map's own tile server. The only outside host the site asks for anything. */
const BASE_MAP = "https://tiles.openfreemap.org/";

const server = await preview({
  root,
  logLevel: "error",
  preview: { host: "127.0.0.1", port: Number(process.env.PORT ?? 4205), strictPort: true },
});
export const origin = new URL(server.resolvedUrls.local[0]).origin;

// Two browsers: one draws WebGL in software, the other has none. The second is quicker, so the
// tests that are not about the globe use it.
const NO_NETWORK = ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"];
const FLAGS = {
  webgl: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  none: ["--disable-gpu", "--disable-webgl", "--disable-3d-apis"],
};
const browsers = {};
const browser = (kind) =>
  (browsers[kind] ??= chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined, // else the one playwright-core installed
    args: ["--no-sandbox", ...NO_NETWORK, ...FLAGS[kind]],
  }));

export async function stop() {
  for (const b of Object.values(browsers)) await (await b).close();
  await server.close();
}

/** What a browser without WebGL is expected to complain about. Nothing else is forgiven. */
const NO_WEBGL = /webgl/i;

/**
 * A fresh page. `requests` holds every request it makes. `problems` holds errors in the code or
 * the console, files that are missing, and calls to a host the site has no business with.
 * Every page is checked for problems when its test ends.
 */
export async function open(t, path, { webgl = false, width = 1280, height = 800, motion = "reduce", ...options } = {}) {
  const context = await (await browser(webgl ? "webgl" : "none")).newContext({
    viewport: { width, height },
    reducedMotion: motion,
    serviceWorkers: "block",
    ...options,
  });
  context.setDefaultTimeout(15_000);
  const requests = [];
  const problems = [];
  await context.route(
    (url) => url.origin !== origin && !["blob:", "data:"].includes(url.protocol),
    (route) => route.abort(),
  );
  context.on("request", (request) => {
    const url = request.url();
    requests.push(request);
    if (!url.startsWith(`${origin}/`) && !/^(blob|data):/.test(url) && !url.startsWith(BASE_MAP)) {
      problems.push(`asked another host: ${url}`);
    }
  });
  context.on("response", (response) => {
    const { pathname } = new URL(response.url());
    // The preview server answers a missing file with the app's page, and the host does the same.
    const missing = /\.\w+$/.test(pathname) && !pathname.endsWith(".html") && /html/.test(response.headers()["content-type"] ?? "");
    if (response.status() >= 400 || missing) problems.push(`missing: ${response.url()}`);
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    if (webgl || !NO_WEBGL.test(error.message)) problems.push(`error: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (message.location().url.startsWith(BASE_MAP) || message.text().includes(BASE_MAP)) return;
    if (!webgl && NO_WEBGL.test(message.text())) return;
    problems.push(`console: ${message.text()}`);
  });
  t.after(async () => {
    await context.close();
    assert.deepEqual(problems, [], "problems on the page");
  });
  await page.goto(origin + path);
  return Object.assign(page, { requests, problems });
}
