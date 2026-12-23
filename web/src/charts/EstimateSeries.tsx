import { useMemo, useState } from "react";
import type { PointerEvent } from "react";

import { formatTonnes } from "../data/format";
import type { ReportedPoint, RollingWindow } from "../data/types";
import { ReportedSeriesTable } from "./ReportedSeries";
import { GUTTER_LEFT_PX, useWidth } from "./useWidth";

// EstimateSeries (PLAN.md 9.6 and 9.8): the satellite estimate for every 12 months, stepped by one
// month, as a 2 px line in a band for its interval, over the reported annual values as steps. One
// y axis from zero. A window that failed a quality check has no estimate and leaves a gap.
//
// An estimate covers a whole year, so it is drawn at the middle of its 12 months. The one for a
// calendar year then sits in the middle of that year's reported step.

const HEIGHT_PX = 232;
const MARGIN = { top: 30, right: 8, bottom: 24 };
const YEARS_SHOWN = 10; // enough of the record to see its trend, with room for the estimates
const DOT_OUTLINE = { stroke: "var(--panel-solid)", strokeWidth: 2 };

interface Point {
  at: number;
  label: string;
  value: number;
  lo: number;
  hi: number;
  calendarYear: number | null;
}

/** A date as a fraction of its year: 2024-07-01 is about 2024.5. */
function yearFraction(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.getUTCFullYear() + (d.getUTCMonth() + (d.getUTCDate() - 1) / 31) / 12;
}

/** Runs of neighbouring windows with an estimate. */
function toRuns(rolling: RollingWindow[]): Point[][] {
  const runs: Point[][] = [];
  let open = false;
  for (const w of rolling) {
    if (!w.passed || w.value === null || w.lo === null || w.hi === null) {
      open = false;
      continue;
    }
    if (!open) runs.push([]);
    open = true;
    runs[runs.length - 1].push({
      at: (yearFraction(w.start) + yearFraction(w.end)) / 2,
      label: w.label,
      value: w.value,
      lo: w.lo,
      hi: w.hi,
      calendarYear: w.calendar_year,
    });
  }
  return runs;
}

/** Whether there is any estimate over time to draw. */
export function hasEstimates(rolling: RollingWindow[] | null | undefined): rolling is RollingWindow[] {
  return !!rolling?.some((w) => w.passed && w.value !== null);
}

function niceStep(max: number): number {
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  return (fraction > 5 ? 10 : fraction > 2.5 ? 5 : fraction > 2 ? 2.5 : fraction > 1 ? 2 : 1) * power;
}

interface Props {
  series: ReportedPoint[];
  rolling: RollingWindow[];
}

export function EstimateSeriesChart({ series, rolling }: Props) {
  const [ref, width] = useWidth();
  const [hoverAt, setHoverAt] = useState<number | null>(null);
  const runs = useMemo(() => toRuns(rolling), [rolling]);
  const points = runs.flat();

  const last = Math.max(Math.floor(points[points.length - 1].at), series[series.length - 1]?.year ?? 0);
  const first = last - YEARS_SHOWN + 1;
  const reported = series.filter((p) => p.year >= first);
  const highest = Math.max(...reported.map((p) => p.value), ...points.map((p) => p.hi));
  const step = niceStep(highest);
  const top = Math.ceil(highest / step) * step;

  const plotLeft = GUTTER_LEFT_PX;
  const plotRight = Math.max(width - MARGIN.right, plotLeft + 1);
  const plotBottom = HEIGHT_PX - MARGIN.bottom;
  const x = (at: number) => plotLeft + ((at - first) / (last + 1 - first)) * (plotRight - plotLeft);
  const y = (value: number) => plotBottom - (value / top) * (plotBottom - MARGIN.top);
  const xy = (at: number, value: number) => `${x(at).toFixed(1)},${y(value).toFixed(1)}`;

  let steps = "";
  reported.forEach((p, i) => {
    const joined = i > 0 && reported[i - 1].year === p.year - 1;
    steps += `${joined ? "V" + y(p.value).toFixed(1) : "M" + xy(p.year, p.value)}H${x(p.year + 1).toFixed(1)}`;
  });

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHoverAt(first + ((e.clientX - box.left) / box.width) * (last + 1 - first));
  };
  // The nearest estimate, or the reported year where there is no estimate close by.
  const nearest =
    hoverAt === null ? null : points.reduce((a, b) => (Math.abs(b.at - hoverAt) < Math.abs(a.at - hoverAt) ? b : a));
  const hovered = nearest && hoverAt !== null && Math.abs(nearest.at - hoverAt) < 0.35 ? nearest : null;
  const hoveredYear = hoverAt === null ? null : (reported.find((p) => p.year === Math.floor(hovered?.at ?? hoverAt)) ?? null);

  const yTicks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) yTicks.push(v);
  const years = Array.from({ length: YEARS_SHOWN }, (_, i) => first + i).filter((year) => (last - year) % 2 === 0);

  const summary =
    `Reported NOx by year from ${reported[0]?.year ?? first}, and the satellite estimate for each 12 months ` +
    `from ${points[0].label} to ${points[points.length - 1].label}: ` +
    `${formatTonnes(Math.min(...points.map((p) => p.value)))} to ${formatTonnes(Math.max(...points.map((p) => p.value)))} tonnes.`;

  return (
    <div>
      <ul className="chart-legend" aria-hidden="true">
        <li>
          <svg width="16" height="10" viewBox="0 0 16 10">
            <path d="M0 7h8V3h8" className="fill-none stroke-ledger" strokeWidth="2" />
          </svg>
          Reported each year
        </li>
        <li>
          <svg width="16" height="10" viewBox="0 0 16 10">
            <rect width="16" height="10" className="fill-no2" opacity="0.2" />
            <path d="M0 5h16" className="stroke-no2" strokeWidth="2" />
          </svg>
          Satellite, 12 months at a time
        </li>
      </ul>
      <div ref={ref} className="relative" style={{ height: HEIGHT_PX }}>
        {width > 0 && (
          <svg width={width} height={HEIGHT_PX} role="img" aria-label={summary} className="block">
            {yTicks.map((v) => (
              <g key={v}>
                <line x1={plotLeft} x2={plotRight} y1={y(v)} y2={y(v)} className="stroke-hairline" />
                <text x={plotLeft - 8} y={y(v)} dy="0.32em" textAnchor="end" className="chart-axis">
                  {formatTonnes(v)}
                </text>
              </g>
            ))}
            {years.map((year) => (
              <text key={year} x={x(year + 0.5)} y={HEIGHT_PX - 6} textAnchor="middle" className="chart-axis">
                {year}
              </text>
            ))}

            {runs.map((run) => (
              <path
                key={`band-${run[0].at}`}
                d={`M${run.map((p) => xy(p.at, p.hi)).join("L")}L${[...run].reverse().map((p) => xy(p.at, p.lo)).join("L")}Z`}
                className="fill-no2"
                opacity={0.2}
              />
            ))}
            <path d={steps} className="fill-none stroke-ledger" strokeWidth={2} strokeLinejoin="round" />
            {runs.map((run) => (
              <path
                key={`line-${run[0].at}`}
                d={`M${run.map((p) => xy(p.at, p.value)).join("L")}`}
                className="fill-none stroke-no2"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {/* The windows that are a calendar year: the only ones set against the register. */}
            {points
              .filter((p) => p.calendarYear !== null)
              .map((p) => (
                <circle key={p.at} cx={x(p.at)} cy={y(p.value)} r={4} className="fill-no2" style={DOT_OUTLINE} />
              ))}

            {(hovered || hoveredYear) && (
              <g>
                <line
                  x1={x(hovered?.at ?? hoveredYear!.year + 0.5)}
                  x2={x(hovered?.at ?? hoveredYear!.year + 0.5)}
                  y1={MARGIN.top - 4}
                  y2={plotBottom}
                  className="stroke-text-3"
                  strokeDasharray="2 3"
                />
                {hovered && <circle cx={x(hovered.at)} cy={y(hovered.value)} r={5} className="fill-no2" style={DOT_OUTLINE} />}
                {hoveredYear && !hovered && (
                  <circle cx={x(hoveredYear.year + 0.5)} cy={y(hoveredYear.value)} r={4} className="fill-ledger" style={DOT_OUTLINE} />
                )}
              </g>
            )}
            <rect
              x={plotLeft}
              y={0}
              width={plotRight - plotLeft}
              height={plotBottom}
              fill="transparent"
              style={{ touchAction: "pan-y" }}
              onPointerMove={onPointer}
              onPointerDown={onPointer}
              onPointerLeave={() => setHoverAt(null)}
            />
          </svg>
        )}
        {(hovered || hoveredYear) && (
          <p className="chart-readout">
            {hovered ? (
              <>
                <span className="axis-text">{hovered.label}</span>{" "}
                <span className="text-no2">{formatTonnes(hovered.value)} t</span>{" "}
                <span className="axis-text">
                  {formatTonnes(hovered.lo)} to {formatTonnes(hovered.hi)}
                </span>
              </>
            ) : (
              <>
                <span className="axis-text">{hoveredYear!.year}</span>{" "}
                <span className="record-source">{formatTonnes(hoveredYear!.value)} t reported</span>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}

export function EstimateSeriesTable({ series, rolling }: Props) {
  return (
    <>
      <ReportedSeriesTable series={series} />
      <table className="mt-6 w-full border-collapse">
        <caption className="sr-only">Satellite estimate for each 12 months, newest first</caption>
        <thead>
          <tr>
            <th scope="col" className="axis-text py-1.5 text-left">
              12 months
            </th>
            <th scope="col" className="axis-text py-1.5 text-right">
              Satellite, tonnes
            </th>
            <th scope="col" className="axis-text w-[34%] py-1.5 text-right">
              95% interval
            </th>
          </tr>
        </thead>
        <tbody>
          {[...rolling].reverse().map((w) => {
            const ok = w.passed && w.value !== null && w.lo !== null && w.hi !== null;
            return (
              <tr key={w.start} className="border-t border-hairline">
                <td className="axis-text py-1.5">{w.label}</td>
                <td className="py-1.5 text-right text-[14px] leading-5 tabular-nums text-text">
                  {ok ? formatTonnes(w.value as number) : "Inconclusive"}
                </td>
                <td className="axis-text py-1.5 text-right">
                  {ok ? `${formatTonnes(w.lo as number)} to ${formatTonnes(w.hi as number)}` : ""}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
