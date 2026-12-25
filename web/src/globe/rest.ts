import type { Map as MapLibreMap } from "maplibre-gl";

// Stops the map from drawing a picture that is not changing.
//
// MapLibre asks itself for another frame while its place names settle and while it checks the
// graphics card's rounding on the globe. Each of the two can keep the other going, so a globe
// that stands still was seen drawing 60 frames a second for as long as the page was open. The
// frames asked for from outside a frame (a move, a fade, a tile that arrived, the plume) all go
// through. Only the map's requests to itself end, once nothing has asked for anything for a while.
//
// Under another page the map draws nothing at all, and catches up when it is wanted again.

/** Longer than any fade the map runs by itself: 700 ms markers, 300 ms tiles and names. */
export const QUIET_MS = 1500;

export interface RestState {
  /** The page over the globe: nothing is drawn. */
  asleep: boolean;
  /** The map is asking itself, at the end of a frame. */
  fromMap: boolean;
  /** When something last asked for a frame from outside. */
  askedAt: number;
  now: number;
  /** The camera moves, or tiles are still on their way. */
  busy: boolean;
}

/** Whether a request for a frame goes through. */
export function drawsNow({ asleep, fromMap, askedAt, now, busy }: RestState): boolean {
  if (asleep) return false;
  return !fromMap || busy || now - askedAt < QUIET_MS;
}

export interface Rest {
  setAsleep(asleep: boolean): void;
}

export function restWhenStill(map: MapLibreMap): Rest {
  const ask = map.triggerRepaint.bind(map);
  let asleep = false;
  let missed = false;
  let fromMap = false;
  let askedAt = performance.now();

  map.triggerRepaint = () => {
    const now = performance.now();
    if (!fromMap) askedAt = now;
    const busy = fromMap && (map.isMoving() || !map.areTilesLoaded());
    if (drawsNow({ asleep, fromMap, askedAt, now, busy })) ask();
    else if (asleep) missed = true;
  };
  // The map fires this at the end of a frame and then, in the same breath, asks for the next.
  map.on("render", () => {
    fromMap = true;
    queueMicrotask(() => {
      fromMap = false;
    });
  });

  return {
    setAsleep(next) {
      asleep = next;
      if (asleep || !missed) return;
      missed = false;
      map.triggerRepaint();
    },
  };
}
