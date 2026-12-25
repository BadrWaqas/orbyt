import assert from "node:assert/strict";
import { test } from "node:test";

import {
  GAP_MS,
  judgeQuality,
  nextLevel,
  pixelRatioAt,
  screenInterval,
  SETTLE_MS,
  SLOW_WINDOWS,
  WINDOW_FRAMES,
  type QualityJudge,
} from "../src/globe/quality.ts";
import { drawsNow, QUIET_MS } from "../src/globe/rest.ts";
import { AWAKE_MS, IDLE_MS, restDeckLoop, type Clock } from "../src/modules/pollution-hunter/deckRest.ts";

// The step-down

/** Feed `count` frames `ms` apart, and collect the levels the judge steps to. */
function player(judge: QualityJudge) {
  let at = 0;
  return (count: number, ms: number | ((i: number) => number)) => {
    const steps: number[] = [];
    for (let i = 0; i < count; i++) {
      at += typeof ms === "number" ? ms : ms(i);
      const next = judge.frame(at, true);
      if (next !== null) steps.push(next);
    }
    return steps;
  };
}
const ENOUGH = WINDOW_FRAMES * SLOW_WINDOWS + 1;

test("a fast device stays at full quality for good", () => {
  const play = player(judgeQuality(0, 3));
  assert.deepEqual(play(20_000, 16.7), []);
  assert.deepEqual(play(20_000, 8.3), []);
});

test("a slow device steps down after a few seconds, twice, and never again", () => {
  const judge = judgeQuality(0, 3);
  const play = player(judge);
  assert.deepEqual(play(ENOUGH - 2, 33), []);
  assert.deepEqual(play(2, 33), [1]);
  assert.deepEqual(play(5_000, 33), [2]);
  assert.deepEqual(play(50_000, 60), []);
  assert.equal(judge.level, 2);
});

test("it never steps back up, so it cannot go back and forth", () => {
  const judge = judgeQuality(0, 3);
  const play = player(judge);
  play(ENOUGH, 33);
  assert.equal(judge.level, 1);
  // Quick at the smaller size, then slow for a moment, over and over.
  for (let i = 0; i < 200; i++) assert.deepEqual([...play(300, 16.7), ...play(WINDOW_FRAMES, 33)], []);
  assert.equal(judge.level, 1);
});

test("one slow moment does not count, nor a few long frames among quick ones", () => {
  const play = player(judgeQuality(0, 3));
  for (let i = 0; i < 50; i++) {
    assert.deepEqual(play(WINDOW_FRAMES * 3, 16.7), []);
    assert.deepEqual(play(WINDOW_FRAMES, 40), []);
  }
  assert.deepEqual(play(5_000, (i) => (i % 3 === 0 ? 90 : 16.7)), []);
});

test("pauses are left out: a gap, the first frame of a move, a hidden tab", () => {
  const judge = judgeQuality(0, 3);
  assert.deepEqual(player(judge)(500, GAP_MS + 1), []);
  let at = 1e6;
  for (let i = 0; i < 500; i++) assert.equal(judge.frame((at += 33), false), null);
});

test("nothing is judged while a new size settles", () => {
  const play = player(judgeQuality(0, 3));
  assert.deepEqual(play(ENOUGH, 33), [1]);
  assert.deepEqual(play(Math.floor(SETTLE_MS / 33) + ENOUGH - 5, 33), []);
  assert.deepEqual(play(10, 33), [2]);
});

test("a screen that only shows 30 frames a second is not taken for a slow device", () => {
  assert.deepEqual(player(judgeQuality(0, 3, 33.3))(5_000, 33.4), []);
  assert.deepEqual(player(judgeQuality(0, 3, 33.3))(ENOUGH, 66.7), [1]);
});

test("a level that would change nothing on this screen is skipped", () => {
  assert.equal(nextLevel(0, 2.6), 1);
  assert.equal(nextLevel(0, 1), 2);
  assert.equal(nextLevel(0, 1.5), 2);
  assert.equal(nextLevel(1, 3), 2);
  assert.equal(nextLevel(2, 3), null);
});

test("the pixel ratio is never above 2 and never above the screen's", () => {
  assert.deepEqual([0, 1, 2].map((l) => pixelRatioAt(l as 0 | 1 | 2, 2.625)), [2, 1.5, 1]);
  assert.deepEqual([0, 1, 2].map((l) => pixelRatioAt(l as 0 | 1 | 2, 1.25)), [1.25, 1.25, 1]);
});

test("the screen's rate is read from the short gaps, however busy the loading was", () => {
  const busy = Array.from({ length: 60 }, (_, i) => (i % 4 === 0 ? 16.7 : 50 + i));
  assert.equal(screenInterval(busy), 16.7);
  assert.equal(screenInterval([33.3, 33.3]), 0); // too few to say
});

// The map at rest

const still = { asleep: false, fromMap: true, askedAt: 0, now: QUIET_MS + 1, busy: false };

test("the map may not keep itself awake once nothing asks for a frame", () => {
  assert.equal(drawsNow(still), false);
  assert.equal(drawsNow({ ...still, now: QUIET_MS - 1 }), true); // a fade may still be running
  assert.equal(drawsNow({ ...still, busy: true }), true);
  assert.equal(drawsNow({ ...still, fromMap: false }), true);
});

test("under another page nothing is drawn, whoever asks", () => {
  assert.equal(drawsNow({ ...still, asleep: true, fromMap: false, busy: true }), false);
});

// deck.gl's loop

function fakeClock() {
  let now = 0;
  let id = 0;
  const frames = new Map<number, (t: number) => void>();
  const timers = new Map<number, { at: number; run: () => void }>();
  const clock: Clock = {
    now: () => now,
    requestFrame: (run) => (frames.set(++id, run), id),
    cancelFrame: (n) => void frames.delete(n),
    setTimer: (run, ms) => (timers.set(++id, { at: now + ms, run }), id),
    clearTimer: (n) => void timers.delete(n),
  };
  /** Let `ms` pass on a screen of 100 frames a second. */
  const pass = (ms: number) => {
    for (const end = now + ms; now < end; ) {
      now += 10;
      for (const [n, timer] of [...timers]) if (timer.at <= now && timers.delete(n)) timer.run();
      const due = [...frames.values()];
      frames.clear();
      for (const run of due) run(now);
    }
  };
  return { clock, pass };
}

test("deck.gl gets every frame while it is awake, a few a second at rest, and wakes at once", () => {
  const { clock, pass } = fakeClock();
  const rest = restDeckLoop(clock);
  let ran = 0;
  const loop = () => {
    ran++;
    rest.provider.requestAnimationFrame(loop);
  };
  rest.provider.requestAnimationFrame(loop);
  pass(AWAKE_MS);
  assert.ok(ran >= 39, `${ran} frames while awake`);
  pass(100);
  ran = 0;
  pass(IDLE_MS * 20);
  assert.ok(ran >= 15 && ran <= 20, `${ran} frames in five seconds at rest`);
  ran = 0;
  rest.wake();
  pass(100);
  assert.ok(ran >= 9, `${ran} frames after waking`);
  rest.provider.cancelAnimationFrame(1);
  ran = 0;
  pass(2_000);
  assert.equal(ran, 0);
});
