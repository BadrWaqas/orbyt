import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Link } from "../app/Link";
import { selectFacility } from "../app/route";
import { SiteFooter } from "../app/SiteFooter";
import { useFindingDetail, useFindings } from "../data/findings";
import { formatTonnes, ratioText } from "../data/format";
import type { Finding, FindingDetail } from "../data/types";
import { plumeFrames } from "../modules/pollution-hunter/plumeClock";
import { FigureVersion, GapCaveat } from "../panels/FindingNotes";
import { CreteMap, type MapView } from "./CreteMap";
import { creteFacts, OTHER_FINDING, PLANT_FINDING, type CreteFacts, type Estimate } from "./facts";
import { DayLabel, OPENING_DAY, PlumeDay, useDays } from "./PlumeDays";
import { SOURCES } from "./sources";
import { monthName, WindowChart } from "./WindowChart";
import "./crete.css";

// "The plume that disappeared": one site's falling estimates, told in a scroll of about 90
// seconds. A picture stays put while the words pass it, beside it on a wide window and under it
// on a phone. Nothing here needs WebGL. With less motion asked for, the pictures change by cuts.
//
// Every figure comes from the published data (facts.ts). The words must never say that the cable
// caused the fall: see docs/atherinolakkos-trend.md for what is and is not known.

const CABLE_LINK = SOURCES[0].href;
const LAST_UNIT_LINK = SOURCES[5].href;
const REGISTER_URL =
  "https://www.eea.europa.eu/en/datahub/datahubitem-view/9405f714-8015-4b5b-a63c-280b82861b3d";

/** The two ends of the cable, near enough for a map of the Aegean. The line between is a sketch. */
const PACHI: [number, number] = [23.37, 37.96];
const KORAKIA: [number, number] = [24.93, 35.41];
const CABLE_VIEW: MapView = { center: [24.75, 36.45], spanKm: 430 };

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Scene = "stack" | "map" | "chart" | "cable" | "compare";
const STEPS = ["title", "reported", "days", "year", "steady", "falls", "none", "cable", "doubt", "unknown"] as const;
type StepId = (typeof STEPS)[number];
const SCENE: Record<StepId, Scene> = {
  title: "stack",
  reported: "map",
  days: "map",
  year: "chart",
  steady: "chart",
  falls: "chart",
  none: "chart",
  cable: "cable",
  doubt: "compare",
  unknown: "chart",
};

/** An estimate as the site always gives it: with its interval. */
function Tonnes({ e }: { e: Estimate }) {
  return (
    <>
      <strong className="crete-measured">{formatTonnes(e.value)} t</strong> (interval {formatTonnes(e.lo)} to{" "}
      {formatTonnes(e.hi)})
    </>
  );
}

const Nox = () => (
  <>
    NO<sub>x</sub>
  </>
);
const No2 = () => (
  <>
    NO<sub>2</sub>
  </>
);

export default function CretePage() {
  const plant = useFindingDetail(PLANT_FINDING);
  const other = useFindingDetail(OTHER_FINDING);
  const findings = useFindings();
  const finding = findings.status === "ready" ? (findings.data.findings.find((f) => f.id === PLANT_FINDING) ?? null) : null;

  if (plant.status === "ready" && other.status === "ready" && findings.status === "ready") {
    const facts = creteFacts(plant.data, other.data);
    if (facts && finding) return <CreteStory facts={facts} plant={plant.data} other={other.data} finding={finding} />;
    return (
      <Notice title="This story is out of date">
        The data has changed since it was written, so it is not shown.{" "}
        <button type="button" className="page-link" onClick={() => selectFacility("ph-eu-12a5336d")}>
          Open Atherinolakkos
        </button>{" "}
        for the current figures.
      </Notice>
    );
  }
  if (plant.status === "error" || other.status === "error" || findings.status === "error") {
    return (
      <Notice title="The figures did not load">
        Check your connection, then{" "}
        <button
          type="button"
          className="page-link"
          onClick={() => {
            for (const file of [plant, other, findings]) if (file.status === "error") file.retry();
          }}
        >
          try again
        </button>
        .
      </Notice>
    );
  }
  return <article className="page crete" role="status" aria-label="Loading the story" />;
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="page">
      <div className="page-column">
        <h1 className="page-title">{title}</h1>
        <div className="page-body">
          <p>{children}</p>
        </div>
      </div>
    </article>
  );
}

interface StoryProps {
  facts: CreteFacts;
  plant: FindingDetail;
  other: FindingDetail;
  finding: Finding;
}

/** The step whose words have come up into the reading part of the window. */
function useActiveStep() {
  const scroller = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    root.focus({ preventScroll: true }); // the page itself does not scroll, this does
    const words = Array.from(root.querySelectorAll<HTMLElement>("section[data-step] > div"));
    let frame = 0;
    const measure = () => {
      frame = 0;
      const line = root.clientHeight * (root.clientWidth < 900 ? 0.82 : 0.68);
      let index = 0;
      words.forEach((el, i) => {
        if (el.getBoundingClientRect().top < line) index = i;
      });
      setActive(index);
    };
    const queue = () => {
      frame ||= requestAnimationFrame(measure);
    };
    measure();
    root.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, []);
  return [scroller, active] as const;
}

function CreteStory({ facts, plant, other, finding }: StoryProps) {
  const [scroller, active] = useActiveStep();
  const step = STEPS[active];
  const scene = SCENE[step];
  const { subject, ratio } = finding;

  const frames = useMemo(() => plumeFrames(plant.days ?? []), [plant.days]);
  const [playing, setPlaying] = useState(() => !reducedMotion());
  const opening = Math.max(0, frames.findIndex((d) => d.date === OPENING_DAY));
  const index = useDays(frames.length, opening, playing && step === "days");
  const day = frames[index];
  const sheet = plant.evidence?.flipbook_sheet;

  const chartStep = scene === "chart" ? step : active < 3 ? "year" : "none";
  const labels: (Estimate & { side: "right" | "above" })[] =
    chartStep === "year"
      ? [{ ...facts.annual, side: "right" }]
      : chartStep === "falls"
        ? [
            { ...facts.before, side: "above" },
            { ...facts.last, side: "right" },
          ]
        : chartStep === "steady"
          ? [{ ...facts.before, side: "above" }]
          : chartStep === "none"
            ? [{ ...facts.last, side: "right" }]
            : [];

  return (
    <article ref={scroller} className="page crete" tabIndex={0} aria-label="Story: the plume that disappeared" data-step={step}>
      <div className="crete-body">
        {/* The pictures. Everything they say is in the words beside them and in the table below. */}
        <div className="crete-stage" aria-hidden="true">
          <div className="crete-scene crete-stack" data-shown={scene === "stack"}>
            {plant.evidence && <img src={plant.evidence.stack_image} alt="" />}
          </div>

          <div className="crete-scene" data-shown={scene === "map"}>
            <CreteMap
              view={{ center: [subject.lon, subject.lat], spanKm: 170 }}
              under={(place) =>
                sheet &&
                day && (
                  <div className="crete-days-fade" data-shown={step === "days"}>
                    <PlumeDay
                      src={plant.evidence!.flipbook}
                      sheet={sheet}
                      day={day}
                      index={index}
                      lon={subject.lon}
                      lat={subject.lat}
                      place={place}
                    />
                  </div>
                )
              }
            >
              {({ at, pxPerKm, narrow }) => {
                const [x, y] = at(subject.lon, subject.lat);
                const [cx, cy] = narrow ? at(25.62, 35.09) : at(25.38, 35.13);
                return (
                  <>
                    <circle cx={x} cy={y} r={step === "days" ? 16 : 9} className="crete-site" />
                    <text x={x - 16} y={y + 30} textAnchor="end" className="crete-place">
                      Atherinolakkos
                    </text>
                    <text x={cx} y={cy} textAnchor="middle" className="crete-island">
                      Crete
                    </text>
                    <g transform={`translate(${x - 80 * pxPerKm + 4} ${y + 80 * pxPerKm - 26})`} className="crete-scale">
                      <path d={`M0 -5V0H${50 * pxPerKm}V-5`} />
                      <text y={16}>50 km</text>
                    </g>
                  </>
                );
              }}
            </CreteMap>
            {day && (
              <div className="crete-days-fade" data-shown={step === "days"}>
                <DayLabel day={day} fullScale={sheet?.full_scale_umol_m2 ?? 0} />
              </div>
            )}
          </div>

          <div className="crete-scene crete-plot" data-shown={scene === "chart"}>
            <Key failures={step === "none" || step === "unknown"} />
            <WindowChart
              rolling={plant.rolling ?? []}
              reported={plant.reported_series.filter((p) => chartStep !== "year" || p.year === facts.reported.year)}
              upTo={
                chartStep === "year" ? "2024 only" : chartStep === "steady" ? facts.before.upTo : chartStep === "falls" ? facts.last.upTo : "9999"
              }
              failures={chartStep !== "year"}
              labels={labels}
              events={step === "unknown" ? ["cable", "off"] : []}
              emptyNote={chartStep === "none" ? `${facts.after.count} windows, no estimate` : undefined}
              years
            />
          </div>

          <div className="crete-scene" data-shown={scene === "cable"}>
            <CreteMap view={CABLE_VIEW}>
              {({ at }) => {
                const a = at(...PACHI);
                const b = at(...KORAKIA);
                const site = at(subject.lon, subject.lat);
                const bend = at(24.35, 36.9);
                const beside = [a, bend, bend, b].reduce((sum, p) => sum + p[0] / 4, 0) + 16;
                return (
                  <>
                    <path d={`M${a}Q${bend} ${b}`} className="crete-cable-halo" pathLength={1} />
                    <path d={`M${a}Q${bend} ${b}`} className="crete-cable" pathLength={1} />
                    {[a, b].map(([x, y]) => (
                      <circle key={x} cx={x} cy={y} r={4} className="crete-cable-end" />
                    ))}
                    <text x={a[0] + 12} y={a[1] - 10} className="crete-place">
                      Attica
                    </text>
                    <text x={b[0] - 10} y={b[1] + 34} textAnchor="end" className="crete-place">
                      Crete
                    </text>
                    <circle cx={site[0]} cy={site[1]} r={5} className="crete-site" />
                    <text x={site[0]} y={site[1] + 24} textAnchor="middle" className="crete-place">
                      Atherinolakkos
                    </text>
                    <text x={beside} y={bend[1] + 6} className="crete-cable-word">
                      1,000 MW cable
                    </text>
                    <text x={beside} y={bend[1] + 23} className="crete-place crete-minor">
                      Line drawn as a sketch
                    </text>
                  </>
                );
              }}
            </CreteMap>
          </div>

          <div className="crete-scene crete-plot" data-shown={scene === "compare"}>
            <Key failures />
            <div className="crete-two">
              <WindowChart
                name="Atherinolakkos, Crete"
                rolling={plant.rolling ?? []}
                reported={plant.reported_series}
                upTo="9999"
                failures
                labels={[]}
                events={["cable"]}
                years={false}
              />
              <WindowChart
                name="Los Guinchos, La Palma"
                rolling={other.rolling ?? []}
                reported={other.reported_series}
                upTo="9999"
                failures
                labels={[]}
                events={["cable"]}
                years
              />
            </div>
          </div>
        </div>

        <div className="crete-steps">
          <Step id="title" active={step}>
            <h1>The plume that disappeared</h1>
            <p>
              A power station on Crete left a streak of nitrogen dioxide that a satellite could see. During 2025 it faded
              out of our estimates.
            </p>
            <p className="crete-small">
              Average of {facts.annual.days} clear days in 2024, each turned so the wind blows to the right. Scroll to
              read, about 90 seconds.
            </p>
          </Step>

          <Step id="reported" active={step}>
            <h2 className="crete-record">
              {formatTonnes(facts.reported.value)} tonnes, reported for {facts.reported.year}
            </h2>
            <p>
              Atherinolakkos burns oil to make electricity. That is the <Nox /> it put in the{" "}
              <a href={REGISTER_URL} target="_blank" rel="noreferrer">
                EU register
              </a>
              , for the latest year published.
            </p>
          </Step>

          <Step id="days" active={step}>
            <h2>One pass a day</h2>
            <p>
              On clear days in 2024 the satellite caught <No2 /> trailing downwind of the plant. On other days little
              shows. Grey is where it had no clear view.
            </p>
            <p>
              <button type="button" className="button-secondary crete-play" onClick={() => setPlaying((p) => !p)}>
                {playing ? "Pause the days" : "Play the days"}
              </button>
            </p>
            <p className="crete-small">
              {frames.length} daily pictures, all from 2024. We have published none from 2025.
            </p>
          </Step>

          <Step id="year" active={step}>
            <h2>A year of days makes one number</h2>
            <p>
              Our satellite-based estimate for 2024 is <Tonnes e={facts.annual} />.
            </p>
            {ratio && (
              <p>
                With the method&apos;s own error counted, that is {ratioText(ratio)}. Verdict: Consistent with reported.
              </p>
            )}
          </Step>

          <Step id="steady" active={step}>
            <h2>Then slide the year along</h2>
            <p>
              Each bar moves the twelve months on by one. The first are higher, and {facts.earlierGap} give no estimate.
              From there to {monthName(facts.before.upTo)} the estimates hold between {formatTonnes(facts.steady.min)} and{" "}
              {formatTonnes(facts.steady.max)} t. The tall bars are their intervals.
            </p>
          </Step>

          <Step id="falls" active={step}>
            <h2>Then it falls</h2>
            <p>
              Twelve months to {monthName(facts.before.upTo)}: <Tonnes e={facts.before} />.
            </p>
            <p>
              Twelve months to {monthName(facts.last.upTo)}: <Tonnes e={facts.last} />.
            </p>
          </Step>

          <Step id="none" active={step}>
            <h2>Then no clear plume</h2>
            <p>
              All {facts.after.count} windows since then fail our checks. Each still has {facts.after.daysMin} to{" "}
              {facts.after.daysMax} clear days, so missing days do not explain it.
            </p>
            <p>We call that inconclusive. It does not mean zero.</p>
          </Step>

          <Step id="cable" active={step}>
            <h2>A cable from the mainland</h2>
            <p>
              On{" "}
              <a href={CABLE_LINK} target="_blank" rel="noreferrer">
                24 May 2025
              </a>{" "}
              a new power cable from Attica began its trial run. Crete could then lean less on its own oil-fired plants.
            </p>
            <p>That is one possible explanation. The timing fits, and timing is not proof.</p>
          </Step>

          <Step id="doubt" active={step}>
            <h2>Another island dipped too</h2>
            <p>
              Los Guinchos, a plant in the Canary Islands, fell over the same months, from{" "}
              <Tonnes e={facts.other.annual} /> for 2024 to <Tonnes e={facts.other.low} />, though those intervals
              overlap. It recovered to <Tonnes e={facts.other.latest} />.
            </p>
            <p>The cable does not reach it. Something in the data or our method may explain part of both dips.</p>
          </Step>

          <Step id="unknown" active={step}>
            <h2>What we cannot tell you</h2>
            <p>
              We found no confirmed figure for how much the plant ran after May 2025.{" "}
              <a href={LAST_UNIT_LINK} target="_blank" rel="noreferrer">
                Local press
              </a>{" "}
              says its last unit went off on 17 December 2025, months after the estimates fell.
            </p>
            <p>
              The last estimate still holds {facts.monthsBefore} full months from before the cable, so the cable alone
              should not pull it this low.
            </p>
            <p>The figure the plant reports for 2025 will be the real test.</p>
          </Step>
        </div>
      </div>

      <div className="crete-end">
        <div className="page-column page-column-wide page-body">
          <h2>Check it yourself</h2>
          <p className="crete-actions">
            <a
              className="button-primary"
              href={`/explore?m=pollution-hunter&f=${subject.id}`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                selectFacility(subject.id);
              }}
            >
              Open the plant on the globe
            </a>
            <Link to="method" className="button-secondary">
              How the estimate works
            </Link>
          </p>
          <EveryWindow plant={plant} other={other} />
          <h2>Where the ground facts come from</h2>
          <ul className="crete-sources">
            {SOURCES.map((s) => (
              <li key={s.href}>
                {s.fact}{" "}
                <a className="page-link" href={s.href} target="_blank" rel="noopener noreferrer">
                  {s.name}
                </a>
                {s.note && ` (${s.note})`}
              </li>
            ))}
          </ul>
          <GapCaveat finding={finding} detail={plant} />
          <FigureVersion finding={finding} />
          <SiteFooter />
        </div>
      </div>
    </article>
  );
}

function Step({ id, active, children }: { id: StepId; active: StepId; children: ReactNode }) {
  return (
    <section data-step={id} data-active={id === active}>
      <div>{children}</div>
    </section>
  );
}

/** What the marks of the chart mean. */
function Key({ failures }: { failures: boolean }) {
  return (
    <div className="crete-key">
      <p>
        <Nox />, tonnes a year. Each bar is the 12 months up to that month.
      </p>
      <ul className="chart-legend">
        <li>
          <svg width="8" height="18" viewBox="0 0 8 18">
            <rect x="1" width="6" height="18" rx="3" className="fill-no2" opacity="0.4" />
            <circle cx="4" cy="9" r="3.5" className="fill-no2" />
          </svg>
          Satellite estimate, 95% sampling interval
        </li>
        <li>
          <svg width="18" height="10" viewBox="0 0 18 10">
            <path d="M0 5h18" className="stroke-ledger" strokeWidth="2.5" />
          </svg>
          Reported for the year
        </li>
        <li className="crete-key-failed" data-shown={failures}>
          <svg width="10" height="10" viewBox="0 0 10 10">
            <circle cx="5" cy="5" r="3.5" className="crete-failed" />
          </svg>
          Inconclusive
        </li>
      </ul>
    </div>
  );
}

function EveryWindow({ plant, other }: { plant: FindingDetail; other: FindingDetail }) {
  const cell = (w: NonNullable<FindingDetail["rolling"]>[number] | undefined) =>
    w?.passed && w.value !== null && w.lo !== null && w.hi !== null ? (
      <>
        {formatTonnes(w.value)}{" "}
        <span className="axis-text">
          {formatTonnes(w.lo)} to {formatTonnes(w.hi)}
        </span>
      </>
    ) : (
      <span className="axis-text">Inconclusive</span>
    );
  return (
    <details className="crete-table">
      <summary>Every 12-month estimate, in tonnes</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">12 months</th>
            <th scope="col">Atherinolakkos</th>
            <th scope="col">Los Guinchos</th>
          </tr>
        </thead>
        <tbody>
          {[...(plant.rolling ?? [])].reverse().map((w) => (
            <tr key={w.start}>
              <th scope="row">{w.label}</th>
              <td>{cell(w)}</td>
              <td>{cell(other.rolling?.find((o) => o.start === w.start))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="crete-small">
        The intervals are 95% and cover sampling noise only. Los Guinchos is below the size where the method is reliable.
      </p>
    </details>
  );
}
