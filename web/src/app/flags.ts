// Two switches in the address, for measuring the site on a real phone (docs/perf/round-two.md).
//
//   ?quality=full | reduced | low   holds the globe at one quality, and the automatic step-down off
//   ?meter=1                        flies a fixed route and prints the frame rate it got
//
// Read once, as the first thing the app does: route.ts tidies the address right after.

const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);

const LEVELS = ["full", "reduced", "low"];
const asked = LEVELS.indexOf(params.get("quality") ?? "");

/** The quality level the address asks for: 0 full, 1 reduced, 2 low. Null leaves it automatic. */
export const pinnedQuality: number | null = asked < 0 ? null : asked;
export const meterWanted = params.get("meter") === "1";
