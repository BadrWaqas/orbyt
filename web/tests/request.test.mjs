// Requests give up on a dead connection and on nothing else. Run with: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { glob } from "node:fs/promises";

import { request } from "../src/data/request.ts";

let server;
let base;
before(async () => {
  server = createServer((req, res) => {
    if (req.url === "/silent") return; // never answers
    res.setHeader("content-type", "application/json");
    if (req.url === "/half") return void res.write('{"a":'); // starts, then nothing
    if (req.url === "/missing") return void res.writeHead(404).end("{}");
    if (req.url === "/slow") {
      // Longer in all than the limit below, with a piece well inside it each time.
      const pieces = ['{"a"', ":", "[1,", "2,", "3,", "4]", "}"];
      const timer = setInterval(() => {
        res.write(pieces.shift());
        if (pieces.length === 0) {
          clearInterval(timer);
          res.end();
        }
      }, 60);
      return;
    }
    res.end('{"a":1}');
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

test("an answer comes through whole, with its status and type", async () => {
  const ok = await request(`${base}/ok`);
  assert.equal(ok.ok, true);
  assert.match(ok.headers.get("content-type"), /json/);
  assert.deepEqual(await ok.json(), { a: 1 });
  assert.equal((await request(`${base}/missing`)).status, 404);
});

test("a connection that never answers, or stops half way, is given up", async () => {
  for (const path of ["/silent", "/half"]) {
    await assert.rejects(request(base + path, { stallMs: 200 }), /stalled/, path);
  }
});

test("a slow connection that keeps sending is left alone", async () => {
  const started = Date.now();
  const answer = await request(`${base}/slow`, { stallMs: 250 });
  assert.deepEqual(await answer.json(), { a: [1, 2, 3, 4] });
  assert.ok(Date.now() - started > 250);
});

test("a closed view ends its request", async () => {
  const view = new AbortController();
  const waiting = request(`${base}/silent`, { signal: view.signal });
  view.abort();
  await assert.rejects(waiting, { name: "AbortError" });
  await assert.rejects(request(`${base}/ok`, { signal: view.signal }), { name: "AbortError" });
});

test("every loader of the site goes through it", async () => {
  for await (const file of glob("src/**/*.{ts,tsx}", { cwd: new URL("..", import.meta.url) })) {
    if (file.endsWith("data/request.ts")) continue;
    const text = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(text, /(?<![\w.])fetch\(/, file);
  }
});
