import { useState } from "react";
import type { PointerEvent } from "react";

import { useWidth } from "../charts/useWidth";
import { tonnesText } from "./CheckPage";

// One reported series as steps in the record's colour (PLAN.md 9.6 and 9.8): one axis from zero,
// a 2 px line, hover values. A year without a report is a gap in the line, never a zero. The table
// of every value is under the two charts.

const HEIGHT_PX = 200;
const TOP_PX = 28;
const BOTTOM_PX = 24;
const FIRST_YEAR = 2007; // the register's first reporting year

/** The largest of 1, 2, 2.5 and 5 times a power of ten that still gives about three intervals. */
function niceStep(max: number): number {
  const raw = max / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  const nice = [5, 2.5, 2, 1].find((n) => raw / power >= n) ?? 1;
  return nice * power;
}

const HALF_YEAR_PX = 15; // half of a year's label, so the last one is not cut at the edge

const short = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
/** Axis values: "2,000", "250k", "7.5M". The full number is on the chart and in the table. */
function axisText(v: number): string {
  if (v >= 1e6) return `${short.format(v / 1e6)}M`;
  if (v >= 1e4) return `${short.format(v / 1e3)}k`;
  return short.format(v);
}

interface Props {
  gas: string;
  series: readonly (readonly [number, number])[];
  lastYear: number;
  unusual: readonly number[];
}

export function YearSeries({ gas, series, lastYear, unusual }: Props) {
  const [ref, width] = useWidth();
  const [hoverYear, setHoverYear] = useState<number | null>(null);
  const max = Math.max(...series.map(([, v]) => v));
  const step = max > 0 ? niceStep(max) : 1;
  const top = Math.max(1, Math.ceil(max / step - 1e-9)) * step;
  const last = Math.max(lastYear, series[series.length - 1][0]);
  const left = 40;
  const right = Math.max(width - 4, left + 1);
  const bottom = HEIGHT_PX - BOTTOM_PX;
  const slot = (right - left) / (last - FIRST_YEAR + 1);
  const x = (year: number) => left + (year - FIRST_YEAR + 0.5) * slot;
  const y = (value: number) => bottom - (value / top) * (bottom - TOP_PX);

  // Runs of years in a row. Each is one line with a pale fill down to zero.
  const runs: [number, number][][] = [];
  for (const [year, value] of series) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1][0] === year - 1) run.push([year, value]);
    else runs.push([[year, value]]);
  }
  const line = (run: [number, number][]) =>
    run
      .map(([year, value], i) => {
        const h = `${i === 0 ? `M${(x(year) - slot / 2).toFixed(1)},` : "V"}${y(value).toFixed(1)}`;
        return `${h}H${(x(year) + slot / 2).toFixed(1)}`;
      })
      .join("");

  const shown =
    series.find(([year]) => year === hoverYear) ?? series[series.length - 1];
  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const year = FIRST_YEAR + (e.clientX - box.left) / slot - 0.5;
    const nearest = series.reduce((a, b) => (Math.abs(b[0] - year) < Math.abs(a[0] - year) ? b : a));
    setHoverYear(nearest[0]);
  };

  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  const years = [2010, 2015, 2020, last].filter((v, i, all) => i === 3 || all[3] - v >= 2);
  const span = series.length === 1 ? `${series[0][0]}` : `${series[0][0]} to ${series[series.length - 1][0]}`;
  const end = series[series.length - 1];

  return (
    <div ref={ref} className="relative" style={{ height: HEIGHT_PX }}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT_PX}
          role="img"
          aria-label={`Reported ${gas} by year, ${span}. ${tonnesText(end[1])} tonnes in ${end[0]}. Every value is in the table below.`}
          className="block"
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={left} x2={right} y1={y(v)} y2={y(v)} className="stroke-hairline" />
              <text x={left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="chart-axis">
                {axisText(v)}
              </text>
            </g>
          ))}
          {years.map((year) => (
            <text key={year} x={Math.min(x(year), width - HALF_YEAR_PX)} y={HEIGHT_PX - 6} textAnchor="middle" className="chart-axis">
              {year}
            </text>
          ))}
          {runs.map((run) => {
            const from = (x(run[0][0]) - slot / 2).toFixed(1);
            return (
              <g key={run[0][0]}>
                <path d={`${line(run)}V${bottom}H${from}Z`} className="check-area" />
                <path d={line(run)} className="fill-none stroke-ledger" strokeWidth={2} strokeLinejoin="round" />
              </g>
            );
          })}
          {series
            .filter(([year]) => unusual.includes(year) && year !== shown[0])
            .map(([year, value]) => (
              <circle key={year} cx={x(year)} cy={y(value)} r={4} className="check-unusual" />
            ))}
          {hoverYear !== null && (
            <line x1={x(shown[0])} x2={x(shown[0])} y1={TOP_PX - 6} y2={bottom} className="stroke-text-3" strokeDasharray="2 3" />
          )}
          <circle
            cx={x(shown[0])}
            cy={y(shown[1])}
            r={4.5}
            className={unusual.includes(shown[0]) ? "check-unusual" : "fill-ledger"}
          />
          <text
            x={Math.min(Math.max(x(shown[0]), left + 52), right - 52)}
            y={14}
            textAnchor="middle"
            className="chart-value"
          >
            {shown[0]}: {tonnesText(shown[1])} t
          </text>
          <rect
            x={left}
            y={0}
            width={right - left}
            height={bottom}
            fill="transparent"
            style={{ touchAction: "pan-y" }}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => setHoverYear(null)}
          />
        </svg>
      )}
    </div>
  );
}
