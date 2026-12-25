import { useMemo, useState } from "react";

import { GapBar } from "../charts/GapBar";
import {
  MarkKey,
  plotted,
  REFERENCE_TEXT,
  ValidationScatter,
  type PlottedEstimate,
} from "../charts/ValidationScatter";
import { useManifest, useValidation } from "../data/findings";
import { formatDay, formatRatio, formatTonnes } from "../data/format";
import type { ValidationPayload, ValidationReference, ValidationStatistic } from "../data/types";
import { GATE_LABEL } from "../panels/ValidationCheck";
import "../design/validation.css";
import { Link } from "./Link";

// The /validation page (PLAN.md M4.6): the method set against US stack monitors. Every number on
// it comes from validation.json, which the pipeline writes from docs/validation.

// The pass marks of PLAN.md 4.9, V1, set before any estimate existed.
const MAX_BIAS_PCT = 20;
const MIN_CORRELATION = 0.7;

const REFERENCES: ValidationReference[] = ["monitors", "all_sources"];
const TABLE_URL = "https://github.com/BadrWaqas/orbyt/blob/main/docs/validation/validation_table.csv";

const twoDecimals = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0, signDisplay: "exceptZero" });

const meetsMarks = (s: ValidationStatistic) =>
  Math.abs(s.bias_pct) <= MAX_BIAS_PCT && s.correlation !== null && s.correlation > MIN_CORRELATION;

function find(
  data: ValidationPayload,
  reference: ValidationReference,
  group: ValidationStatistic["group"],
  passedOnly: boolean,
): ValidationStatistic | undefined {
  return data.statistics.find(
    (s) => s.reference === reference && s.group === group && s.passed_only === passedOnly,
  );
}

/** The one paragraph: what was tested, what came out, and what it cannot show. */
function Summary({ data, points }: { data: ValidationPayload; points: PlottedEstimate[] }) {
  const isolated = find(data, "monitors", "isolated", true);
  const sites = new Set(points.map((p) => p.row.subject_id)).size;
  const bias = isolated ? Math.round(isolated.bias_pct) : 0;
  return (
    <>
    <p>
      US power plants measure the NO<sub>x</sub> in their stacks every hour, so they are a test with a
      known answer. The result supports the method for large, isolated sources. It says little about small
      or crowded ones.
    </p>
    <p>
      We ran the method at {data.n_sites} such sites for {data.years.join(" and ")}.
      That makes {data.estimates.length} satellite-based estimates, and {points.length} passed every
      quality check.{" "}
      {isolated && (
        <>
          The {isolated.n} at isolated plants add up to {Math.abs(bias)}% {bias < 0 ? "less" : "more"} than
          the monitors recorded in the {data.hours_before_pass} hours before the same satellite passes
          {isolated.correlation !== null && <>, with a correlation of {twoDecimals.format(isolated.correlation)}</>}
          . Single estimates run from {formatRatio(isolated.ratio_min)} to {formatRatio(isolated.ratio_max)}{" "}
          the monitors.{" "}
        </>
      )}
      It is a small sample: the {points.length} come from {sites} plants.
    </p>
    </>
  );
}

/** Why a plant with other industry around it reads far above its monitors. */
function OutlierNote({ point }: { point: PlottedEstimate }) {
  const { row, estimate, reference } = point;
  return (
    <p>
      {row.name} reads {formatRatio(estimate / reference.monitors)} its stack monitors. The US inventory
      lists about {formatTonnes(row.unmonitored_t ?? 0)} t a year from other sources within 20 km, which
      these monitors do not cover and the satellite cannot separate. With them counted, the ratio is{" "}
      {formatRatio(estimate / reference.all_sources)}.
    </p>
  );
}

function PassedTable({ points, reference }: { points: PlottedEstimate[]; reference: ValidationReference }) {
  return (
    <table className="val-table val-passed">
      <caption>
        The {points.length} estimates that passed, in tonnes a year
        {points.some((p) => p.hi / p.reference[reference] > 4) && (
          <span className="val-clipped">. The lines stop at 4×, so a larger ratio sits on the end.</span>
        )}
      </caption>
      <thead>
        <tr>
          <th scope="col">Plant</th>
          <th scope="col">Satellite estimate</th>
          <th scope="col">{REFERENCE_TEXT[reference]}</th>
          <th scope="col">
            Ratio
            <span className="val-axis" aria-hidden="true">
              <span>0.5×</span>
              <span>1×</span>
              <span>2×</span>
            </span>
          </th>
        </tr>
      </thead>
      <tbody>
        {points.map((p) => (
          <tr key={p.key}>
            <th scope="row">
              {p.row.name}, {p.row.year}
              <span>
                {p.row.place}
                {p.row.isolated ? "" : ", not isolated"}
              </span>
            </th>
            <td>
              {formatTonnes(p.estimate)}
              <span>
                {formatTonnes(p.lo)} to {formatTonnes(p.hi)}
              </span>
            </td>
            <td className="val-record">{formatTonnes(p.reference[reference])}</td>
            <td className="val-ratio">
              <GapBar
                mini
                neutral
                ratio={{
                  value: p.estimate / p.reference[reference],
                  lo: p.lo / p.reference[reference],
                  hi: p.hi / p.reference[reference],
                }}
              />
              {formatRatio(p.estimate / p.reference[reference])}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StatisticsTable({ data, reference }: { data: ValidationPayload; reference: ValidationReference }) {
  const rows: [string, ValidationStatistic | undefined][] = [
    ["Passed, isolated plants", find(data, reference, "isolated", true)],
    ["Passed, all plants", find(data, reference, "all", true)],
    ["Every estimate, before the checks", find(data, reference, "all", false)],
  ];
  return (
    <table className="val-table">
      <caption>Against {REFERENCE_TEXT[reference].toLowerCase()}</caption>
      <thead>
        <tr>
          <th scope="col">Set</th>
          <th scope="col">Bias</th>
          <th scope="col">Correlation</th>
          <th scope="col">Both marks met</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(
          ([label, s]) =>
            s && (
              <tr key={label}>
                <th scope="row">
                  {label}
                  <span>{s.n} estimates</span>
                </th>
                <td>{signed.format(s.bias_pct)}%</td>
                <td>{s.correlation === null ? "" : twoDecimals.format(s.correlation)}</td>
                <td>{meetsMarks(s) ? "Yes" : "No"}</td>
              </tr>
            ),
        )}
      </tbody>
    </table>
  );
}

function FailedTable({ data }: { data: ValidationPayload }) {
  const failed = data.estimates.filter((e) => !e.passed);
  return (
    <details className="val-failed">
      <summary>The {failed.length} estimates that failed a check</summary>
      <p>
        They are inconclusive, so no number is shown for them here. The numbers are in the{" "}
        <a className="page-link" href={TABLE_URL} target="_blank" rel="noopener noreferrer">
          full table in the repository
        </a>
        , because a test should show its misses too.
      </p>
      <table className="val-table">
        <caption className="sr-only">Estimates that failed at least one quality check</caption>
        <thead>
          <tr>
            <th scope="col">Plant</th>
            <th scope="col">Stack monitors, t</th>
            <th scope="col" className="val-reason">Why there is no number</th>
          </tr>
        </thead>
        <tbody>
          {failed.map((e) => (
            <tr key={`${e.subject_id}-${e.year}`}>
              <th scope="row">
                {e.name}, {e.year}
              </th>
              <td className="val-record">{e.monitors_t === null ? "" : formatTonnes(e.monitors_t)}</td>
              <td className="val-reason">
                {e.gates_failed.map((g) => GATE_LABEL[g] ?? g).join(", ") || "no plume was found"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function ValidationBody() {
  const validation = useValidation();
  const manifest = useManifest();
  const [reference, setReference] = useState<ValidationReference>("monitors");
  const data = validation.status === "ready" ? validation.data : null;
  const points = useMemo(() => (data ? plotted(data.estimates) : []), [data]);

  if (validation.status === "loading") {
    return (
      <div className="val-loading" role="status" aria-label="Loading the validation">
        <div className="skeleton-line w-full" />
        <div className="skeleton-line w-full" />
        <div className="skeleton-line w-3/5" />
        <div className="skeleton-block" />
      </div>
    );
  }
  if (!data) {
    return (
      <p role="alert">
        Could not load the validation.{" "}
        <button type="button" className="text-button underline underline-offset-4" onClick={validation.retry}>
          Try again
        </button>
      </p>
    );
  }

  const outlier = points.find((p) => p.row.unmonitored_flag);
  return (
    <>
      <Summary data={data} points={points} />

      <figure className="val-figure">
        <div className="val-controls" role="group" aria-label="Compare the estimates with">
          <span className="label">Compare with</span>
          {REFERENCES.map((r) => (
            <button
              key={r}
              type="button"
              className="text-button"
              aria-pressed={reference === r}
              onClick={() => setReference(r)}
            >
              {REFERENCE_TEXT[r]}
            </button>
          ))}
        </div>
        <ValidationScatter points={points} reference={reference} />
        <ul className="val-legend">
          <li>
            <MarkKey isolated /> Isolated plant
          </li>
          <li>
            <MarkKey isolated={false} />
            <span>
              Near a big city or an NO<sub>2</sub> hotspot
            </span>
          </li>
          <li>
            <span className="val-key-line" /> Estimate equals the reference
          </li>
          <li>
            <span className="val-key-band" /> Within a factor of two
          </li>
        </ul>
        <figcaption>
          Both axes are logarithmic. The upright lines are 95% intervals for sampling noise only. Before
          any verdict on this site, a systematic {Math.round(data.u_sys * 100)}% is added to them.
          &quot;All known sources&quot; adds what the US inventory lists within 20 km to the monitors.
        </figcaption>
      </figure>
      {outlier && <OutlierNote point={outlier} />}

      <PassedTable points={points} reference={reference} />

      <h2>How close they are</h2>
      <p>
        Bias is the total of the estimates against the total of the reference. Before we ran anything we
        set two marks: a bias within {MAX_BIAS_PCT}% and a correlation above{" "}
        {twoDecimals.format(MIN_CORRELATION)}. The last row is why the quality checks exist. With this few
        estimates a correlation is mostly luck, so read it loosely.
      </p>
      <StatisticsTable data={data} reference={reference} />

      <FailedTable data={data} />

      <p className="text-[14px] leading-5 text-text-3">
        Method {data.method_version}, wind about {data.wind_level.replace("m", " m")} above ground.
        {manifest.status === "ready" && (
          <>
            {" "}
            Data version {manifest.data.data_version}, built {formatDay(manifest.data.built_at.slice(0, 10))}.
          </>
        )}{" "}
        Sources: {data.sources.join("; ")}.
      </p>
      <p>
        How an estimate is made is on the{" "}
        <Link to="method" className="page-link">
          method page
        </Link>
        . The numbers behind this page are in{" "}
        <a className="page-link" href="/data/v1/pollution-hunter/validation.json" download>
          validation.json
        </a>
        .
      </p>
    </>
  );
}
