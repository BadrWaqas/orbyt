import type { DayRow } from "./types";

// Days of the first story facility whose plume is easy to see, the clearest first. They were
// picked by eye, and wherever one is shown the words beside it say so.
export const CLEAR_DAYS: readonly string[] = ["2024-08-05", "2024-04-15", "2024-07-23", "2024-06-10", "2024-08-06"];

/** Where the first of them sits among these frames, or the first frame when none is there. */
export function clearDayIndex(frames: readonly DayRow[]): number {
  for (const date of CLEAR_DAYS) {
    const at = frames.findIndex((d) => d.date === date);
    if (at >= 0) return at;
  }
  return 0;
}
