import { useMemo, useState } from "react";

import { GapBar } from "../charts/GapBar";
import { Link } from "../app/Link";
import { hrefFor, selectFacility } from "../app/route";
import type { FindingsState } from "../data/findings";
import { cityName, countryName, formatRatio, formatTonnes } from "../data/format";
import { leaderboardRows, type Row } from "../data/leaderboard";
import { VERDICT_LABEL, VerdictIcon, verdictColour } from "./VerdictBlock";

type VerdictFilter = "all" | "higher" | "consistent" | "lower" | "inconclusive" | "test";

const VERDICT_FILTERS: [VerdictFilter, string][] = [
  ["all", "All"],
  ["higher", VERDICT_LABEL.higher],
  ["consistent", VERDICT_LABEL.consistent],
  ["lower", VERDICT_LABEL.lower],
  ["inconclusive", VERDICT_LABEL.inconclusive],
  ["test", "US test sites"],
];

const rowVerdict = (r: Row): VerdictFilter => (r.kind === "test" ? "test" : (r.finding.verdict as VerdictFilter));

function Cells({ row, rank }: { row: Row; rank: number | null }) {
  const { finding: f, ratio, kind } = row;
  const title = f.subject.display_name ?? f.subject.name;
  const open = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    selectFacility(f.subject.id);
  };
  return (
    <tr role="row">
      <td role="cell" className="rank">{rank ?? ""}</td>
      <th role="rowheader" scope="row">
        <a href={hrefFor("module", f.subject.id)} onClick={open} className="nav-link">
          {title}
        </a>
        {f.subject.kind === "cluster" && <span className="row-tag">cluster</span>}
        <span className="row-sub">
          {[cityName(f.subject.city), countryName(f.subject.country)].filter(Boolean).join(", ")}
        </span>
      </th>
      <td role="cell" className="num cell-reported" data-label={kind === "test" ? "Stack monitors" : "Reported"}>
        {f.claimed ? `${formatTonnes(f.claimed.value)} t` : <span className="none">None</span>}
        {kind !== "test" && (f.claimed?.n_facilities ?? 1) > 1 && (
          <span className="row-sub">{f.claimed?.n_facilities} sites within 20 km</span>
        )}
      </td>
      <td role="cell" className="num cell-measured" data-label="Satellite estimate">
        {f.observed ? (
          <>
            {formatTonnes(f.observed.value)} t
            <span className="row-sub">
              {formatTonnes(f.observed.lo)} to {formatTonnes(f.observed.hi)}
            </span>
          </>
        ) : (
          <span className="none">No estimate</span>
        )}
      </td>
      <td role="cell" className="gap-cell" data-empty={!ratio}>
        {ratio ? (
          <>
            <GapBar ratio={ratio} mini neutral={kind === "test"} />
            <span className="gap-cell-text">
              {formatRatio(ratio.value)}{" "}
              {kind === "test" && "the monitors "}
              <span className="text-text-3">
                ({formatRatio(ratio.lo)} to {formatRatio(ratio.hi)})
              </span>
            </span>
          </>
        ) : (
          <span className="none">Not compared</span>
        )}
      </td>
      <td role="cell" className="cell-verdict">
        {f.verdict ? (
          <span className="verdict-inline" style={{ color: verdictColour(f.verdict) }}>
            <VerdictIcon verdict={f.verdict} />
            {VERDICT_LABEL[f.verdict]}
          </span>
        ) : (
          <span className="text-text-2">Test site</span>
        )}
      </td>
      <td role="cell" className="cell-grade">{f.grade ? <span className="row-tag">Grade {f.grade}</span> : ""}</td>
    </tr>
  );
}

export function Leaderboard({ findings }: { findings: FindingsState }) {
  const rows = useMemo(
    () => (findings.status === "ready" ? leaderboardRows(findings.data.findings) : []),
    [findings],
  );
  const [country, setCountry] = useState("all");
  const [sector, setSector] = useState("all");
  const [verdict, setVerdict] = useState<VerdictFilter>("all");

  if (findings.status === "loading") {
    return (
      <div role="status" aria-label="Loading the checked sources" className="space-y-3">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="skeleton-block h-14" />
        ))}
      </div>
    );
  }
  if (findings.status === "error") {
    return (
      <div className="notice" role="alert">
        <p className="notice-title">The checked sources did not load</p>
        <p>Check your connection, then try again.</p>
        <button type="button" className="button-secondary" onClick={findings.retry}>
          Try again
        </button>
      </div>
    );
  }

  const countries = [...new Set(rows.map((r) => r.finding.subject.country))].sort();
  const sectors = [...new Set(rows.map((r) => r.finding.subject.sector))].sort();
  const shown = rows.filter(
    (r) =>
      (country === "all" || r.finding.subject.country === country) &&
      (sector === "all" || r.finding.subject.sector === sector) &&
      (verdict === "all" || rowVerdict(r) === verdict),
  );
  // Rank counts only rows that have a ratio, in the order of the full list.
  const rank = new Map<Row, number>();
  rows.filter((r) => r.ratio).forEach((r, i) => rank.set(r, i + 1));

  return (
    <>
      <p>
        Every source with a satellite verdict, plus the US power plants we use to test the method.
        Sorted by the lower end of the gap&apos;s interval, the most cautious reading. A source whose
        quality checks failed is listed as inconclusive, at the bottom, with no gap claimed. For a US plant the reported column holds what its stack monitors measured.
      </p>
      <div className="filters">
        <label>
          Country
          <select value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="all">All</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {countryName(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sector
          <select value={sector} onChange={(e) => setSector(e.target.value)}>
            <option value="all">All</option>
            {sectors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Verdict
          <select value={verdict} onChange={(e) => setVerdict(e.target.value as VerdictFilter)}>
            {VERDICT_FILTERS.map(([v, text]) => (
              <option key={v} value={v}>
                {text}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="table-wrap">
        <table role="table" className="leaderboard">
          <caption className="sr-only">Checked sources, most cautious gap first</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col">#</th>
              <th scope="col">Source</th>
              <th scope="col">Reported</th>
              <th scope="col">Satellite estimate</th>
              <th scope="col" className="gap-head">
                Satellite against reported, 95% interval
                <span className="gap-axis" aria-hidden="true">
                  {["0.5×", "1×", "2×"].map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </span>
              </th>
              <th scope="col">Verdict</th>
              <th scope="col">Grade</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {shown.map((r) => (
              <Cells key={r.finding.id} row={r} rank={rank.get(r) ?? null} />
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && (
        <div className="notice">
          <p className="notice-title">No checked source matches these filters</p>
          <p>Only {rows.length} sources have been checked so far, so some combinations are empty.</p>
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              setCountry("all");
              setSector("all");
              setVerdict("all");
            }}
          >
            Clear the filters
          </button>
        </div>
      )}
      <p className="text-[12px] leading-4 text-text-3">
        The interval under each estimate covers sampling noise only. The ratio&apos;s interval adds the 40%
        systematic uncertainty for European sites, but not for US test sites, which are compared with
        their stack monitors and have no verdict. The other {findings.data.count - rows.length} facilities are on the
        globe with their reported figures. <Link to="module" className="nav-link">Open the globe</Link>.
      </p>
    </>
  );
}
