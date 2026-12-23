import { useMemo } from "react";
import type { CSSProperties } from "react";

import { SiteLink } from "../check/SiteLink";
import { sitePath } from "../data/register";
import { bearingDeg, distanceKm, type Point } from "./geo";
import type { NearbySite, RadiusKm } from "./nearby";
import type { Place } from "./places";

// The scope: the visitor in the middle, north up, distance and direction to scale. The faint
// ground is made of towns and nothing else, one speck each. They are kept dim: only the towns
// with a name are meant to be read.

const SIZE = 520;
const C = SIZE / 2;
const R = 232; // px, the chosen radius
const RINGS: Record<RadiusKm, number[]> = { 25: [10, 25], 50: [25, 50], 100: [25, 50, 100] };
const MIN_DOT = 3.5;
const MAX_DOT = 17;
const NUMBERED = 5;
const TOWN_LABELS = 7;

interface Props {
  origin: Point;
  originName: string;
  radius: RadiusKm;
  sites: readonly NearbySite[];
  places: readonly Place[];
  hasCheck: (site: NearbySite["site"]) => boolean;
  activeId: string | null;
  onActive: (id: string | null) => void;
}

type XY = [x: number, y: number];

function place(km: number, bearing: number, radius: number): XY {
  const r = (km / radius) * R;
  const a = (bearing * Math.PI) / 180;
  return [C + r * Math.sin(a), C - r * Math.cos(a)];
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const hits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function Scope({ origin, originName, radius, sites, places, hasCheck, activeId, onActive }: Props) {
  const dots = useMemo(() => {
    const most = Math.max(...sites.map((s) => s.tonnes), 1);
    return sites.map((s, i) => ({
      s,
      i,
      xy: place(s.km, s.bearing, radius),
      r: MIN_DOT + (MAX_DOT - MIN_DOT) * Math.sqrt(s.tonnes / most),
    }));
  }, [sites, radius]);

  const ground = useMemo(() => {
    const near: { p: Place; xy: XY; km: number }[] = [];
    const latSpan = radius / 110;
    for (const p of places) {
      if (Math.abs(p.lat - origin.lat) > latSpan) continue;
      const km = distanceKm(origin, p);
      if (km <= radius) near.push({ p, km, xy: place(km, bearingDeg(origin, p), radius) });
    }
    const specks = [0, 0, 0].map((_, size) =>
      near
        .filter(({ p }) => (p.rank >= 50 ? 2 : p.rank >= 40 ? 1 : 0) === size)
        .map(({ xy }) => `M${xy[0].toFixed(1)} ${xy[1].toFixed(1)}h0`)
        .join(""),
    );
    return { near: near.sort((a, b) => b.p.rank - a.p.rank), specks };
  }, [places, origin, radius]);

  // The numbers of the largest sites, then the largest towns, each only where it has room.
  const { numbers, names, you } = useMemo(() => {
    const taken: Box[] = [
      { x0: C - 8, y0: C - 8, x1: C + 8, y1: C + 8 },
      { x0: C - 24, y0: 0, x1: C + 24, y1: C - R - 2 },
      ...RINGS[radius].map((km) => {
        const y = C + (km / radius) * R;
        return { x0: C - 26, y0: y - 10, x1: C + 26, y1: y + 10 };
      }),
    ];
    const free = (box: Box) => !taken.some((t) => hits(t, box));
    // The middle carries the name of the place, beside the dot, above it or below it.
    const half = originName.length * 4.4 + 4;
    const middles: [x: number, y: number][] = [
      [C + 10 + half, C],
      [C - 10 - half, C],
      [C, C + 18],
      [C, C - 18],
      [C, C + 32],
      [C, C - 32],
      [C, C + 48],
      [C, C - 48],
    ];
    const box = ([x, y]: XY): Box => ({ x0: x - half, y0: y - 10, x1: x + half, y1: y + 10 });
    const dotBoxes = dots.map(({ xy: [x, y], r }): Box => ({ x0: x - r, y0: y - r, x1: x + r, y1: y + r }));
    const you = middles.find((s) => free(box(s)) && !dotBoxes.some((d) => hits(d, box(s)))) ?? middles[2];
    taken.push(box(you));
    const numbers: { n: number; x: number; y: number }[] = [];
    for (const d of dots.slice(0, NUMBERED)) {
      const reach = d.r + 11;
      const spots = [-45, 45, 135, 225, 0, 90, 180, 270].flatMap((a) =>
        [reach, reach + 14].map((q): XY => [
          d.xy[0] + q * Math.sin((a * Math.PI) / 180),
          d.xy[1] - q * Math.cos((a * Math.PI) / 180),
        ]),
      );
      const clear = ([x, y]: XY) =>
        free({ x0: x - 6, y0: y - 9, x1: x + 6, y1: y + 9 }) &&
        !dots.some((o) => Math.hypot(o.xy[0] - x, o.xy[1] - y) < o.r + 7);
      const spot = spots.find(clear);
      if (!spot) continue;
      const [x, y] = spot;
      taken.push({ x0: x - 6, y0: y - 9, x1: x + 6, y1: y + 9 });
      numbers.push({ n: d.i + 1, x, y });
    }
    taken.push(...dotBoxes);
    const names: { p: Place; x: number; y: number; end: boolean }[] = [];
    for (const { p, xy, km } of ground.near) {
      if (names.length >= TOWN_LABELS || p.rank < 30) break;
      if (km < radius * 0.12 || p.name === originName) continue;
      const width = p.name.length * 7.4 + 8;
      const end = xy[0] > C;
      const x0 = end ? xy[0] - width - 6 : xy[0] + 6;
      const label = { x0, y0: xy[1] - 10, x1: x0 + width, y1: xy[1] + 10 };
      if (label.x0 < 4 || label.x1 > SIZE - 4 || !free(label)) continue;
      taken.push(label);
      names.push({ p, x: end ? xy[0] - 8 : xy[0] + 8, y: xy[1], end });
    }
    return { numbers, names, you };
  }, [dots, ground, radius, originName]);

  const active = dots.find((d) => d.s.site.id === activeId) ?? null;

  return (
    // The list beside it says all of this in words, so assistive technology reads that instead.
    <svg className="near-scope" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" onPointerLeave={() => onActive(null)}>
      <circle className="scope-ground" cx={C} cy={C} r={R} />
      {ground.specks.map((d, size) => (
        <path key={size} className="scope-specks" d={d} strokeWidth={[2, 3, 4.5][size]} />
      ))}
      <path className="scope-cross" d={`M${C} ${C - R}V${C + R}M${C - R} ${C}H${C + R}`} />
      {RINGS[radius].map((km) => (
        <circle key={km} className="scope-ring" cx={C} cy={C} r={(km / radius) * R} data-edge={km === radius} />
      ))}
      {RINGS[radius].map((km) => (
        <text key={km} className="scope-km" x={C} y={C + (km / radius) * R + 4}>
          {km} km
        </text>
      ))}
      <text className="scope-north" x={C} y={C - R - 8}>
        North
      </text>
      <circle key={`${origin.lat},${origin.lon},${radius}`} className="scope-ping" cx={C} cy={C} r={R} />
      {names.map(({ p, x, y, end }) => (
        <circle key={`${p.name}${p.lat}dot`} className="scope-town-dot" cx={end ? x + 8 : x - 8} cy={y} r={2} />
      ))}
      {names.map(({ p, x, y, end }) => (
        <text key={`${p.name}${p.lat}`} className="scope-town" x={x} y={y + 4} textAnchor={end ? "end" : "start"}>
          {p.name}
        </text>
      ))}
      {active && <path className="scope-reach" d={`M${C} ${C}L${active.xy[0]} ${active.xy[1]}`} />}
      {/* The largest first, so a small site on top of a large one can still be reached. */}
      {dots.map(({ s, xy, r }) => (
        <SiteLink
          key={s.site.id}
          href={sitePath(s.site)}
          tabIndex={-1}
          className="scope-site"
          data-active={s.site.id === activeId}
          style={{ "--arrive": `${Math.round((s.km / radius) * 600)}ms` } as CSSProperties}
          onPointerEnter={() => onActive(s.site.id)}
        >
          <title>{s.site.name}</title>
          {hasCheck(s.site) && <circle className="scope-check" cx={xy[0]} cy={xy[1]} r={r + 4} />}
          <circle className="scope-dot" cx={xy[0]} cy={xy[1]} r={r} />
          <circle cx={xy[0]} cy={xy[1]} r={Math.max(r, 12)} fill="transparent" />
        </SiteLink>
      ))}
      {numbers.map(({ n, x, y }) => (
        <text key={n} className="scope-number" x={x} y={y + 5}>
          {n}
        </text>
      ))}
      <circle className="scope-you" cx={C} cy={C} r={5} />
      <text className="scope-you-name" x={you[0]} y={you[1] + 5}>
        {originName}
      </text>
    </svg>
  );
}
