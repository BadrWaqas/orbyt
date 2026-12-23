import { useEffect, useRef } from "react";

import type { RegisterSite } from "../data/register";

// Every site of the register lookup as a point at its own coordinates. Together they draw Europe.
// Typing in the search lights the ones that match. The points are all one size: this is where the
// reports come from, and says nothing about how much anyone reported.

const BOUNDS = { west: -25, east: 37, south: 27.4, north: 68.5 };
const LEDGER = "233, 225, 208";

const mercator = (lat: number) =>
  (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
const TOP = mercator(BOUNDS.north);
const HEIGHT = TOP - mercator(BOUNDS.south);
const WIDTH = BOUNDS.east - BOUNDS.west;

/** The two gaps a visitor asks about, and a few names in the empty sea to read the map by. */
const LABELS = [
  { lines: ["UK", "not in this search"], lat: 55.8, lon: 0.2 },
  { lines: ["Norway", "not in this search"], lat: 62.4, lon: 6.5 },
  { lines: ["Iceland"], lat: 62.3, lon: -19 },
  { lines: ["Ireland"], lat: 50.4, lon: -9.5 },
  { lines: ["Canary Islands"], lat: 29.9, lon: -15.5 },
];

interface Props {
  sites: RegisterSite[];
  /** The ids to light, or null when nothing has been searched for. */
  lit: ReadonlySet<string> | null;
  /** The one the keyboard or the pointer is on. */
  active: string | null;
}

export function SiteMap({ sites, lit, active }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const context = canvas.getContext("2d");
      if (!context || w === 0) return;
      const dpr = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      context.scale(dpr, dpr);
      const scale = Math.min(w / WIDTH, h / HEIGHT);
      const left = (w - WIDTH * scale) / 2;
      const top = (h - HEIGHT * scale) / 2;
      const dot = (s: RegisterSite, radius: number, alpha: number) => {
        if (s.lat === null || s.lon === null) return;
        const x = left + (s.lon - BOUNDS.west) * scale;
        const y = top + (TOP - mercator(s.lat)) * scale;
        context.fillStyle = `rgba(${LEDGER}, ${alpha})`;
        context.beginPath();
        context.arc(x, y, radius, 0, 2 * Math.PI);
        context.fill();
      };
      const base = Math.max(1, scale * 0.13);
      for (const s of sites) if (!lit?.has(s.id)) dot(s, base, lit ? 0.2 : 0.62);
      if (lit) {
        // A few matches get a wide soft light so they can be found. Many get a small one.
        const halo = lit.size <= 12 ? 9 : lit.size <= 60 ? 6 : 3.5;
        for (const s of sites) {
          if (!lit.has(s.id)) continue;
          dot(s, halo, 0.18);
          dot(s, base + 1.2, 1);
        }
      }
      context.font = '500 12px "Mona Sans Variable", system-ui, sans-serif';
      context.textAlign = "center";
      context.fillStyle = "#8a94a3";
      for (const { lines, lat, lon } of LABELS) {
        const x = left + (lon - BOUNDS.west) * scale;
        const y = top + (TOP - mercator(lat)) * scale;
        lines.forEach((text, i) => context.fillText(text, x, y + i * 15));
      }
      const at = active && sites.find((s) => s.id === active);
      if (at && at.lat !== null && at.lon !== null) {
        context.strokeStyle = "#f2f4f7";
        context.lineWidth = 1.5;
        context.beginPath();
        const x = left + (at.lon - BOUNDS.west) * scale;
        context.arc(x, top + (TOP - mercator(at.lat)) * scale, 11, 0, 2 * Math.PI);
        context.stroke();
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [sites, lit, active]);

  return <canvas ref={ref} className="check-map" data-ready={sites.length > 0} aria-hidden="true" />;
}
