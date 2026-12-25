import type { ReactNode } from "react";

import { DayFrame } from "../charts/DayFrame";
import { formatOneDecimal, formatTonnes } from "../data/format";
import { intervals, spread } from "../data/methodDiagram";
import type { DayRow, Evidence, Finding, Observed, PlumeProfileData } from "../data/types";
import { plumeFrames } from "../modules/pollution-hunter/plumeClock";

// The small diagrams of the method drawer (PLAN.md 9.6): one for each of the five steps, drawn
// from the open facility's own files. They show the idea. The charts with axes are further down
// the panel, under "How the number comes out".

const DAYS_SHOWN = 8;

function Days({ evidence, days }: { evidence: Evidence; days: DayRow[] }) {
  const shown = spread(plumeFrames(days), DAYS_SHOWN);
  return (
    <>
      <span className="method-days" role="img" aria-label={`${shown.length} of the daily satellite pictures around the site, north up.`}>
        {shown.map((d) => (
          <DayFrame key={d.date} src={evidence.flipbook} sheet={evidence.flipbook_sheet} day={d} />
        ))}
      </span>
      <span className="method-note">{shown.length} of those days, spread over the year. A plume shows on some.</span>
    </>
  );
}

/** A line for each day, pointing where that day's wind blew. */
function Winds({ days, turned }: { days: DayRow[]; turned: boolean }) {
  return (
    <svg width="72" height="72" viewBox="-36 -36 72 72" aria-hidden="true">
      <circle r="34" className="fill-none stroke-hairline" />
      <g className="stroke-text-2" strokeWidth="1" opacity={turned ? 1 : 0.35}>
        {turned ? (
          <path d="M0,0H30M24,-5l6,5l-6,5" className="fill-none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          days.map((d) => {
            const to = ((d.wind_dir_deg + 180) * Math.PI) / 180;
            return <line key={d.date} x1="0" y1="0" x2={30 * Math.sin(to)} y2={-30 * Math.cos(to)} />;
          })
        )}
      </g>
      <circle r="2.5" className="fill-no2" />
    </svg>
  );
}

function Turning({ days }: { days: DayRow[] }) {
  return (
    <>
      <span
        className="method-winds"
        role="img"
        aria-label={`The wind directions of ${days.length} days before turning, and the one direction they share afterwards.`}
      >
        <Winds days={days} turned={false} />
        <svg width="20" height="12" viewBox="0 0 20 12" aria-hidden="true">
          <path d="M1 6h17M13 1l5 5-5 5" className="fill-none stroke-text-3" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <Winds days={days} turned />
      </span>
      <span className="method-note">Where the wind blew on each of the {days.length} days, then after turning.</span>
    </>
  );
}

function Average({ evidence, year }: { evidence: Evidence; year: string }) {
  return (
    <>
      <img
        className="method-stack"
        src={evidence.stack_image}
        alt={`The average of ${evidence.stack.n_days} days in ${year}, with the wind blowing to the right.`}
      />
      <span className="method-note">
        The average of all {evidence.stack.n_days} days, wind to the right.
      </span>
    </>
  );
}

const CURVE = { width: 320, height: 84, pad: 6 };

function Curve({ profile }: { profile: PlumeProfileData }) {
  const { t_h: t, flux_mol_s: flux, fit_mol_s: fit } = profile;
  const known = [...flux, ...fit].filter((v): v is number => v !== null);
  const low = Math.min(0, ...known);
  const high = Math.max(...known);
  const x = (h: number) => ((h - t[0]) / (t[t.length - 1] - t[0])) * CURVE.width;
  const y = (v: number) => CURVE.height - CURVE.pad - ((v - low) / (high - low)) * (CURVE.height - 2 * CURVE.pad);
  const line = t.flatMap((h, i) => (fit[i] === null ? [] : [`${x(h).toFixed(1)},${y(fit[i]).toFixed(1)}`]));
  const { t0, tau } = profile.fit;
  return (
    <>
      <svg
        className="method-curve"
        viewBox={`0 0 ${CURVE.width} ${CURVE.height}`}
        role="img"
        aria-label={`The averaged plume as dots and the fitted curve. It rises at the source and fades with a lifetime of ${formatOneDecimal(tau)} hours.`}
      >
        {/* One lifetime, from where the fitted plume starts. */}
        <rect x={x(t0)} width={x(t0 + tau) - x(t0)} y="0" height={CURVE.height} className="fill-raised" />
        <line x1="0" x2={CURVE.width} y1={y(0)} y2={y(0)} className="stroke-hairline" />
        <line x1={x(0)} x2={x(0)} y1="0" y2={CURVE.height} className="stroke-text-3" strokeDasharray="2 3" />
        {t.map((h, i) =>
          flux[i] === null ? null : <circle key={h} cx={x(h)} cy={y(flux[i])} r="1.8" className="fill-no2-mark" />,
        )}
        <polyline points={line.join(" ")} className="fill-none stroke-no2" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <span className="method-note">
        Dots: the average. Line: the fitted curve. Dashed: the source. The lighter part is one lifetime.
      </span>
    </>
  );
}

function Uncertainty({ finding, observed }: { finding: Finding; observed: Observed }) {
  const range = intervals(finding);
  if (!range) return null;
  const { sampling, full } = range;
  const { claimed } = finding;
  const end = Math.max(full?.hi ?? 0, sampling.hi, claimed?.value ?? 0) * 1.05;
  const at = (v: number) => `${(v / end) * 100}%`;
  const wide = full ? ` With the 40% added, ${formatTonnes(full.lo)} to ${formatTonnes(full.hi)} t.` : "";
  return (
    <>
      <span
        className="method-range"
        role="img"
        aria-label={`On a line from zero: the estimate at ${formatTonnes(observed.value)} t, sampling noise from ${formatTonnes(sampling.lo)} to ${formatTonnes(sampling.hi)} t.${wide}`}
      >
        {full && <span className="method-range-full" style={{ left: at(full.lo), width: at(full.hi - full.lo) }} />}
        <span className="method-range-sampling" style={{ left: at(sampling.lo), width: at(sampling.hi - sampling.lo) }} />
        <span className="method-range-dot" style={{ left: at(observed.value) }} />
        {claimed && <span className="method-range-claimed" style={{ left: at(claimed.value) }} />}
      </span>
      <span className="method-note">
        From zero, left. Dot: the estimate. Thick line: sampling noise.
        {full && ` Thin line: with the 40% added, ${formatTonnes(full.lo)} to ${formatTonnes(full.hi)} t.`}
        {claimed && ` Pale mark: ${finding.validation_site ? "the stack monitors" : "the reported figure"}.`}
      </span>
    </>
  );
}

interface Props {
  finding: Finding;
  observed: Observed;
  evidence: Evidence;
  profile: PlumeProfileData;
  days: DayRow[];
}

/** One diagram for each step of METHOD_STEPS, in the same order. */
export function methodDiagrams({ finding, observed, evidence, profile, days }: Props): ReactNode[] {
  return [
    <Days evidence={evidence} days={days} />,
    <Turning days={days} />,
    <Average evidence={evidence} year={finding.period.label} />,
    <Curve profile={profile} />,
    <Uncertainty finding={finding} observed={observed} />,
  ];
}
