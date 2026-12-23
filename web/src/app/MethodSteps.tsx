import type { ReactNode } from "react";

import { GapBar } from "../charts/GapBar";
import { PlumeImage } from "../charts/PlumeImage";
import { PlumeProfileChart } from "../charts/PlumeProfile";
import { useFindingDetail, useFindings } from "../data/findings";
import { formatDay, formatTonnes } from "../data/format";
import type { DayRow, FlipbookSheet } from "../data/types";
import { VERDICT_LABEL, VerdictIcon, verdictColour } from "../panels/VerdictBlock";
import { Chem } from "./Chem";
import { METHOD_STEPS } from "./methodText";

// The five steps of the method, each beside the real data of one power station: the site's first
// story facility. Nothing here is drawn for the page. Without the data the words stand alone.

// Days whose plume is easy to see. The caption says they were picked.
const PICKED_DAYS = ["2024-08-05", "2024-04-15", "2024-07-23", "2024-06-10", "2024-08-06"];
const DAYS_IN_GRID = 24;

interface FrameProps {
  src: string;
  sheet: FlipbookSheet;
  day: DayRow;
  /** Turn the picture so the wind blows to the right. */
  turned?: boolean;
}

/** One day around the source, north up, from the flipbook's sheet. */
function Frame({ src, sheet, day, turned = false }: FrameProps) {
  const at = day.frame as number;
  const share = (i: number, n: number) => (n > 1 ? (i / (n - 1)) * 100 : 0);
  // The wind blows toward the bearing opposite the one it comes from. East is 90.
  const turn = 90 - ((day.wind_dir_deg + 180) % 360);
  return (
    <span
      className="day-frame"
      style={{
        backgroundImage: `url(${src})`,
        backgroundSize: `${sheet.columns * 100}% ${sheet.rows * 100}%`,
        backgroundPosition: `${share(at % sheet.columns, sheet.columns)}% ${share(Math.floor(at / sheet.columns), sheet.rows)}%`,
        rotate: turned ? `${turn}deg` : undefined,
      }}
    />
  );
}

export function MethodSteps() {
  const findings = useFindings();
  const finding =
    findings.status === "ready"
      ? (findings.data.findings.find((f) => f.subject.id === findings.data.showcase) ?? null)
      : null;
  const detail = useFindingDetail(finding?.id ?? null);
  const data = detail.status === "ready" ? detail.data : null;
  const { evidence, profile, days } = data ?? {};
  const observed = finding?.observed;

  const figures: ReactNode[] = [];
  if (finding && observed && evidence && profile && days) {
    const withFrame = days.filter((d) => d.frame !== null && d.frame !== undefined);
    const every = withFrame.length / DAYS_IN_GRID;
    const grid = Array.from({ length: Math.min(DAYS_IN_GRID, withFrame.length) }, (_, i) => withFrame[Math.floor(i * every)]);
    const picked = PICKED_DAYS.map((date) => withFrame.find((d) => d.date === date)).filter((d): d is DayRow => !!d);
    const sheet = { src: evidence.flipbook, sheet: evidence.flipbook_sheet };
    const year = finding.period.label;
    figures[0] = (
      <figure>
        <div className="day-grid" role="img" aria-label={`${grid.length} daily satellite pictures of the area around the power station. A plume shows on some of them.`}>
          {grid.map((d) => (
            <Frame key={d.date} {...sheet} day={d} />
          ))}
        </div>
        <figcaption>
          {grid.length} of the {evidence.stack.n_days} days used in {year}, spread evenly over the year. The power
          station is at the centre of each, north is up.
        </figcaption>
      </figure>
    );
    if (picked.length > 0)
      figures[1] = (
        <figure>
          <div className="day-turns" role="img" aria-label="Five days as the satellite saw them, with plumes pointing different ways, and the same five turned so every plume points right.">
            <span className="axis-text">As seen</span>
            {picked.map((d) => (
              <Frame key={d.date} {...sheet} day={d} />
            ))}
            <span className="axis-text">Turned</span>
            {picked.map((d) => (
              <Frame key={d.date} {...sheet} day={d} turned />
            ))}
          </div>
          <figcaption>
            Five days with a clear plume, picked to show the turn: {picked.map((d) => formatDay(d.date).replace(` ${year}`, "")).join(", ")}.
          </figcaption>
        </figure>
      );
    figures[2] = <PlumeImage src={evidence.stack_image} stack={evidence.stack} times={profile.t_h} year={year} />;
    figures[3] = <PlumeProfileChart profile={profile} observed={observed} nDays={evidence.stack.n_days} />;
    if (finding.claimed && finding.ratio && finding.verdict)
      figures[4] = (
        <div>
          <div className="pair">
            <div>
              <p className="label">Reported</p>
              <p className="pair-record">
                {formatTonnes(finding.claimed.value)}
                <span className="unit">t</span>
              </p>
            </div>
            <div>
              <p className="label">Satellite estimate</p>
              <p className="pair-instrument">
                {formatTonnes(observed.value)}
                <span className="unit">t</span>
              </p>
            </div>
          </div>
          <GapBar ratio={finding.ratio} />
          <p className="verdict-line mt-3" style={{ color: verdictColour(finding.verdict) }}>
            <VerdictIcon verdict={finding.verdict} />
            {VERDICT_LABEL[finding.verdict]}
          </p>
        </div>
      );
  }

  return (
    <>
      {finding && (
        <p>
          The pictures follow one real check from start to end: {finding.subject.display_name ?? finding.subject.name},{" "}
          {finding.period.label}.
        </p>
      )}
      <ol className="method-steps">
        {METHOD_STEPS.map((s, i) => (
          <li key={s.title}>
            <div>
              <h3>{s.title}</h3>
              <p>
                <Chem text={s.text} />
              </p>
            </div>
            <div className="method-figure">{figures[i]}</div>
          </li>
        ))}
      </ol>
    </>
  );
}
