import type { CSSProperties, ReactNode } from "react";

import { formatTonnes, ratioText } from "../data/format";
import type { Finding } from "../data/types";
import { limb } from "../globe/limb";
import { modules, type HueName } from "../modules/registry";
import { VERDICT_LABEL, VerdictIcon, verdictColour } from "../panels/VerdictBlock";
import { tourSite } from "../tour/steps";
import { TourStart } from "../tour/Tour";
import { GlobeNotice, type GlobeFailure } from "./GlobeNotice";
import type { HomeLayout } from "./layout";
import { Link } from "./Link";

// The home screen: the night Earth turning with its plumes glowing, the two hero lines, one
// sentence on what the site does, and three buttons. Under them one real check, so the idea is
// clear before anything is pressed. The planned modules are one quiet line at the end.
//
// The pieces sit at different depths, so app/App.tsx places them: the light at the limb and the
// far half of the orbit behind the map, the near half and the words in front of it.
// Styles are in design/index.css under "The home screen".

// The orbit drawn around the Earth, as shares of the globe's diameter.
const ORBIT_RX = 0.575;
const ORBIT_RY = 0.19;

const css = (vars: Record<string, string>) => vars as CSSProperties;

/** The light at the edge of the Earth. globe/limb.ts keeps it on the globe once the map draws. */
export function EarthLimb() {
  return (
    <div
      ref={(el) => {
        limb.current = el;
      }}
      className="earth-limb"
      aria-hidden="true"
    />
  );
}

/** A dark sphere with the poster on it, in the Earth's place until the live map has drawn. */
export function EarthPoster() {
  return (
    <div className="earth-halo" aria-hidden="true">
      <div className="earth-poster" />
    </div>
  );
}

/**
 * One half of the orbit and of the satellite on it. The far half is drawn behind the globe and
 * the near half in front, so the satellite passes behind the Earth once each time round.
 */
export function OrbitRing({ half, diameter }: { half: "far" | "near"; diameter: number }) {
  const rx = Math.round(diameter * ORBIT_RX);
  const ry = Math.round(diameter * ORBIT_RY);
  // From the right-hand tip, round the near side first.
  const track = `path("M ${2 * rx} ${ry} A ${rx} ${ry} 0 1 1 0 ${ry} A ${rx} ${ry} 0 1 1 ${2 * rx} ${ry}")`;
  return (
    <div
      className="orbit-ring home-item"
      data-half={half}
      aria-hidden="true"
      style={{ width: 2 * rx, height: 2 * ry }}
    >
      <svg width={2 * rx} height={2 * ry} viewBox={`0 0 ${2 * rx} ${2 * ry}`}>
        <ellipse cx={rx} cy={ry} rx={rx - 0.5} ry={ry - 0.5} />
      </svg>
      <span className="orbit-satellite" style={{ offsetPath: track }} />
    </div>
  );
}

const ICONS: Record<HueName, ReactNode> = {
  // A stack and its plume.
  no2: (
    <>
      <path d="M3 21h18" />
      <path d="M6 21V9h3.5v12" />
      <path d="M9.5 15l4.5-3v3l4.5-3v9" />
      <path d="M7.5 6c.9-1.6 2.6-2 4-1.1 1.3.8 3 .6 4-.6" />
    </>
  ),
  // A building that is only an outline.
  ghost: (
    <>
      <path d="M3 21h18" />
      <path d="M5 21V5.5L13 3v18" strokeDasharray="2.2 2.2" />
      <path d="M13 9h6v12" />
      <path d="M8 8.5h2M8 12h2M8 15.5h2" />
    </>
  ),
  forest: (
    <>
      <path d="M12 3l5 7h-3l4 6H6l4-6H7z" />
      <path d="M12 16v5" />
      <path d="M8 21h8" />
    </>
  ),
  // One carbon, four hydrogens.
  methane: (
    <>
      <circle cx="12" cy="12" r="2.7" />
      <circle cx="5.2" cy="5.2" r="1.7" />
      <circle cx="18.8" cy="5.2" r="1.7" />
      <circle cx="5.2" cy="18.8" r="1.7" />
      <circle cx="18.8" cy="18.8" r="1.7" />
      <path d="M10 10L6.5 6.5M14 10l3.5-3.5M10 14l-3.5 3.5M14 14l3.5 3.5" />
    </>
  ),
  flaring: (
    <>
      <path d="M12 3c.5 3.2 4.5 5.2 4.5 9.8A4.6 4.6 0 0 1 12 17.5a4.6 4.6 0 0 1-4.5-4.7c0-1.8.9-3 1.9-4 .3 1.4 1 2.2 1.9 2.4C10.8 8.6 11 5.4 12 3z" />
      <path d="M12 17.5V21M8.5 21h7" />
    </>
  ),
  irrigation: (
    <>
      <path d="M12 3.5c3 3.6 5.5 6.6 5.5 9.9a5.5 5.5 0 0 1-11 0c0-3.3 2.5-6.3 5.5-9.9z" />
      <path d="M9.4 13.8a2.7 2.7 0 0 0 2.6 2.6" />
    </>
  ),
};

/**
 * One real check, in the two voices. The interval is the full one the verdict rests on, as a
 * ratio. The narrower sampling interval, in tonnes, is explained in the facility panel.
 */
function ExampleCheck({ finding, onOpen }: { finding: Finding | null; onOpen: (id: string) => void }) {
  const { claimed, observed, verdict, ratio } = finding ?? {};
  if (!finding || !claimed || !observed || !verdict || !ratio) return <div className="home-check" aria-hidden="true" />;
  const { subject, period } = finding;
  return (
    <button type="button" className="home-check" data-ready="true" onClick={() => onOpen(subject.id)}>
      <span className="text-[14px] leading-5 text-text-2">
        One real check: nitrogen oxides, tonnes a year
      </span>
      <span className="home-check-name">
        {subject.display_name ?? subject.name}, {period.label}
      </span>
      <span className="pair">
        <span>
          <span className="label">Reported</span>
          <span className="pair-record">
            {formatTonnes(claimed.value)}
            <span className="unit">t</span>
          </span>
          <span className="home-check-note record-source">
            {claimed.source.startsWith("EEA") ? "To the EU register" : claimed.source}
          </span>
        </span>
        <span>
          <span className="label">Satellite estimate</span>
          <span className="pair-instrument">
            {formatTonnes(observed.value)}
            <span className="unit">t</span>
          </span>
          <span className="home-check-note instrument-note">
            {ratioText(ratio)}
          </span>
        </span>
      </span>
      <span className="home-check-verdict" style={{ color: verdictColour(verdict) }}>
        <VerdictIcon verdict={verdict} />
        {VERDICT_LABEL[verdict]}
        <span className="home-check-open">See this check</span>
      </span>
      {verdict === "consistent" && (
        <span className="mt-1 text-[14px] leading-5 text-text-2">
          The gap is within the method&apos;s uncertainty.
        </span>
      )}
    </button>
  );
}

interface Props {
  /** False while another view is on screen. The pieces then fall away and cannot be reached. */
  shown: boolean;
  layout: HomeLayout;
  /** The first story facility, shown as the example. Null until the findings have loaded. */
  example: Finding | null;
  /** The visitor asked for the globe. */
  onEnter: () => void;
  /** The visitor opened the example. */
  onOpen: (subjectId: string) => void;
  /** The visitor asked for the guided tour. */
  onTour: () => void;
  /** Set when the live globe could not be shown and the poster stands in for it. */
  failure: GlobeFailure | null;
}

export function Home({ shown, layout, example, onEnter, onOpen, onTour, failure }: Props) {
  const item = (order: number) => css({ "--stagger": `${120 + order * 110}ms` });
  return (
    <section
      className="home"
      data-kind={layout.kind}
      aria-label="Home"
      tabIndex={-1}
      aria-hidden={!shown}
      inert={!shown}
      style={css({ "--home-title-top": `${Math.round(layout.titleTop)}px` })}
    >
      <div className="home-flow">
        <h1 className="hero-title home-item" style={item(0)}>
          <span className="voice-record block">Reported on paper.</span>
          <span className="voice-instrument hero-glow block">Measured from orbit.</span>
        </h1>
        <p className="home-lead home-item" style={item(1)}>
          Power stations and factories report how much they pollute. Orbyt compares that with
          estimates from satellite data.
        </p>
        <div className="home-actions home-item" style={item(2)}>
          <Link to="check" className="button-primary">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM12 12l4 4" />
            </svg>
            Check a company
          </Link>
          <Link to="near" className="button-secondary">
            What&apos;s near me
          </Link>
          <Link to="module" onNavigate={onEnter} className="button-secondary">
            Explore the globe
          </Link>
        </div>
        <div className="home-item" style={item(2)}>
          <TourStart ready={tourSite(example) !== null} onStart={onTour} />
        </div>
        {shown && failure && <GlobeNotice failure={failure} className="mt-4" />}
        <div className="home-item" style={item(3)}>
          <ExampleCheck finding={example} onOpen={onOpen} />
        </div>
        <div className="home-planned home-item" style={item(4)}>
          <p className="home-who">
            An independent student project by Badr Waqas. Estimates are uncertain and are not findings of
            non-compliance.{" "}
            <Link to="about" className="page-link">
              About the project
            </Link>
          </p>
          <div className="home-plans">
            <p>Pollution is the first record we check. Planned next:</p>
            <ul>
              {modules
                .filter((module) => module.status === "soon")
                .map((module) => (
                  <li key={module.id} style={css({ "--mark": `var(--hue-${module.hue}-mark)` })}>
                    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                      {ICONS[module.hue]}
                    </svg>
                    {module.title}
                  </li>
                ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
