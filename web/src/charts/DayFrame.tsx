import type { DayRow, FlipbookSheet } from "../data/types";

interface Props {
  src: string;
  sheet: FlipbookSheet;
  day: DayRow;
  /** Turn the picture so the wind blows to the right. */
  turned?: boolean;
}

/** One day around the source, north up, from the flipbook's sheet. */
export function DayFrame({ src, sheet, day, turned = false }: Props) {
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
