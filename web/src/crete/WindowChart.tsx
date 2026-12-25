import { useState } from "react";

import { formatDay, formatTonnes } from "../data/format";
import type { ReportedPoint, RollingWindow } from "../data/types";
import { CABLE_START, LAST_UNIT_OFF, lastMonth, type Estimate } from "./facts";
import { useSize } from "./useSize";

// Every 12-month estimate as one upright bar: its height is the 95% interval, the dot is the
// estimate. A window that failed a quality check has no bar. It gets a hollow mark in a strip
// under the axis, away from the scale, because no estimate is not the same as zero.
//
// A bar stands at the last month of its window, so a bar to the left of the cable's line holds
// no day after the cable started. (The panel's chart puts each estimate at the middle instead.)

const TOP_T = 18_000;
const TICKS = [0, 5_000, 10_000, 15_000];
const FIRST = 2023.42;
const LAST = 2026.92;
const STAGGER_MS = 28;

/** A date as a fraction of its year. */
function at(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`);
  const year = d.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  return year + (d.getTime() - start) / (Date.UTC(year + 1, 0, 1) - start);
}

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
export const monthName = (yearMonth: string) => monthYear.format(new Date(`${yearMonth}-01T00:00:00Z`));

interface Props {
  rolling: RollingWindow[];
  reported: ReportedPoint[];
  /** Windows that show: only the calendar year 2024, or all that end by this month. */
  upTo: string | "2024 only";
  /** Whether the windows without an estimate have been told about yet. */
  failures: boolean;
  /** Estimates that carry their value and interval in words. */
  labels: readonly (Estimate & { side: "right" | "above" })[];
  events: readonly ("cable" | "off")[];
  /** The name of the site, when two charts stand together. */
  name?: string;
  /** Words over the empty stretch at the right. */
  emptyNote?: string;
  years: boolean;
}

const EVENT = {
  cable: { date: CABLE_START, words: "Cable starts" },
  off: { date: LAST_UNIT_OFF, words: "Last unit off, says local press" },
};

export function WindowChart({ rolling, reported, upTo, failures, labels, events, name, emptyNote, years }: Props) {
  const [ref, { width, height }] = useSize();
  const [hover, setHover] = useState<RollingWindow | null>(null);
  const left = 46;
  const right = Math.max(width - 6, left + 1);
  const top = name || events.length ? 44 : 20;
  const strip = 22;
  const bottom = Math.max(height - strip - (years ? 24 : 4), top + 1);
  const x = (t: number) => left + ((t - FIRST) / (LAST - FIRST)) * (right - left);
  const y = (tonnes: number) => bottom - (tonnes / TOP_T) * (bottom - top);
  const step = (right - left) / ((LAST - FIRST) * 12);
  const bar = Math.max(3, Math.min(9, step * 0.5));

  const shown = (w: RollingWindow) =>
    (upTo === "2024 only" ? w.calendar_year === 2024 : lastMonth(w) <= upTo) && (w.passed || failures);

  return (
    <div ref={ref} className="crete-chart">
      {width > 0 && (
        <svg width={width} height={height}>
          {TICKS.filter((v) => bottom - top > 90 || v % 10_000 === 0).map((v) => (
            <g key={v}>
              <line x1={left} x2={right} y1={y(v)} y2={y(v)} className="stroke-hairline" />
              <text x={left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="chart-axis">
                {formatTonnes(v)}
              </text>
            </g>
          ))}
          {years &&
            [2024, 2025, 2026].map((year) => (
              <g key={year}>
                <line x1={x(year)} x2={x(year)} y1={bottom + strip} y2={bottom + strip + 6} className="stroke-text-3" />
                <text x={x(year + (year === 2026 ? 0.42 : 0.5))} y={height - 6} textAnchor="middle" className="chart-axis">
                  {year}
                </text>
              </g>
            ))}

          {events.map((id) => {
            const line = x(at(EVENT[id].date));
            const end = id === "off";
            return (
              <g key={id} className="crete-event" data-kind={id}>
                <line x1={line} x2={line} y1={end ? 34 : 14} y2={bottom + strip} />
                {width < 560 && end ? (
                  <text>
                    <tspan x={line + 6} y={42}>
                      Last unit off,
                    </tspan>
                    <tspan x={line + 6} y={58}>
                      17 Dec (press)
                    </tspan>
                  </text>
                ) : (
                  // Of two charts, the upper one names the line that runs through both.
                  !(name && years) && <text x={line + 6} y={end ? 42 : 20}>
                    {EVENT[id].words}, {formatDay(EVENT[id].date).slice(0, -5)}
                  </text>
                )}
              </g>
            );
          })}

          {reported
            .filter((p) => p.year >= 2023)
            .map((p) => (
              <line
                key={p.year}
                x1={x(p.year + 1) - step * 1.3}
                x2={x(p.year + 1) + step * 1.3}
                y1={y(p.value)}
                y2={y(p.value)}
                className="crete-reported"
              />
            ))}

          {rolling.map((w, i) => {
            const t = x(at(w.end));
            const style = { transitionDelay: `${upTo === "2024 only" ? 0 : (i % 14) * STAGGER_MS}ms` };
            return (
              <g key={w.start} className="crete-window" data-shown={shown(w)} style={style}>
                {w.passed && w.value !== null && w.lo !== null && w.hi !== null ? (
                  <>
                    <rect x={t - bar / 2} width={bar} y={y(w.hi)} height={y(w.lo) - y(w.hi)} rx={bar / 2} />
                    <circle cx={t} cy={y(w.value)} r={bar / 2 + 0.5} />
                  </>
                ) : (
                  <circle cx={t} cy={bottom + strip / 2} r={Math.min(3.5, step * 0.32)} className="crete-failed" />
                )}
              </g>
            );
          })}

          {emptyNote && (
            <text x={right - 2} y={bottom - 10} textAnchor="end" className="crete-empty-note">
              {emptyNote}
            </text>
          )}
          {labels.map((e) => {
            const w = rolling.find((r) => lastMonth(r) === e.upTo);
            if (!w) return null;
            // Beside its dot, or beside the top of its bar where lower bars follow.
            const tx = x(at(w.end)) + (e.side === "right" ? bar / 2 + 10 : -bar / 2);
            const ty = e.side === "right" ? y(e.value) : y(e.hi) - 24;
            return (
              <g key={e.upTo} className="crete-label">
                <text x={tx} y={ty - 4} className="crete-label-value">
                  {formatTonnes(e.value)} t
                </text>
                <text x={tx} y={ty + 13}>
                  {formatTonnes(e.lo)} to {formatTonnes(e.hi)}
                </text>
              </g>
            );
          })}

          {name && (
            <text x={left} y={26} className="crete-chart-name">
              {name}
            </text>
          )}
          {/* A finger or a pointer reads any window. */}
          {rolling.filter(shown).map((w) => (
            <rect
              key={w.start}
              x={x(at(w.end)) - step / 2}
              width={step}
              y={top}
              height={bottom + strip - top}
              fill="transparent"
              onPointerEnter={() => setHover(w)}
              onPointerLeave={() => setHover(null)}
            />
          ))}
        </svg>
      )}
      {hover && (
        <p className="chart-readout">
          <span className="axis-text">{hover.label}</span>{" "}
          {hover.passed && hover.value !== null && hover.lo !== null && hover.hi !== null ? (
            <>
              <span className="text-no2">{formatTonnes(hover.value)} t</span>{" "}
              <span className="axis-text">
                {formatTonnes(hover.lo)} to {formatTonnes(hover.hi)}
              </span>
            </>
          ) : (
            <span className="axis-text">Inconclusive</span>
          )}
        </p>
      )}
    </div>
  );
}
