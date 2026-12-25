import { request } from "./request";
import { shareSlug } from "./slug.mjs";
import type { RegisterDetail, RegisterIndex, RegisterShard } from "./types";

// The register lookup: every site that reported NOx or CO2 to the EU register in 2022 or later
// (docs/company-check.md). The index is about 130 KB compressed, so nothing loads it until a
// visitor needs it: call loadRegisterIndex() on focus or on opening a page that lists sites.

export type { RegisterDetail } from "./types";

/** One row of the index. Null means the site never reported that gas. It does not mean zero. */
export interface RegisterSite {
  /** 8 characters, the hash part of the ph-eu-<hash> subject ids. */
  id: string;
  /** A short display name where there is one, else the register's own name. */
  name: string;
  city: string | null;
  /** ISO 3166-1 alpha-2. */
  country: string;
  sector: string | null;
  /** Null where the register withholds the location. */
  lat: number | null;
  lon: number | null;
  /** The latest reported NOx, tonnes, and its year. */
  year_nox: number | null;
  nox_t: number | null;
  /** The latest reported total CO2, tonnes, and its year. Never the "excluding biomass" figure. */
  year_co2: number | null;
  co2_t: number | null;
  /** The Pollution Hunter subject, where this site has a finding. */
  ph_id: string | null;
}

export interface Register {
  source: string;
  source_url: string;
  licence: string;
  latest_year: number;
  /** Other register names of the sites that have them, by site id. */
  other_names: Record<string, string[]>;
  /** Sites whose latest NOx or CO2 value stands out and may be a slip in the register. */
  unusual: Record<string, string[]>;
  /** Register ids of the sites that share both name and city with another. */
  same_name: Record<string, string>;
  /** By name. The order ranks nobody. */
  sites: RegisterSite[];
}

/** Goes with every CO2 figure on the site, word for word. */
export const CO2_NOTE = "Reported by the site. Orbyt does not check CO2 by satellite.";

const BASE = "/data/v1/register";

async function getJson<T>(path: string): Promise<T> {
  const response = await request(path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return (await response.json()) as T;
}

/** Keeps one request per file for the visit. A failed one is forgotten, so it can be retried. */
const requests = new Map<string, Promise<unknown>>();
function once<T>(path: string, load: () => Promise<T>): Promise<T> {
  const known = requests.get(path) as Promise<T> | undefined;
  if (known) return known;
  const request = load().catch((error: unknown) => {
    requests.delete(path);
    throw error;
  });
  requests.set(path, request);
  return request;
}

export function loadRegisterIndex(): Promise<Register> {
  return once(`${BASE}/index.json`, async () => {
    const { rows, columns: _, ...meta } = await getJson<RegisterIndex>(`${BASE}/index.json`);
    const sites = rows.map(
      ([id, name, city, country, sector, lat, lon, year_nox, nox_t, year_co2, co2_t, ph_id]) => ({
        id, name, city, country, sector, lat, lon, year_nox, nox_t, year_co2, co2_t, ph_id,
      }),
    );
    return { ...meta, sites };
  });
}

/** The full series of one site, or null when the register lookup has no such site. */
export async function loadRegisterDetail(id: string): Promise<RegisterDetail | null> {
  if (!/^[0-9a-f]{8}$/.test(id)) return null;
  const path = `${BASE}/sites/${id.slice(0, 2)}.json`;
  const shard = await once(path, () => getJson<RegisterShard>(path));
  return shard[id] ?? null;
}

/** The row of a site made from its detail, so a result page does not need the index. */
export function siteOf(id: string, d: RegisterDetail): RegisterSite {
  const [year_nox, nox_t] = d.nox[d.nox.length - 1] ?? [null, null];
  const [year_co2, co2_t] = d.co2[d.co2.length - 1] ?? [null, null];
  return {
    id,
    name: d.name,
    city: d.city ?? null,
    country: d.country,
    sector: d.sector ?? null,
    lat: d.lat ?? null,
    lon: d.lon ?? null,
    year_nox,
    nox_t,
    year_co2,
    co2_t,
    ph_id: d.ph_id ?? null,
  };
}

/** The address of a site's result page: /site/<name>-<id>. */
export function sitePath(site: Pick<RegisterSite, "id" | "name">): string {
  return `/site/${shareSlug({ id: site.id, name: site.name, display_name: null })}`;
}

/** The site id in an address, or null. Only the id counts, so a changed name still opens. */
export function siteIdFromPath(path: string): string | null {
  return /^\/site\/(?:.*-)?([0-9a-f]{8})\/?$/.exec(path)?.[1] ?? null;
}
