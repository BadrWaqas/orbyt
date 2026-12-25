import type { ReactNode } from "react";

import land from "./land.json";
import { useSize } from "./useSize";

// The two flat maps of the Crete story, drawn as SVG so they need no WebGL and no map tiles. One
// is close in on the plant, the other holds the mainland and the island.

/** Degrees of longitude are shorter than degrees of latitude: the ratio at 36 north. */
const LON_SCALE = Math.cos((36 * Math.PI) / 180);
export const KM_PER_DEGREE_LAT = 110.95;

/** The land, in degrees of latitude east of 0 and south of 0. The browser scales it. */
const LAND = (land as [number, number][][])
  .map((ring) => `M${ring.map(([lon, lat]) => `${(lon * LON_SCALE).toFixed(3)},${-lat}`).join("L")}Z`)
  .join("");

export interface MapView {
  /** Longitude and latitude at the focus of the picture. */
  center: [number, number];
  /** How much of the world to fit in the free part of the picture, in kilometres. */
  spanKm: number;
}

export interface Place {
  /** Pixels in the picture for a longitude and latitude. */
  at: (lon: number, lat: number) => [number, number];
  pxPerKm: number;
  /** A phone or another narrow picture, with the text below and not beside it. */
  narrow: boolean;
}

/** Room at the left for the text, on a wide window. Repeated in crete.css as --crete-text. */
export const TEXT_PX = 500;
export const WIDE_PX = 900;

interface Props {
  view: MapView;
  /** What lies over the land, given where things are. SVG. */
  children: (place: Place) => ReactNode;
  /** What lies under the coastline: the satellite's picture. HTML. */
  under?: (place: Place) => ReactNode;
}

export function CreteMap({ view, children, under }: Props) {
  const [ref, { width, height }] = useSize();
  const narrow = width < WIDE_PX;
  const free = narrow ? width : width - TEXT_PX;
  const pxPerDegree = (Math.min(free, height * (narrow ? 0.94 : 1)) / view.spanKm) * KM_PER_DEGREE_LAT;
  const cx = narrow ? width / 2 : TEXT_PX + free / 2;
  const cy = height * (narrow ? 0.53 : 0.52);
  const dx = cx - view.center[0] * LON_SCALE * pxPerDegree;
  const dy = cy + view.center[1] * pxPerDegree;
  const place: Place = {
    at: (lon, lat) => [dx + lon * LON_SCALE * pxPerDegree, dy - lat * pxPerDegree],
    pxPerKm: pxPerDegree / KM_PER_DEGREE_LAT,
    narrow,
  };
  const transform = `translate(${dx.toFixed(1)} ${dy.toFixed(1)}) scale(${pxPerDegree.toFixed(2)})`;
  return (
    <div ref={ref} className="crete-map">
      {width > 0 && (
        <>
          <svg width={width} height={height}>
            <path d={LAND} transform={transform} className="crete-land" />
          </svg>
          {under?.(place)}
          <svg width={width} height={height}>
            <path d={LAND} transform={transform} className="crete-coast" />
            {children(place)}
          </svg>
        </>
      )}
    </div>
  );
}
