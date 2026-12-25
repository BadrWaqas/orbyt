import type { FindingDetail, RollingWindow } from "../data/types";

// Every figure the Crete story states about the satellite estimates, taken from the published data
// at run time (docs/atherinolakkos-trend.md). If the data stops telling this story, `creteFacts`
// returns null and the page says so. tests/crete.test.ts holds the published files to it.

export const PLANT_FINDING = "ph-eu-12a5336d-2024"; // Atherinolakkos
export const OTHER_FINDING = "ph-eu-b143a6fb-2024"; // Los Guinchos, La Palma

/** The day the cable from Attica began its trial operation. Sources: crete/sources.ts. */
export const CABLE_START = "2025-05-24";
/** The day local press reports the last unit of the plant switched off. */
export const LAST_UNIT_OFF = "2025-12-17";

const YEAR = 2024; // the calendar year both plants have a published estimate for

/** Twelve months with an estimate. */
export interface Estimate {
  value: number;
  lo: number;
  hi: number;
  /** The last of the twelve months, "2025-08". */
  upTo: string;
}

export interface CreteFacts {
  reported: { year: number; value: number };
  annual: Estimate & { days: number };
  /** The first window published. */
  first: Estimate;
  /** Windows without an estimate between the first ones and the steady run. */
  earlierGap: number;
  /** The unbroken run of windows that ended before the cable started. */
  steady: { min: number; max: number; lo: number; hi: number };
  before: Estimate;
  /** The last window with an estimate. */
  last: Estimate;
  /** Whole months of the last window that lie before the month the cable started in. */
  monthsBefore: number;
  /** The windows after the last estimate. None of them passed. */
  after: { count: number; badFit: number; weakSignal: number; daysMin: number; daysMax: number };
  other: { annual: Estimate; low: Estimate; failed: number; latest: Estimate };
}

/** The last month a window covers. Its `end` is the first day after it. */
export function lastMonth(window: RollingWindow): string {
  const d = new Date(`${window.end}T00:00:00Z`);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 7);
}

function estimate(w: RollingWindow | undefined): Estimate | null {
  if (!w?.passed || w.value === null || w.lo === null || w.hi === null) return null;
  return { value: w.value, lo: w.lo, hi: w.hi, upTo: lastMonth(w) };
}

function lastIndexOf(windows: RollingWindow[], test: (w: RollingWindow) => boolean): number {
  let i = windows.length - 1;
  while (i >= 0 && !test(windows[i])) i -= 1;
  return i;
}

const monthNumber = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));

export function creteFacts(plant: FindingDetail, other: FindingDetail): CreteFacts | null {
  const windows = plant.rolling ?? [];
  const reported = plant.reported_series.find((p) => p.year === YEAR);
  const annualWindow = windows.find((w) => w.calendar_year === YEAR);
  const annual = estimate(annualWindow);
  const first = estimate(windows[0]);
  const lastIndex = lastIndexOf(windows, (w) => w.passed);
  const last = estimate(windows[lastIndex]);
  const beforeIndex = lastIndexOf(windows, (w) => w.end <= CABLE_START);
  const before = estimate(windows[beforeIndex]);
  if (!reported || !annual || !annualWindow || !first || !last || !before) return null;

  let from = beforeIndex;
  while (from > 0 && windows[from - 1].passed) from -= 1;
  const steady = windows.slice(from, beforeIndex + 1).map((w) => estimate(w)!);
  const after = windows.slice(lastIndex + 1);

  const otherWindows = other.rolling ?? [];
  const otherAnnualIndex = otherWindows.findIndex((w) => w.calendar_year === YEAR);
  const otherAnnual = estimate(otherWindows[otherAnnualIndex]);
  const otherLatest = estimate(otherWindows[otherWindows.length - 1]);
  const since = otherWindows.slice(otherAnnualIndex + 1);
  const otherLow = since
    .map(estimate)
    .filter((e) => e !== null)
    .reduce<Estimate | null>((a, b) => (a && a.value <= b.value ? a : b), null);
  if (!otherAnnual || !otherLatest || !otherLow) return null;

  // What the story says in words, so it is not told over data that says something else: the plant
  // falls well below its interval and stays without an estimate, the other site dips and returns.
  const holds =
    lastIndex > beforeIndex &&
    last.hi < before.lo &&
    after.length > 0 &&
    otherLow.value < otherAnnual.value &&
    otherLatest.value > otherLow.value &&
    otherLow.hi > otherAnnual.lo;
  if (!holds) return null;

  const days = after.map((w) => w.n_days);
  return {
    reported: { year: reported.year, value: reported.value },
    annual: { ...annual, days: annualWindow.n_days },
    first,
    earlierGap: windows.slice(0, from).filter((w) => !w.passed).length,
    steady: {
      min: Math.min(...steady.map((e) => e.value)),
      max: Math.max(...steady.map((e) => e.value)),
      lo: Math.min(...steady.map((e) => e.lo)),
      hi: Math.max(...steady.map((e) => e.hi)),
    },
    before,
    last,
    monthsBefore: monthNumber(CABLE_START) - monthNumber(windows[lastIndex].start),
    after: {
      count: after.length,
      badFit: after.filter((w) => w.gates_failed.includes("poor_fit")).length,
      weakSignal: after.filter((w) => w.gates_failed.includes("low_signal_to_noise")).length,
      daysMin: Math.min(...days),
      daysMax: Math.max(...days),
    },
    other: {
      annual: otherAnnual,
      low: otherLow,
      failed: since.filter((w) => !w.passed).length,
      latest: otherLatest,
    },
  };
}
