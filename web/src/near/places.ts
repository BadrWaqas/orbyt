import { request as ask } from "../data/request.ts";
import { distanceKm, type Point } from "./geo.ts";

// The towns the search knows, and the search itself. The files come from GeoNames through
// pipeline/orbyt/sources/geonames.py, and their shape is described in docs/near-me.md.

export interface PlacesFile {
  regions: [country: string, region: string, count: number][];
  names: string;
  lat: number[];
  lon: number[];
  rank: number[];
  aliases: [index: number, names: string][];
  ids: [index: number, geonamesId: number][];
}

export interface Place extends Point {
  name: string;
  /** Region, or county in Ireland and the UK. Can be empty. */
  region: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /** Size of the place as powers of ten and leading digit: 61 is one million, 35 is 5,000. */
  rank: number;
  /** Only set where the name, region and country together do not single out one place. */
  geonamesId: number | null;
  aliases: string[];
  /** The name and the aliases as the search compares them. */
  keys: string[];
  /** Which letters each key holds, see letters(). */
  masks: number[];
}

export interface Match {
  place: Place;
  /** The other name that matched, when it was not the main one: "Cologne" for Köln. */
  alias: string | null;
}

const FOLD: Record<string, string> = {
  "ł": "l", "ø": "o", "ß": "ss", "đ": "d", "æ": "ae", "œ": "oe", "ð": "d", "þ": "th", "ħ": "h", "ı": "i", "ς": "σ",
};

/**
 * One spelling for the ways people type a name: lower case, no accents, "ue" and "ü" alike, "aa"
 * and "å" alike. The same rules as fold() in the pipeline.
 */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/[łøßđæœðþħıς]/g, (c) => FOLD[c])
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/([aou])e/g, "$1")
    .replace(/aa/g, "a");
}

/** The letters of a text as bits. An edit adds at most one letter that the other text lacks. */
function letters(text: string): number {
  let mask = 0;
  for (let i = 0; i < text.length; i++) mask |= 1 << (text.charCodeAt(i) % 32);
  return mask;
}

function bitCount(mask: number): number {
  let n = 0;
  for (let m = mask; m !== 0; m &= m - 1) n++;
  return n;
}

export function unpackPlaces(file: PlacesFile): Place[] {
  const aliases = new Map(file.aliases.map(([i, names]) => [i, names.split("|")]));
  const ids = new Map(file.ids);
  const names = file.names.split("\n");
  const places: Place[] = [];
  for (const [country, region, count] of file.regions) {
    for (let n = 0; n < count; n++) {
      const i = places.length;
      const others = aliases.get(i) ?? [];
      const keys = [names[i], ...others].map(fold);
      places.push({
        name: names[i],
        region,
        country,
        lat: file.lat[i] / 1000,
        lon: file.lon[i] / 1000,
        rank: file.rank[i],
        geonamesId: ids.get(i) ?? null,
        aliases: others,
        keys,
        masks: keys.map(letters),
      });
    }
  }
  return places;
}

const slugPart = (text: string) => fold(text).replace(/ /g, "-");

/** The town in an address: "ringsend-ie-dublin-city". Never made for a visitor's own position. */
export function placeSlug(place: Place): string {
  const parts = [slugPart(place.name), place.country.toLowerCase(), slugPart(place.region), place.geonamesId];
  return parts.filter(Boolean).join("-");
}

export function findBySlug(places: readonly Place[], slug: string): Place | null {
  let best: Place | null = null;
  for (const p of places) {
    // The cheap test first: only a handful of places get as far as building a slug.
    if (slug.startsWith(slugPart(p.keys[0])) && placeSlug(p) === slug && (!best || p.rank > best.rank)) best = p;
  }
  return best;
}

/**
 * Edits needed to turn a into the start of b, counting two swapped letters as one, or more than
 * max. Comparing with the start lets a typo be forgiven before the whole name is typed.
 */
export function prefixEdits(a: string, b: string, max: number): number {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let lowest = i;
    for (let j = 1; j <= Math.min(b.length, a.length + max); j++) {
      let v = Math.min(
        (last[j] ?? max + 1) + 1,
        row[j - 1] + 1,
        (last[j - 1] ?? max + 1) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      row.push(v);
      if (v < lowest) lowest = v;
    }
    if (lowest > max) return max + 1;
    before = last;
    last = row;
  }
  return Math.min(...last.slice(0, Math.min(b.length, a.length + max) + 1));
}

const typosAllowed = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : 2);

const EXACT = 0;
const START = 1;
const WORD = 2;
const TYPO = 3;
const NO_MATCH = 9;

function scoreKey(query: string, key: string): number {
  if (key === query) return EXACT;
  if (key.startsWith(query)) return START;
  if (query.length > 2 && key.includes(` ${query}`)) return WORD;
  return NO_MATCH;
}

export type CountryLabel = (iso2: string) => string;

/** Splits "Newport, Wales" or "Cork Ireland" into the town and what narrows it down. */
function searchName(places: readonly Place[], name: string, within: string, countryLabel: CountryLabel, limit: number) {
  const inside = new Map<string, boolean>();
  const allowed = (p: Place) => {
    if (!within) return true;
    const id = `${p.country}|${p.region}`;
    let ok = inside.get(id);
    if (ok === undefined) {
      const codes = p.country === "GB" ? ["gb", "uk"] : [p.country.toLowerCase()];
      const words = `${fold(p.region)} ${fold(countryLabel(p.country))}`.split(" ");
      const asked = within.split(" ");
      ok = codes.includes(within) || asked.every((w) => words.some((x) => x.startsWith(w)));
      inside.set(id, ok);
    }
    return ok;
  };

  const found: { place: Place; score: number; key: number }[] = [];
  for (const place of places) {
    if (!allowed(place)) continue;
    let score = NO_MATCH;
    let key = 0;
    for (let k = 0; k < place.keys.length; k++) {
      const s = scoreKey(name, place.keys[k]);
      // Another name only counts when it is typed in full, or when the main one does not match:
      // "Dublin" should find South Dublin by its own name, not by a Polish one.
      if (k > 0 && score < NO_MATCH && s !== EXACT) continue;
      if (s < score) {
        score = s;
        key = k;
      }
    }
    if (score < NO_MATCH) found.push({ place, score, key });
  }

  // Typos only when the letters as typed lead almost nowhere, so they never crowd out a real match.
  const max = typosAllowed(name.length);
  if (max > 0 && found.length < 3 && !found.some((f) => f.score === EXACT)) {
    const mask = letters(name);
    const known = new Set(found.map((f) => f.place));
    for (const place of places) {
      if (known.has(place) || !allowed(place)) continue;
      let edits = max + 1;
      let key = 0;
      for (let k = 0; k < place.keys.length; k++) {
        // Too many letters the key does not have at all: no need to count the edits.
        if (bitCount(mask & ~place.masks[k]) > max) continue;
        const e = prefixEdits(name, place.keys[k], max);
        // A whole name one letter off beats the start of a longer one.
        const v = e + (Math.abs(place.keys[k].length - name.length) > max ? 0.5 : 0);
        if (e <= max && v < edits) {
          edits = v;
          key = k;
        }
      }
      if (edits <= max + 0.5) found.push({ place, score: TYPO + edits, key });
    }
  }

  // A big place that starts with the letters beats a village that is exactly them only while
  // typing is short; from three letters on, an exact name wins.
  found.sort((a, b) => {
    const sa = name.length < 3 ? Math.max(a.score, START) : a.score;
    const sb = name.length < 3 ? Math.max(b.score, START) : b.score;
    return sa - sb || b.place.rank - a.place.rank || (a.place.keys[0] < b.place.keys[0] ? -1 : 1);
  });
  return found.slice(0, limit).map(({ place, key }): Match => ({ place, alias: key > 0 ? place.aliases[key - 1] : null }));
}

export function searchPlaces(places: readonly Place[], query: string, countryLabel: CountryLabel, limit = 8): Match[] {
  const comma = query.indexOf(",");
  const name = fold(comma < 0 ? query : query.slice(0, comma));
  if (name.length < 2) return [];
  const direct = searchName(places, name, comma < 0 ? "" : fold(query.slice(comma + 1)), countryLabel, limit);
  if (comma >= 0) return direct;
  const space = name.lastIndexOf(" ");
  if (space < 2 || direct.some((m) => m.place.keys.some((k) => k.startsWith(name)))) return direct;
  const narrowed = searchName(places, name.slice(0, space), name.slice(space + 1), countryLabel, limit);
  return narrowed.length > 0 ? narrowed : direct;
}

const CITY_RANK = 50; // 100,000 people

/** For two towns with the same name in the same region: the nearest city, to tell them apart. */
export function nearestCity(place: Place, places: readonly Place[]): Place | null {
  let best: Place | null = null;
  let bestKm = Infinity;
  for (const p of places) {
    if (p.rank < CITY_RANK || p === place) continue;
    const km = distanceKm(place, p);
    if (km < bestKm) {
      best = p;
      bestKm = km;
    }
  }
  return best;
}

const BASE = "/data/v1/places";
const requests = new Map<string, Promise<Place[]>>();

function load(name: "towns" | "villages"): Promise<Place[]> {
  const known = requests.get(name);
  if (known) return known;
  const request = ask(`${BASE}/${name}.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`${name}.json answered ${r.status}`);
      return r.json() as Promise<PlacesFile>;
    })
    .then(unpackPlaces)
    .catch((error: unknown) => {
      requests.delete(name); // so a retry asks again
      throw error;
    });
  requests.set(name, request);
  return request;
}

/** Places of 5,000 people and more. About 280 KB compressed. */
export const loadTowns = () => load("towns");
/** The smaller ones. About 480 KB compressed, so only asked for once a search is under way. */
export const loadVillages = () => load("villages");
