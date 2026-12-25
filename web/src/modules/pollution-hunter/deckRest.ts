// Slows deck.gl's own loop down while there is nothing for it to do.
//
// deck.gl asks the browser for a frame at the display's rate for as long as the page is open, to
// see whether a layer needs an update. While the map draws, or a tile has just arrived, it still
// gets every frame. The rest of the time it gets one every IDLE_MS, so nothing is ever stuck.

export const AWAKE_MS = 400;
export const IDLE_MS = 250;

/** The browser's clock and timers, so a test can stand in for them. */
export interface Clock {
  now(): number;
  requestFrame(callback: (time: number) => void): number;
  cancelFrame(id: number): void;
  setTimer(callback: () => void, ms: number): number;
  clearTimer(id: number): void;
}

const browserClock: Clock = {
  now: () => performance.now(),
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (id) => cancelAnimationFrame(id),
  setTimer: (callback, ms) => window.setTimeout(callback, ms),
  clearTimer: (id) => window.clearTimeout(id),
};

export interface DeckRest {
  /** Something changed: full rate for the next AWAKE_MS. */
  wake(): void;
  /** What luma.gl calls an animation frame provider. */
  provider: {
    requestAnimationFrame(callback: (time: number) => void): number;
    cancelAnimationFrame(id: number): void;
  };
}

export function restDeckLoop(clock: Clock = browserClock): DeckRest {
  let awakeUntil = clock.now() + AWAKE_MS;
  let held: ((time: number) => void) | null = null; // the frame that is waiting for the timer
  let timer = 0;
  let frame = 0;

  const release = () => {
    const callback = held;
    if (!callback) return;
    held = null;
    clock.clearTimer(timer);
    frame = clock.requestFrame(callback);
  };

  return {
    wake() {
      awakeUntil = clock.now() + AWAKE_MS;
      release();
    },
    provider: {
      // The loop never has more than one frame on order, so there is one of everything here.
      requestAnimationFrame(callback) {
        if (clock.now() < awakeUntil) frame = clock.requestFrame(callback);
        else {
          held = callback;
          timer = clock.setTimer(release, IDLE_MS);
        }
        return 1;
      },
      cancelAnimationFrame() {
        held = null;
        clock.clearTimer(timer);
        clock.cancelFrame(frame);
      },
    },
  };
}
