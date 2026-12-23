import type { RegisterSite } from "../data/register.ts";
import { bearingDeg, distanceKm, type Point } from "./geo.ts";

// Which register sites lie within a radius, largest reported amount first.

export type Gas = "nox" | "co2";
export const RADII_KM = [25, 50, 100] as const;
export type RadiusKm = (typeof RADII_KM)[number];

export interface NearbySite {
  site: RegisterSite;
  km: number;
  bearing: number;
  tonnes: number;
  year: number;
}

export interface Nearby {
  /** Sites whose latest report is their country's latest year, largest first. */
  current: NearbySite[];
  /** Sites that last reported this gas in an earlier year. Kept apart: their amount is old. */
  earlier: NearbySite[];
  /** The nearest site with a report for the latest year, inside the radius or not. */
  nearest: NearbySite | null;
}

function report(site: RegisterSite, gas: Gas): { tonnes: number; year: number } | null {
  const tonnes = gas === "nox" ? site.nox_t : site.co2_t;
  const year = gas === "nox" ? site.year_nox : site.year_co2;
  return tonnes === null || year === null ? null : { tonnes, year };
}

/** The latest year each country has reported this gas for. Countries report at different times. */
export function latestYears(sites: readonly RegisterSite[], gas: Gas): Map<string, number> {
  const years = new Map<string, number>();
  for (const site of sites) {
    const r = report(site, gas);
    if (r && r.year > (years.get(site.country) ?? 0)) years.set(site.country, r.year);
  }
  return years;
}

export function sitesNear(sites: readonly RegisterSite[], origin: Point, radiusKm: number, gas: Gas): Nearby {
  const years = latestYears(sites, gas);
  const current: NearbySite[] = [];
  const earlier: NearbySite[] = [];
  let nearest: NearbySite | null = null;
  for (const site of sites) {
    const r = report(site, gas);
    if (!r || site.lat === null || site.lon === null) continue;
    const at = { lat: site.lat, lon: site.lon };
    const km = distanceKm(origin, at);
    const isCurrent = r.year === years.get(site.country);
    if (km > radiusKm && (!isCurrent || km >= (nearest?.km ?? Infinity))) continue;
    const near = { site, km, bearing: bearingDeg(origin, at), ...r };
    if (isCurrent && km < (nearest?.km ?? Infinity)) nearest = near;
    if (km <= radiusKm) (isCurrent ? current : earlier).push(near);
  }
  const bySize = (a: NearbySite, b: NearbySite) => b.tonnes - a.tonnes || a.km - b.km;
  return { current: current.sort(bySize), earlier: earlier.sort(bySize), nearest };
}

/** Sites in these countries whose location the register withholds. They cannot be placed. */
export function withheldSites(sites: readonly RegisterSite[], countries: ReadonlySet<string>, gas: Gas): RegisterSite[] {
  return sites.filter((s) => (s.lat === null || s.lon === null) && countries.has(s.country) && report(s, gas));
}
