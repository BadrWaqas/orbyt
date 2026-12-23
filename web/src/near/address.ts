import { RADII_KM, type Gas, type RadiusKm } from "./nearby.ts";

// The address of a /near view: /near?town=dublin-ie-dublin-city&r=25&gas=co2
//
// Only a town the visitor picked by name goes in here. There is no way to put a position in: a
// view opened with "Use my location" has the address of the page with no town, so sharing or
// bookmarking it gives nothing away.

export interface NearAddress {
  town: string | null;
  radius: RadiusKm;
  gas: Gas;
}

export const NEAR_PATH = "/near";
export const DEFAULT_RADIUS: RadiusKm = 50;

export function readAddress(search: string): NearAddress {
  const query = new URLSearchParams(search);
  const radius = RADII_KM.find((r) => String(r) === query.get("r"));
  return {
    town: query.get("town") || null,
    radius: radius ?? DEFAULT_RADIUS,
    gas: query.get("gas") === "co2" ? "co2" : "nox",
  };
}

export function hrefOf({ town, radius, gas }: NearAddress): string {
  const query = new URLSearchParams();
  if (town) query.set("town", town);
  if (radius !== DEFAULT_RADIUS) query.set("r", String(radius));
  if (gas !== "nox") query.set("gas", gas);
  const text = query.toString();
  return text ? `${NEAR_PATH}?${text}` : NEAR_PATH;
}
