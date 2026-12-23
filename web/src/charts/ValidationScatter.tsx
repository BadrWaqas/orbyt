import { useState } from "react";
import type { PointerEvent } from "react";

import { formatRatio, formatTonnes } from "../data/format";
import type { ValidationEstimate, ValidationReference } from "../data/types";
import { GUTTER_LEFT_PX, useWidth } from "./useWidth";

// The validation scatter (PLAN.md M4.6 and 9.8): the monitors across, the satellite estimate up,
// a whisker for the 95% interval. Both axes share one logarithmic scale, so equal ratios are
// equal distances: the diagonal is "estimate equals reference" and the band is a factor of two.
// One hue for the measurement. Isolated plants and the others differ by shape, not by colour.

const MARGIN = { top: 12, right: 12, bottom: 28 };
const MAX_HEIGHT_PX = 520;
const DOT_RADIUS_PX = 5;
const DIAMOND_PX = 6.5;
const TICKS = [500, 1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000, 200_000];

/** An estimate that passed every check, with everything the chart needs known to be there. */
export interface PlottedEstimate {
  key: string;
  row: ValidationEstimate;
  estimate: number;
  lo: number;
  hi: number;
  /** The value to compare with, for each reference. */
  reference: Record<ValidationReference, number>;
}

export function plotted(rows: ValidationEstimate[]): PlottedEstimate[] {
  return rows.flatMap((row) => {
    const { estimate_t, lo, hi, monitors_t, all_sources_t } = row;
    if (!row.passed || estimate_t === null || !lo || !hi || !monitors_t || !all_sources_t) return [];
    return [
      {
        key: `${row.subject_id}-${row.year}`,
        row,
        estimate: estimate_t,
        lo,
        hi,
        reference: { monitors: monitors_t, all_sources: all_sources_t },
      },
    ];
  });
}

/** What a point is compared with, as it reads in a sentence. */
export const REFERENCE_TEXT: Record<ValidationReference, string> = {
  monitors: "Stack monitors",
  all_sources: "All known sources",
};

function Mark({ x, y, isolated, active }: { x: number; y: number; isolated: boolean; active: boolean }) {
  const className = isolated ? "val-mark" : "val-mark val-mark-open";
  if (isolated) return <circle cx={x} cy={y} r={DOT_RADIUS_PX + (active ? 1.5 : 0)} className={className} />;
  const d = DIAMOND_PX + (active ? 1.5 : 0);
  return <path d={`M${x},${y - d}L${x + d},${y}L${x},${y + d}L${x - d},${y}Z`} className={className} />;
}

/** The legend's own small drawing of a mark, so shape and key cannot drift apart. */
export function MarkKey({ isolated }: { isolated: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <Mark x={9} y={9} isolated={isolated} active={false} />
    </svg>
  );
}

interface Props {
  points: PlottedEstimate[];
  reference: ValidationReference;
}

export function ValidationScatter({ points, reference }: Props) {
  const [ref, width] = useWidth();
  const [activeKey, setActiveKey] = useState<string | null>(null);

  // The scale covers both references, so the axes hold still when the reader switches.
  const values = points.flatMap((p) => [p.lo, p.hi, p.reference.monitors, p.reference.all_sources]);
  const min = Math.min(...values) / 1.25;
  const max = Math.max(...values) * 1.25;
  const height = Math.min(width, MAX_HEIGHT_PX);
  const left = GUTTER_LEFT_PX;
  const right = Math.max(width - MARGIN.right, left + 1);
  const bottom = Math.max(height - MARGIN.bottom, MARGIN.top + 1);
  const share = (v: number) => Math.log(Math.min(Math.max(v, min), max) / min) / Math.log(max / min);
  const x = (v: number) => left + share(v) * (right - left);
  const y = (v: number) => bottom - share(v) * (bottom - MARGIN.top);
  const ticks = TICKS.filter((t) => t >= min && t <= max);
  const band = [
    [min, min / 2],
    [min, min * 2],
    [max / 2, max],
    [max, max],
    [max, max / 2],
    [min * 2, min],
  ];

  const active = points.find((p) => p.key === activeKey) ?? null;
  const describe = (p: PlottedEstimate) =>
    `${p.row.name}, ${p.row.year}. Satellite estimate ${formatTonnes(p.estimate)} tonnes, 95% interval ` +
    `${formatTonnes(p.lo)} to ${formatTonnes(p.hi)}. ${REFERENCE_TEXT[reference]} ` +
    `${formatTonnes(p.reference[reference])} tonnes. Ratio ${formatRatio(p.estimate / p.reference[reference])}.`;

  // The nearest point to the pointer, so a finger never has to land on a 10 px dot.
  const pick = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left + left;
    const py = e.clientY - box.top + MARGIN.top;
    let best: PlottedEstimate | null = null;
    let distance = Infinity;
    for (const p of points) {
      const nearestY = Math.min(Math.max(py, y(p.hi)), y(p.lo)); // anywhere along the whisker
      const d = Math.hypot(x(p.reference[reference]) - px, nearestY - py);
      if (d < distance) [best, distance] = [p, d];
    }
    setActiveKey(best?.key ?? null);
  };

  return (
    <div className="val-chart">
      <p className="axis-text">Satellite estimate, tonnes a year</p>
      <div ref={ref} style={{ minHeight: height || 300 }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="group"
            aria-label={`Scatter of ${points.length} satellite estimates against ${REFERENCE_TEXT[reference].toLowerCase()}. The same numbers are in the table below.`}
          >
            <polygon
              className="val-band"
              points={band.map(([a, b]) => `${x(a).toFixed(1)},${y(b).toFixed(1)}`).join(" ")}
            />
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={right} y1={y(t)} y2={y(t)} className="stroke-hairline" />
                <line x1={x(t)} x2={x(t)} y1={MARGIN.top} y2={bottom} className="stroke-hairline" />
                <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="chart-axis">
                  {formatTonnes(t)}
                </text>
                <text x={x(t)} y={bottom + 18} textAnchor="middle" className="chart-axis">
                  {formatTonnes(t)}
                </text>
              </g>
            ))}
            <line x1={x(min)} y1={y(min)} x2={x(max)} y2={y(max)} className="val-equal" />

            <rect
              x={left}
              y={MARGIN.top}
              width={right - left}
              height={bottom - MARGIN.top}
              fill="transparent"
              style={{ touchAction: "pan-y" }}
              onPointerMove={pick}
              onPointerDown={pick}
            />

            {points.map((p) => {
              const cx = x(p.reference[reference]);
              const on = p.key === activeKey;
              const labelLeft = cx > (left + right) / 2;
              return (
                <g
                  key={p.key}
                  className="val-point"
                  data-active={on}
                  data-aside={active !== null && !on}
                  tabIndex={0}
                  role="img"
                  aria-label={describe(p)}
                  onFocus={() => setActiveKey(p.key)}
                >
                  <line x1={cx} x2={cx} y1={y(p.hi)} y2={y(p.lo)} className="val-whisker" />
                  <Mark x={cx} y={y(p.estimate)} isolated={p.row.isolated} active={on} />
                  {/* Named on the chart only where the point needs explaining. */}
                  {p.row.unmonitored_flag && (
                    <text
                      x={cx + (labelLeft ? -14 : 14)}
                      y={y(p.estimate)}
                      dy="0.32em"
                      textAnchor={labelLeft ? "end" : "start"}
                      className="chart-note"
                    >
                      {p.row.name}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <p className="axis-text text-right">{REFERENCE_TEXT[reference]}, tonnes a year</p>
      <div className="val-readout">
        {active ? (
          <>
            <p className="text-text">
              {active.row.name}, {active.row.year}
            </p>
            <p>
              Satellite estimate {formatTonnes(active.estimate)} t ({formatTonnes(active.lo)} to{" "}
              {formatTonnes(active.hi)}).{" "}
              <span className="text-ledger">
                {REFERENCE_TEXT[reference]} {formatTonnes(active.reference[reference])} t.
              </span>{" "}
              Ratio {formatRatio(active.estimate / active.reference[reference])}.
            </p>
          </>
        ) : (
          <p>Point at, tap or tab to a mark to read its numbers.</p>
        )}
      </div>
    </div>
  );
}
