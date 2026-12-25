// Draws a set of share cards into the build, on every processor, and keeps them for the next
// build. A card is drawn again only when its SVG, the fonts or the drawing code has changed.
//
// This file is also the worker: each thread turns one SVG at a time into a PNG file.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { copyFile, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

const HERE = fileURLToPath(import.meta.url);
const CACHE = path.resolve(path.dirname(HERE), "..", "..", "node_modules", ".cache", "orbyt-cards");
const MAX_THREADS = 8;
const WAITING_PER_THREAD = 2; // a few cards ahead, so that no thread idles and memory stays flat

if (!isMainThread && workerData?.orbytCards) {
  const { render } = await import("./render.mjs");
  parentPort.on("message", ({ svg, files }) => {
    const png = render(svg);
    Promise.all(files.map((file) => writeFile(file, png))).then(() => parentPort.postMessage(png.length));
  });
}

/**
 * @param {string} set the folder under img/ in the build, and in the cache
 * @param {string} dist
 * @param {Iterable<{ name: string, svg: string }>} cards may be a generator, it is read as threads free up
 * @returns {Promise<{ versions: Map<string, string>, drawn: number }>} a short code for each
 *   picture that changes when the picture does, for its address: link previews are kept by address
 */
export async function drawCards(set, dist, cards) {
  const { FONT_FILES } = await import("./text.mjs");
  const { version } = JSON.parse(readFileSync(new URL("../../node_modules/@resvg/resvg-js/package.json", import.meta.url), "utf8"));
  const code = ["render.mjs", "ink.mjs"].map((f) => path.join(path.dirname(HERE), f));
  const tools = createHash("sha256").update(version);
  for (const file of [...code, ...FONT_FILES]) tools.update(readFileSync(file));
  const salt = tools.digest("hex");

  const [out, kept] = [path.join(dist, "img", set), path.join(CACHE, set)];
  await Promise.all([out, kept].map((dir) => mkdir(dir, { recursive: true })));
  const before = new Set(await readdir(kept));
  const used = new Set();
  const versions = new Map();

  const threads = [];
  const ready = []; // one entry for every free place in a thread's queue
  let wake = () => {};
  let failure = null;
  let busy = 0;
  const start = () => {
    const thread = new Worker(HERE, { workerData: { orbytCards: true } });
    thread.on("message", () => {
      busy -= 1;
      ready.push(thread);
      wake();
    });
    thread.on("error", (error) => {
      failure = error;
      wake();
    });
    threads.push(thread);
    for (let i = 0; i < WAITING_PER_THREAD; i += 1) ready.push(thread);
  };
  const until = async (done) => {
    while (!failure && !done()) await new Promise((resolve) => (wake = resolve));
    if (failure) throw failure;
  };

  let drawn = 0;
  try {
    for (const { name, svg } of cards) {
      const key = createHash("sha256").update(salt).update(svg).digest("hex").slice(0, 16);
      const file = `${name}-${key}.png`;
      versions.set(name, key.slice(0, 8));
      used.add(file);
      const target = path.join(out, `${name}.png`);
      if (before.has(file)) {
        await copyFile(path.join(kept, file), target);
        continue;
      }
      if (ready.length === 0 && threads.length < Math.min(availableParallelism(), MAX_THREADS)) start();
      await until(() => ready.length > 0);
      busy += 1;
      drawn += 1;
      ready.shift().postMessage({ svg, files: [target, path.join(kept, file)] });
    }
    await until(() => busy === 0);
  } finally {
    await Promise.all(threads.map((thread) => thread.terminate()));
  }
  for (const file of before) if (!used.has(file)) await rm(path.join(kept, file));
  return { versions, drawn };
}
