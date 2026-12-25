// The automatic step-down for a device that cannot keep up.
//
// The globe opens at full quality on every device. While it moves, the time between its frames
// is measured in the visitor's own browser, and a device that stays slow is taken down a level:
//
//   0  full      pixel ratio up to 2
//   1  reduced   pixel ratio up to 1.5
//   2  low       pixel ratio 1, the drift inside a plume rests, the panels' glass is not blurred
//
// It only ever goes down, and at most twice, so it cannot flicker between two levels. One slow
// moment is not enough: it takes SLOW_WINDOWS runs of frames in a row, and after a change it
// looks away while the new size settles. The level is kept for the browser session, so the next
// page load starts on it and does not have to find out again.
//
// This file has no map and no page in it. globe/watchQuality.ts feeds it.

export type QualityLevel = 0 | 1 | 2;

const PIXEL_RATIO_CAP = [2, 1.5, 1] as const;

/** The pixel ratio the map is drawn at. PLAN.md 9.10 caps it at 2. */
export function pixelRatioAt(level: QualityLevel, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio, PIXEL_RATIO_CAP[level]);
}

/** The next level down that draws something cheaper on this screen, or null at the bottom. */
export function nextLevel(level: QualityLevel, devicePixelRatio: number): QualityLevel | null {
  if (level === 2) return null;
  if (level === 0 && pixelRatioAt(1, devicePixelRatio) < pixelRatioAt(0, devicePixelRatio)) return 1;
  return 2; // a screen of ratio 1 has nothing to gain from level 1
}

/** Frames judged together. */
export const WINDOW_FRAMES = 30;
/** Slow windows in a row before a step down: about 3 seconds at 30 frames a second. */
export const SLOW_WINDOWS = 3;
/** Under 40 frames a second counts as slow. */
export const SLOW_FRAME_MS = 25;
/** A longer gap is a pause, not a frame. One hitch among quick frames is outvoted by them. */
export const GAP_MS = 1000;
/** Frames in this time after a change are not judged. */
export const SETTLE_MS = 2000;
// A phone saving power, or a slow screen, shows 30 frames a second however little there is to
// draw. There, slow means well below what the screen itself does.
const SCREEN_MARGIN = 1.4;

export interface QualityJudge {
  readonly level: QualityLevel;
  /**
   * One frame of a moving globe, at `atMs`. `ongoing` is false for the first frame of a move,
   * whose distance to the frame before says nothing. Returns the new level when it is time to
   * step down, and null otherwise.
   */
  frame(atMs: number, ongoing: boolean): QualityLevel | null;
}

/**
 * @param start the level to begin on
 * @param screenMs the time between two refreshes of the screen, see screenInterval()
 */
export function judgeQuality(start: QualityLevel, devicePixelRatio: number, screenMs = 0): QualityJudge {
  const slowMs = Math.max(SLOW_FRAME_MS, screenMs * SCREEN_MARGIN);
  let level = start;
  let last = -Infinity;
  let quietUntil = -Infinity;
  let slowWindows = 0;
  let window: number[] = [];

  return {
    get level() {
      return level;
    },
    frame(atMs, ongoing) {
      const gap = atMs - last;
      last = atMs;
      const next = nextLevel(level, devicePixelRatio);
      if (next === null || !ongoing || gap <= 0 || gap > GAP_MS || atMs < quietUntil) return null;
      window.push(gap);
      if (window.length < WINDOW_FRAMES) return null;
      // The middle frame of the run, so a few long ones among many quick ones do not count.
      const middle = [...window].sort((a, b) => a - b)[WINDOW_FRAMES >> 1];
      window = [];
      slowWindows = middle > slowMs ? slowWindows + 1 : 0;
      if (slowWindows < SLOW_WINDOWS) return null;
      slowWindows = 0;
      quietUntil = atMs + SETTLE_MS;
      level = next;
      return level;
    },
  };
}

/**
 * The time between two refreshes of the screen, from the gaps between animation frames while the
 * page loads. Work on the page only ever makes a gap longer, so it is among the shortest ones.
 */
export function screenInterval(gaps: number[]): number {
  const sorted = gaps.filter((gap) => gap > 2).sort((a, b) => a - b);
  return sorted.length < 10 ? 0 : sorted[Math.floor(sorted.length / 10)];
}
