import { useEffect, useState } from "react";

import { isHidden } from "../app/visibility";
import { compassWord, formatDay, formatOneDecimal } from "../data/format";
import type { DayRow, FlipbookSheet } from "../data/types";
import { RampKey } from "../charts/RampKey";
import type { Place } from "./CreteMap";

// The published daily frames of 2024, laid on the map where they were taken. There are none for
// 2025, so nothing here stands for a later year.

const DAY_MS = 900;
/** The day the picture opens on, and stays on for a visitor who asks for less motion. */
export const OPENING_DAY = "2024-08-05";

/** The index of the day on show. It moves on while `running`. */
export function useDays(count: number, opening: number, running: boolean): number {
  const [index, setIndex] = useState(opening);
  useEffect(() => {
    if (!running || count < 2) return;
    const timer = window.setInterval(() => {
      if (!isHidden()) setIndex((i) => (i + 1) % count);
    }, DAY_MS);
    return () => window.clearInterval(timer);
  }, [running, count]);
  return index;
}

interface Props {
  src: string;
  sheet: FlipbookSheet;
  day: DayRow;
  index: number;
  lon: number;
  lat: number;
  place: Place;
}

export function PlumeDay({ src, sheet, day, index, lon, lat, place }: Props) {
  const [x, y] = place.at(lon, lat);
  const size = 2 * sheet.half_km * place.pxPerKm;
  const percent = (i: number, n: number) => (n > 1 ? (i / (n - 1)) * 100 : 0);
  const position = (frame: number) =>
    `${percent(frame % sheet.columns, sheet.columns)}% ${percent(Math.floor(frame / sheet.columns), sheet.rows)}%`;
  // Two layers take turns, so each day fades into the next.
  const [layers, setLayers] = useState([day.frame ?? 0, day.frame ?? 0]);
  const front = index % 2;
  if (layers[front] !== day.frame) setLayers(front ? [layers[0], day.frame ?? 0] : [day.frame ?? 0, layers[1]]);

  return (
    <div className="crete-days" style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }}>
      {layers.map((frame, i) => (
        <div
          key={i}
          data-front={i === front}
          style={{
            backgroundImage: `url(${src})`,
            backgroundSize: `${sheet.columns * 100}% ${sheet.rows * 100}%`,
            backgroundPosition: position(frame),
          }}
        />
      ))}
    </div>
  );
}

/** The date and the wind of the day on show, and what its colours mean. */
export function DayLabel({ day, fullScale }: { day: DayRow; fullScale: number }) {
  return (
    <div className="crete-day-label">
      <RampKey fullScale={fullScale} clipped />
      <svg width="40" height="40" viewBox="-20 -20 40 40">
        <g transform={`rotate(${(day.wind_dir_deg + 180) % 360})`}>
          <path d="M0 13V-12M-5.5 -6.5L0 -12.5L5.5 -6.5" />
        </g>
      </svg>
      <p>
        <span>{formatDay(day.date)}</span>
        Wind {formatOneDecimal(day.wind_ms)} m/s from the {compassWord(day.wind_dir_deg)}
      </p>
    </div>
  );
}
