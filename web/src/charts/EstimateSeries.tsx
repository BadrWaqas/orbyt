import { useMemo, useState } from "react";
import type { PointerEvent } from "react";

import { formatTonnes } from "../data/format";
import type { ReportedPoint, RollingWindow } from "../data/types";
import { GUTTER_LEFT_PX, GUTTER_RIGHT_PX, useWidth } from "./useWidth";

// EstimateSeries (PLAN.md 9.6): the satellite estimate for every rolling 12-month window as a
// 2 px line in a 20% band, and the reported annual values as steps in the ledger colour. One y
// axis from zero, a hover readout, and a table of the same data.
//
// A window sits at its middle, so the window that is a calendar year lands in the middle of that
// year's step. A window that failed a quality check has no number and leaves a gap.

const HEIGHT_PX = 196;
const MARGIN = { top: 12, bottom: 24 };

interface Point {
  window: RollingWindow;
  /** The middle of the window, in years: 2024.5 is the middle of 2024. */
  t: number;
}

type Measured = Point & { value: number; lo: number; hi: number };

function inYears(isoDate: string): number {
  const [year, month] = isoDate.split("-").map(Number);
  return year + (month - 1) / 12;
}

/** Runs of neighbouring windows that all have a number. */
function runsOf(points: Point[]): Measured[][] {
  const runs: Measured[][] = [];
  let run: Measured[] = [];
  for (const p of points) {
    const { value, lo, hi } = p.window;
    if (value !== null && lo !== null && hi !== null) {
      if (run.length === 0) runs.push(run);
      run.push({ ...p, value, lo, hi });
    } else {
      run = [];
    }
  }
  return runs;
}

/** A step from 1, 2, 2.5, 5 (times a power of ten) that gives at most four intervals. */
function niceStep(max: number): number {
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  return (fraction > 5 ? 10 : fraction > 2.5 ? 5 : fraction > 2 ? 2.5 : fraction > 1 ? 2 : 1) * power;
}

function Chart({ points, reported }: { points: Point[]; reported: ReportedPoint[] }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const runs = useMemo(() => runsOf(points), [points]);

  const first = Math.floor(points[0].t);
  const last = Math.ceil(points[points.length - 1].t);
  const steps = reported.filter((r) => r.year >= first && r.year < last);
  const high = Math.max(...runs.flat().map((p) => p.hi), ...steps.map((r) => r.value));
  const step = niceStep(high);
  const top = Math.ceil(high / step) * step;

  const left = GUTTER_LEFT_PX;
  const right = Math.max(width - GUTTER_RIGHT_PX, left + 1);
  const bottom = HEIGHT_PX - MARGIN.bottom;
  const x = (t: number) => left + ((t - first) / (last - first)) * (right - left);
  const y = (v: number) => bottom - (v / top) * (bottom - MARGIN.top);
  const at = (t: number, v: number) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`;

  const yTicks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) yTicks.push(v);

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = first + ((e.clientX - box.left) / box.width) * (last - first);
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(p.t - t) < Math.abs(points[best].t - t)) best = i;
    });
    setHover(best);
  };
  const active = hover === null ? null : points[hover];
  const passed = runs.flat().length;

  return (
    <div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] leading-4 text-text-2" aria-hidden="true">
        <li className="flex items-center gap-1.5">
          <svg width="16" height="12" viewBox="0 0 16 12">
            <rect width="16" height="12" className="fill-no2" opacity="0.2" />
            <line x1="0" x2="16" y1="6" y2="6" className="stroke-no2" strokeWidth="2" />
          </svg>
          Satellite estimate, 95% interval
        </li>
        <li className="flex items-center gap-1.5">
          <svg width="16" height="12" viewBox="0 0 16 12">
            <line x1="0" x2="16" y1="6" y2="6" className="stroke-ledger" strokeWidth="2" />
          </svg>
          Reported, by year
        </li>
      </ul>
      <div ref={ref} className="mt-1" style={{ height: HEIGHT_PX }}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT_PX}
            role="img"
            aria-label={`Satellite estimate for ${points.length} rolling 12-month windows, ${points[0].window.label} to ${points[points.length - 1].window.label}. ${passed} passed every quality check. The table view has the numbers.`}
            className="block"
          >
            {yTicks.map((v) => (
              <g key={v}>
                <line x1={left} x2={right} y1={y(v)} y2={y(v)} className="stroke-hairline" />
                <text x={left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="chart-axis">
                  {formatTonnes(v)}
                </text>
              </g>
            ))}
            {Array.from({ length: last - first }, (_, i) => first + i).map((year) => (
              <text key={year} x={x(year + 0.5)} y={HEIGHT_PX - 6} textAnchor="middle" className="chart-axis">
                {year}
              </text>
            ))}
            {runs.map((run) => (
              <path
                key={run[0].window.start}
                className="fill-no2"
                opacity="0.2"
                d={`M${run.map((p) => at(p.t, p.hi)).join("L")}L${[...run].reverse().map((p) => at(p.t, p.lo)).join("L")}Z`}
              />
            ))}
            {steps.map((r) => (
              <line
                key={r.year}
                x1={x(r.year)}
                x2={x(r.year + 1)}
                y1={y(r.value)}
                y2={y(r.value)}
                className="stroke-ledger"
                strokeWidth={2}
              />
            ))}
            {runs.map((run) => (
              <path
                key={run[0].window.start}
                className="fill-none stroke-no2"
                strokeWidth={run.length > 1 ? 2 : 6}
                strokeLinecap="round"
                strokeLinejoin="round"
                // A window alone between two gaps is a dot: a line of no length with round ends.
                d={run.length > 1 ? `M${run.map((p) => at(p.t, p.value)).join("L")}` : `M${at(run[0].t, run[0].value)}h0.01`}
              />
            ))}
            {active && (
              <line
                x1={x(active.t)}
                x2={x(active.t)}
                y1={MARGIN.top}
                y2={bottom}
                className="stroke-text-3"
                strokeDasharray="2 3"
              />
            )}
            {active && active.window.value !== null && (
              <circle
                cx={x(active.t)}
                cy={y(active.window.value)}
                r={4}
                className="fill-no2"
                style={{ stroke: "var(--panel-solid)", strokeWidth: 2 }}
              />
            )}
            <rect
              x={left}
              y={0}
              width={right - left}
              height={bottom}
              fill="transparent"
              style={{ touchAction: "pan-y" }}
              onPointerMove={onPointer}
              onPointerDown={onPointer}
            />
          </svg>
        )}
      </div>
      {/* A fixed line and not a floating box: it never covers the curve or a finger. */}
      <p className="mt-1 min-h-8 text-[12px] leading-4 text-text-2">
        {active ? (
          <>
            {active.window.label}:{" "}
            {active.window.value !== null && active.window.lo !== null && active.window.hi !== null
              ? `${formatTonnes(active.window.value)} t (${formatTonnes(active.window.lo)} to ${formatTonnes(active.window.hi)})`
              : "inconclusive, a quality check failed"}
          </>
        ) : (
          "Point at or tap the chart to read a window."
        )}
      </p>
    </div>
  );
}

function Table({ points }: { points: Point[] }) {
  return (
    <div className="max-h-72 overflow-y-auto" tabIndex={0} role="region" aria-label="Estimates by window">
      <table className="w-full border-collapse">
        <caption className="sr-only">Satellite estimate by rolling 12-month window, newest first</caption>
        <thead>
          <tr>
            <th scope="col" className="axis-text py-1.5 text-left">
              12 months
            </th>
            <th scope="col" className="axis-text py-1.5 text-right">
              Satellite estimate, tonnes
            </th>
          </tr>
        </thead>
        <tbody>
          {[...points].reverse().map(({ window: w }) => (
            <tr key={w.start} className="border-t border-hairline align-top">
              <td className="axis-text py-1.5">{w.label}</td>
              <td className="axis-text py-1.5 text-right">
                {w.value !== null && w.lo !== null && w.hi !== null ? (
                  <>
                    <span className="text-text">{formatTonnes(w.value)}</span> ({formatTonnes(w.lo)} to{" "}
                    {formatTonnes(w.hi)})
                  </>
                ) : (
                  "Inconclusive"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The panel section: the estimate over time, as a chart or a table. */
export function EstimateSeries({ rolling, reported }: { rolling: RollingWindow[]; reported: ReportedPoint[] }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const points = useMemo(
    () => rolling.map((window) => ({ window, t: (inYears(window.start) + inYears(window.end)) / 2 })),
    [rolling],
  );
  if (!points.some((p) => p.window.value !== null)) return null;
  return (
    <section className="mt-5 border-t border-hairline pt-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="label">Satellite estimate over time, tonnes</h3>
        <div role="group" aria-label="Show as" className="-mr-2 flex">
          {(["chart", "table"] as const).map((v) => (
            <button key={v} type="button" className="text-button" aria-pressed={view === v} onClick={() => setView(v)}>
              {v === "chart" ? "Chart" : "Table"}
            </button>
          ))}
        </div>
      </div>
      {view === "chart" ? <Chart points={points} reported={reported} /> : <Table points={points} />}
      <p className="mt-2 text-[12px] leading-4 text-text-3">
        Each point covers 12 months and sits at their middle, so neighbours share 11 months. A gap means a
        quality check failed. The band is sampling noise only. Verdicts use calendar years, the only
        windows the register can be compared with.
      </p>
    </section>
  );
}
