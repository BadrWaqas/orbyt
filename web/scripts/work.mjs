// Counts the work the page asks a phone to do, which can be compared between builds on a machine
// with no graphics card. It says nothing about frame rate.
//
//   npx vite build && ORBYT_BROWSER=/path/to/chrome node scripts/work.mjs --dist dist --out work.json
//
// Per scene: map frames drawn, draw calls, texture binds and uniform calls per drawn frame, bytes
// sent to the graphics card, texture memory held, React commits, and main thread seconds. Per
// route: bytes and requests of a cold load, and which data files were asked for.
// --only scenes,routes picks a part, --scene and --route one by name.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { chromium } from "playwright-core";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const dist = path.resolve(arg("dist", "dist"));
const only = arg("only", "scenes,routes").split(",");
const out = arg("out", null);
// Pins the quality in builds that have the step-down, so every build draws at full quality.
const PIN = "quality=full";

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".woff2": "font/woff2", ".ttf": "font/ttf", ".csv": "text/csv",
};
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".json", ".svg", ".ttf"]);
const packed = new Map();
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = path.join(dist, url);
  if (!file.startsWith(dist)) return res.writeHead(403).end();
  if (existsSync(`${file}.html`)) file += ".html";
  if (!existsSync(file) || statSync(file).isDirectory()) file = path.join(dist, "index.html");
  const ext = path.extname(file);
  // Like Cloudflare Pages: kept by the browser, and checked again on every use.
  const etag = `"${statSync(file).size}-${statSync(file).mtimeMs}"`;
  const headers = { "content-type": MIME[ext] ?? "application/octet-stream", "cache-control": "public, max-age=0, must-revalidate", etag };
  if (req.headers["if-none-match"] === etag) return res.writeHead(304, headers).end();
  if (!COMPRESSIBLE.has(ext)) {
    res.writeHead(200, { ...headers, "content-length": statSync(file).size });
    return createReadStream(file).pipe(res);
  }
  if (!packed.has(file)) {
    packed.set(file, zlib.brotliCompressSync(readFileSync(file), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }));
  }
  res.writeHead(200, { ...headers, "content-encoding": "br" });
  res.end(packed.get(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// Runs in the page before the app.
function instrument() {
  const w = { frames: 0, draws: 0, triangles: 0, binds: 0, uniforms: 0, programs: 0, uploadBytes: 0, uploads: 0, bufferBytes: 0, commits: 0, asked: 0 };
  window.__work = w;
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), inject: () => 1,
    onCommitFiberRoot: () => { w.commits++; }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
  };
  try { sessionStorage.setItem("orbyt:intro-seen", "1"); } catch { /* blank page */ }
  // A frame is drawn when a draw call falls in it.
  let id = 0;
  let drawnIn = -1;
  let stamp = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) =>
    raf((t) => {
      if (t !== stamp) { stamp = t; id++; }
      w.asked++;
      fn(t);
    });

  const P = WebGL2RenderingContext.prototype;
  const memory = new Map(); // texture to bytes held
  const stats = () => {
    let total = 0;
    let largest = 0;
    for (const levels of memory.values()) {
      let sum = 0;
      for (const v of levels.values()) sum += v;
      total += sum;
      largest = Math.max(largest, sum);
    }
    return { textures: memory.size, textureBytes: total, largestTextureBytes: largest };
  };
  window.__textures = stats;
  const wrap = (name, before) => {
    const original = P[name];
    if (!original) return;
    P[name] = function (...a) { before.call(this, a); return original.apply(this, a); };
  };
  const drew = (n) => { w.draws++; w.triangles += n / 3; if (drawnIn !== id) { drawnIn = id; w.frames++; } };
  wrap("drawArrays", (a) => drew(a[2]));
  wrap("drawElements", (a) => drew(a[1]));
  wrap("drawArraysInstanced", (a) => drew(a[2] * a[3]));
  wrap("drawElementsInstanced", (a) => drew(a[1] * a[4]));
  wrap("drawRangeElements", (a) => drew(a[3]));
  wrap("useProgram", () => w.programs++);
  for (const name of Object.getOwnPropertyNames(P)) if (/^uniform(\d|Matrix)/.test(name)) wrap(name, () => w.uniforms++);
  const bufferBytes = (a) => { const d = a[1]; w.bufferBytes += typeof d === "number" ? 0 : (d?.byteLength ?? 0); };
  wrap("bufferData", bufferBytes);
  wrap("bufferSubData", (a) => { w.bufferBytes += a[2]?.byteLength ?? 0; });
  let unit = 0;
  const bound = new Map();
  wrap("activeTexture", (a) => { unit = a[0]; });
  wrap("bindTexture", (a) => { w.binds++; bound.set(`${unit}|${a[0]}`, a[1]); });
  const target = (t) => bound.get(`${unit}|${t >= 0x8515 && t <= 0x851a ? 0x8513 : t}`);
  const levelsOf = (t) => {
    const texture = target(t);
    if (!texture) return new Map();
    if (!memory.has(texture)) memory.set(texture, new Map());
    return memory.get(texture);
  };
  const BYTES = { 0x1908: 4, 0x8058: 4, 0x1907: 3, 0x1909: 1, 0x1906: 1, 0x1903: 1, 0x8229: 1, 0x190a: 2, 0x881a: 8, 0x8814: 16 };
  wrap("texImage2D", (a) => {
    const [t, level, format] = a;
    const source = a.length >= 9 ? null : a[5];
    const [wide, high] = source ? [source.width, source.height] : [a[3], a[4]];
    const bytes = wide * high * (BYTES[format] ?? 4);
    levelsOf(t).set(level, bytes);
    if (source || a[8]) { w.uploads++; w.uploadBytes += bytes; }
  });
  wrap("texSubImage2D", (a) => {
    const source = a.length >= 9 ? null : a[6];
    const [wide, high] = source ? [source.width, source.height] : [a[4], a[5]];
    w.uploads++;
    w.uploadBytes += wide * high * (BYTES[a.length >= 9 ? a[6] : a[4]] ?? 4);
  });
  wrap("texStorage2D", (a) => {
    const levels = levelsOf(a[0]);
    for (let i = 0; i < a[1]; i++) levels.set(i, Math.max(1, a[3] >> i) * Math.max(1, a[4] >> i) * (BYTES[a[2]] ?? 4));
  });
  wrap("generateMipmap", (a) => { const l = levelsOf(a[0]); const first = l.get(0) ?? 0; if (l.size === 1) l.set(1, first / 3); });
  wrap("deleteTexture", (a) => { memory.delete(a[0]); });
}

const round = (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d;
// A browser for each scene, so one that floods the software renderer does not slow the next.
let browser = null;
const launch = () => chromium.launch({
  executablePath: process.env.ORBYT_BROWSER,
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

async function open(route) {
  await browser?.close();
  browser = await launch();
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.addInitScript(instrument);
  const requests = [];
  page.on("requestfinished", async (request) => {
    const url = new URL(request.url());
    if (url.origin !== base) return;
    const sizes = await request.sizes().catch(() => null);
    requests.push({ path: url.pathname, type: request.resourceType(), bytes: sizes?.responseBodySize ?? 0 });
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable", { timeDomain: "threadTicks" });
  await page.goto(base + route, { waitUntil: "commit" });
  return { context, page, cdp, requests };
}

const cpu = async (cdp) => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

/** What happens over `ms`, once `act` has run. */
async function sample({ page, cdp }, ms, act = async () => {}) {
  const read = () => page.evaluate(() => ({ ...window.__work }));
  const [a, ca] = [await read(), await cpu(cdp)];
  await act();
  await page.waitForTimeout(ms);
  const [b, cb] = [await read(), await cpu(cdp)];
  const d = (k) => b[k] - a[k];
  const per = (k) => (d("frames") ? round(d(k) / d("frames"), 1) : 0);
  const textures = await page.evaluate(() => window.__textures());
  return {
    seconds: ms / 1000, mapFrames: d("frames"), drawsPerFrame: per("draws"), trianglesPerFrame: Math.round(per("triangles")),
    bindsPerFrame: per("binds"), uniformsPerFrame: per("uniforms"), programsPerFrame: per("programs"),
    bufferKBPerFrame: round(d("bufferBytes") / 1024 / Math.max(1, d("frames")), 1),
    textureUploads: d("uploads"), textureUploadMB: round(d("uploadBytes") / 1048576, 2),
    texturesHeld: textures.textures, textureMB: round(textures.textureBytes / 1048576, 1), largestTextureMB: round(textures.largestTextureBytes / 1048576, 1),
    reactCommits: d("commits"), framesAsked: d("asked"),
    scriptMsPerFrame: round(((cb.ScriptDuration - ca.ScriptDuration) * 1000) / Math.max(1, d("frames")), 2),
    mainThreadMs: round((cb.TaskDuration - ca.TaskDuration) * 1000),
    layoutCount: cb.LayoutCount - ca.LayoutCount, styleCount: cb.RecalcStyleCount - ca.RecalcStyleCount,
  };
}

const ready = async (page, ms = 9000) => {
  await page.waitForFunction(() => document.querySelector('main[data-globe="ready"]'), null, { timeout: 60000 });
  await page.waitForTimeout(ms);
};
const go = (page, address) =>
  page.evaluate((to) => { history.pushState(null, "", to); dispatchEvent(new PopStateEvent("popstate")); }, address);
const MODULE = `/explore?m=pollution-hunter&${PIN}`;
const CRETE = "ph-eu-12a5336d";

const scenes = {
  homeTurn: async () => { const s = await open(`/?${PIN}`); await ready(s.page); return [s, await sample(s, 6000)]; },
  moduleTurn: async () => { const s = await open(MODULE); await ready(s.page); return [s, await sample(s, 6000)]; },
  // From orbit to Crete, then the time after landing with the days playing.
  flight: async () => {
    const s = await open(MODULE);
    await ready(s.page);
    const flight = await sample(s, 4000, () => go(s.page, `${MODULE}&f=${CRETE}`));
    await s.page.waitForTimeout(5000);
    return [s, { flight, landed: await sample(s, 6000) }];
  },
  // A page over the globe: nothing should be drawn.
  pageOver: async () => {
    const s = await open(`/?${PIN}`); await ready(s.page, 6000);
    await go(s.page, "/about"); await s.page.waitForTimeout(3000);
    return [s, await sample(s, 5000)];
  },
  // The same, coming from an open facility.
  pageOverFacility: async () => {
    const s = await open(`${MODULE}&f=${CRETE}`); await ready(s.page);
    await go(s.page, "/about"); await s.page.waitForTimeout(3000);
    return [s, await sample(s, 5000)];
  },
  // The visitor took the camera and let go: a still view.
  moduleStill: async () => {
    const s = await open(MODULE); await ready(s.page);
    await s.page.touchscreen.tap(20, 450); await s.page.waitForTimeout(3000);
    return [s, await sample(s, 5000)];
  },
};
const routes = {
  "/": "/", "/explore": "/explore?m=pollution-hunter", "/explore (Crete open)": `/explore?m=pollution-hunter&f=${CRETE}`,
  "/story": "/story", "/check": "/check", "/site": "/site/x-12a5336d", "/near": "/near", "/leaderboard": "/leaderboard",
  "/method": "/method", "/validation": "/validation", "/data": "/data", "/about": "/about", "/corrections": "/corrections",
};

const report = { dist: path.basename(path.dirname(dist)) };
try {
  if (only.includes("scenes")) {
    report.scenes = {};
    for (const name of arg("scene", Object.keys(scenes).join(",")).split(",")) {
      const [s, result] = await scenes[name]();
      report.scenes[name] = result;
      await s.context.close();
    }
  }
  if (only.includes("routes")) {
    report.routes = {};
    for (const name of arg("route", Object.keys(routes).join(",")).split(",")) {
      const s = await open(routes[name]);
      await s.page.waitForLoadState("networkidle").catch(() => {});
      await s.page.waitForTimeout(3500);
      const sum = (test) => round(s.requests.filter(test).reduce((n, r) => n + r.bytes, 0) / 1024);
      report.routes[name] = {
        requests: s.requests.length, KB: sum(() => true), jsKB: sum((r) => r.type === "script"), cssKB: sum((r) => r.type === "stylesheet"),
        fontKB: sum((r) => r.type === "font"), imageKB: sum((r) => /\.(png|webp|jpg|svg)$/.test(r.path)), dataKB: sum((r) => r.path.startsWith("/data/")),
        data: s.requests.filter((r) => r.path.startsWith("/data/")).map((r) => `${r.path.slice(9)} ${round(r.bytes / 1024)}`),
        files: s.requests.map((r) => `${r.path} ${round(r.bytes / 1024, 1)}`),
      };
      await s.context.close();
    }
  }
} finally {
  await browser?.close();
  server.close();
}
const text = JSON.stringify(report, null, 1);
if (out) await writeFile(out, `${text}\n`);
else console.log(text);
