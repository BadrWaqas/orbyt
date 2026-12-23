import type { StackGeometry } from "../data/types";

// The facility's own plume across the top of the panel: the same picture as the Plume tab, cropped
// to the middle and without its axes. It is the average of the clear days, never a drawing.

const IN_VIEW_KM = 56; // the picture is cut to this far either side of the wind line

interface Props {
  src: string;
  stack: StackGeometry;
  year: string;
}

export function PlumeHero({ src, stack, year }: Props) {
  const [tFirst, tLast] = stack.t_h;
  const [yLow, yHigh] = stack.crosswind_km;
  const sourceX = ((0 - tFirst) / (tLast - tFirst)) * 100;
  const share = (2 * IN_VIEW_KM) / (yHigh - yLow);
  return (
    <figure className="plume-hero">
      <div className="plume-hero-frame">
        <img
          src={src}
          alt={`Average NO2 around the source on ${stack.n_days} clear days in ${year}. It is brightest at the source and fades downwind, to the right.`}
          style={{ height: `${100 / share}%` }}
        />
        <span className="plume-hero-source axis-text" style={{ left: `${sourceX}%` }} aria-hidden="true">
          source
        </span>
        <span className="plume-hero-wind axis-text" aria-hidden="true">
          wind
          <svg width="26" height="10" viewBox="0 0 26 10">
            <path d="M1 5h23M20 1l4 4-4 4" />
          </svg>
        </span>
      </div>
      <figcaption>
        NO<sub>2</sub> seen from orbit, average of {stack.n_days} clear days in {year}
      </figcaption>
    </figure>
  );
}
