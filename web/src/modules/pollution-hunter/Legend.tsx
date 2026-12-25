import { formatDay } from "../../data/format";
import type { DayRow } from "../../data/types";
import { NO2_HI_UMOL, NO2_LO_UMOL, NO2_YEAR, no2RampGradient, no2RampPosition } from "./no2";
import { usePlumeClock } from "./plumeClock";
import { monthLabel, useTimeClock } from "./timeClock";

// Three labelled values (PLAN.md 9.6). The scale is square-root, so 100 sits near the middle.
const TICKS_UMOL = [NO2_LO_UMOL, 100, NO2_HI_UMOL];

interface SiteDays {
  /** The days with a frame, in playing order. */
  frames: DayRow[];
  /** The value the brightest colour of a frame stands for, micromol/m2 above background. */
  fullScale: number;
}

interface Props {
  visible: boolean;
  /** Set while the open facility's daily plume is drawn on the globe. */
  site?: SiteDays | null;
}

/** Colour ramp for the NO2 layer with its units and one line saying what it shows. */
export function Legend({ visible, site = null }: Props) {
  const { month } = useTimeClock();
  return (
    <aside
      aria-label="Map legend"
      aria-hidden={!visible}
      data-site={site !== null}
      className={`legend glass pointer-events-none absolute right-[var(--margin-outer)] top-[calc(max(var(--margin-outer),env(safe-area-inset-top))+48px)] p-3 motion-safe:transition-opacity motion-safe:duration-700 lg:bottom-[48px] lg:left-[var(--margin-outer)] lg:right-auto lg:top-auto lg:w-[272px] lg:p-4 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    >
      {/* On a small window an open facility needs the room, so only its own day is named. */}
      <div className={site ? "hidden lg:block" : undefined}>
      <p className="text-[14px] leading-5 text-text">
        Mean NO<sub>2</sub> in the lower atmosphere, {month ? monthLabel(month) : NO2_YEAR}
      </p>
      <p className="axis-text mt-2" aria-hidden="true">
        µmol/m²
      </p>
      <div
        role="img"
        aria-label={`Colour scale from ${NO2_LO_UMOL} to ${NO2_HI_UMOL} micromoles of NO2 per square metre. Brighter means more.`}
        className="legend-ramp mt-1"
        style={{ backgroundImage: no2RampGradient() }}
      />
      <div className="axis-text relative mt-1 h-5" aria-hidden="true">
        {TICKS_UMOL.map((umol, i) => {
          const last = i === TICKS_UMOL.length - 1;
          const left = `${no2RampPosition(umol) * 100}%`;
          const shift = i === 0 ? "" : last ? "-translate-x-full" : "-translate-x-1/2";
          return (
            <span key={umol} className={`absolute top-0 whitespace-nowrap ${shift}`} style={{ left }}>
              <span
                className={`block h-1 w-px bg-text-3 ${i === 0 ? "" : last ? "ml-auto" : "mx-auto"}`}
              />
              {umol}
            </span>
          );
        })}
      </div>
      </div>
      {site ? <SiteDay site={site} /> : <MarkerKey />}
    </aside>
  );
}

/** What the circles on the globe stand for. */
function MarkerKey() {
  return (
    <ul className="legend-markers">
      <li>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r="6.5" className="fill-none stroke-ledger" strokeWidth="1.5" />
        </svg>
        <span>
          A site, sized by its reported NO<sub>x</sub>
        </span>
      </li>
      <li>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r="6.5" className="fill-none stroke-ledger" strokeWidth="1.5" />
          <circle cx="9" cy="9" r="3" className="fill-no2" />
        </svg>
        <span>Also has a satellite estimate</span>
      </li>
    </ul>
  );
}

/** Names the day whose plume is on the globe. It changes with the plume clock. */
function SiteDay({ site }: { site: SiteDays }) {
  const { index } = usePlumeClock();
  const day = site.frames[Math.min(index, site.frames.length - 1)];
  return (
    // The date changes several times a second, so it is kept from screen readers. The flipbook
    // in the panel says the same thing in a form they can step through.
    <div className="border-hairline lg:mt-3 lg:border-t lg:pt-3" aria-hidden="true">
      <p className="hidden text-[12px] leading-4 text-text-2 lg:block">Around the open facility, one clear day at a time</p>
      <p className="legend-day text-[14px] leading-5 text-no2 lg:mt-1 [font-variant-numeric:tabular-nums]">{formatDay(day.date)}</p>
      <p className="mt-1 hidden text-[12px] leading-4 text-text-3 lg:block">
        NO<sub>2</sub> above background. Brightest at {site.fullScale} µmol/m² or more.
      </p>
      <p className="text-[12px] leading-4 text-text-2 lg:hidden">
        NO<sub>2</sub> that day<span className="drift-note motion-reduce:hidden">, drift illustrative</span>
      </p>
      <p className="drift-note mt-1 hidden text-[12px] leading-4 text-text-3 motion-reduce:!hidden lg:block">
        One picture a day. The drift between them is illustrative and follows that day's wind.
      </p>
    </div>
  );
}
