import type { Map as MapLibreMap } from "maplibre-gl";

import { pinnedQuality } from "../app/flags";
import { isHidden } from "../app/visibility";
import { judgeQuality, pixelRatioAt, screenInterval } from "./quality";
import type { QualityJudge, QualityLevel } from "./quality";

// Runs the step-down of quality.ts on the live map: feeds it the frames, and draws at the level
// it gives. The level is on <html data-quality="..."> too, for CSS, and quality() for the drift.

const STORE_KEY = "orbyt:quality";
const LOADING_GAPS = 60; // enough to find the screen's own rate

function remembered(): QualityLevel {
  try {
    const stored = Number(window.sessionStorage.getItem(STORE_KEY));
    return stored === 1 || stored === 2 ? stored : 0;
  } catch {
    return 0; // storage is blocked
  }
}

let level: QualityLevel = (pinnedQuality as QualityLevel | null) ?? remembered();

function publish(next: QualityLevel) {
  level = next;
  if (next === 0) delete document.documentElement.dataset.quality;
  else document.documentElement.dataset.quality = String(next);
}
publish(level);

export const quality = (): QualityLevel => level;
export const startingPixelRatio = (): number => pixelRatioAt(level, window.devicePixelRatio);

// The screen's own rate, taken while the map is still loading and nothing is being drawn.
const gaps: number[] = [];
let lastBeat = 0;
const beat = (now: number) => {
  if (lastBeat) gaps.push(now - lastBeat);
  lastBeat = now;
  if (gaps.length < LOADING_GAPS) requestAnimationFrame(beat);
};
if (pinnedQuality === null && level < 2) requestAnimationFrame(beat);

/**
 * @param free whether the size may change now. During a flight or a drag it waits for the end.
 */
export function watchQuality(map: MapLibreMap, free: () => boolean): () => void {
  if (pinnedQuality !== null || level === 2) return () => {};
  let judge: QualityJudge | null = null;
  let due: QualityLevel | null = null;
  let wasMoving = false;

  const apply = () => {
    if (due === null || !free()) return;
    publish(due);
    due = null;
    try {
      window.sessionStorage.setItem(STORE_KEY, String(level));
    } catch {
      // storage is blocked: the next page load finds out again
    }
    const ratio = startingPixelRatio();
    if (map.getPixelRatio() !== ratio) {
      map.setPixelRatio(ratio);
      map.redraw(); // a new size clears the canvas, so it is filled again before anyone sees it
    }
  };
  const onRender = () => {
    const moving = map.isMoving();
    if (moving && !isHidden()) {
      judge ??= judgeQuality(level, window.devicePixelRatio, screenInterval(gaps));
      due = judge.frame(performance.now(), wasMoving) ?? due;
    }
    wasMoving = moving;
    // Not from inside the map's own frame.
    if (due !== null) window.setTimeout(apply, 0);
  };
  map.on("render", onRender);
  map.on("moveend", apply);
  return () => {
    map.off("render", onRender);
    map.off("moveend", apply);
  };
}
