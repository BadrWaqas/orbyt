import type { Register, RegisterSite } from "../data/register";

// Search over the register lookup. It forgives accents, case, other alphabets and small typing
// slips, and it says how each site matched, so the page never presents a shared word in a name
// as proof of a shared owner.

const LATIN: Record<string, string> = {
  ł: "l", ø: "o", ß: "ss", đ: "d", æ: "ae", œ: "oe", ð: "d", þ: "th", ı: "i",
};
const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l",
  м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch",
  ш: "sh", щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya", ј: "j", љ: "lj", њ: "nj", ћ: "c", ђ: "dj", џ: "dz",
};
const GREEK: Record<string, string> = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m",
  ν: "n", ξ: "x", ο: "o", π: "p", ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o",
};
const LETTERS: Record<string, string> = { ...LATIN, ...CYRILLIC, ...GREEK };

/** Lower case, plain Latin letters and digits, one space between words. */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/й/g, "y")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\u0000-\u007f]/g, (c) => LETTERS[c] ?? " ")
    .replace(/[.'`]/g, "") // S.A. is one word, and so is d'Antoing
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** English names of cities the register lists under their own. */
const CITY_NAMES: Record<string, string> = {
  antwerp: "antwerpen", athens: "athina", belgrade: "beograd", brussels: "bruxelles",
  bucharest: "bucuresti", cologne: "koln", copenhagen: "kobenhavn", florence: "firenze",
  geneva: "geneve", genoa: "genova", ghent: "gent", gothenburg: "goteborg", hanover: "hannover",
  lisbon: "lisboa", milan: "milano", munich: "munchen", naples: "napoli", nuremberg: "nurnberg",
  prague: "praha", rome: "roma", seville: "sevilla", turin: "torino", venice: "venezia",
  vienna: "wien", warsaw: "warszawa", zaragoza: "zaragoza",
};
const COUNTRY_NAMES: Record<string, string> = {
  CZ: "czech republic", NL: "holland", GB: "uk", RS: "srbija", DE: "deutschland", ES: "espana",
  IT: "italia", PL: "polska", GR: "hellas", AT: "osterreich", SE: "sverige", CH: "suisse schweiz",
};

/** Words that say what a site is and not which one. They help the order but are never required. */
const COMMON = new Set(
  ("the of in at near and power station plant factory works site company group ltd limited plc " +
    "inc co corp emissions carbon co2 nox pollution").split(" "),
);

interface Entry {
  site: RegisterSite;
  name: string[];
  city: string[];
  country: string[];
}
export type SearchIndex = Entry[];

const regions = new Intl.DisplayNames(["en"], { type: "region" });
const words = (text: string) => (text ? text.split(" ") : []);

export function buildIndex(register: Pick<Register, "sites" | "other_names">): SearchIndex {
  return register.sites.map((site) => ({
    site,
    name: words(fold([site.name, ...(register.other_names[site.id] ?? [])].join(" "))),
    city: words(fold(site.city ?? "")),
    country: words(fold(`${regions.of(site.country) ?? ""} ${COUNTRY_NAMES[site.country] ?? ""}`)),
  }));
}

/** Edits between two words (insert, delete, replace, swap neighbours), given up above `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let cost = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cost = Math.min(cost, before[j - 2] + 1);
      }
      next.push(cost);
    }
    if (Math.min(...next) > max) return max + 1;
    before = row;
    row = next;
  }
  return row[b.length];
}

/** The ways a typed word may be spelled: as typed, its local city name, and "koeln" for "koln". */
function spellings(token: string): string[] {
  const out = [token];
  if (CITY_NAMES[token]) out.push(CITY_NAMES[token]);
  const plain = token.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");
  if (plain !== token) out.push(plain);
  return out;
}

/** 3 a whole word, 2 the start of one, 1 inside one, 0 not there. */
function exact(tokens: string[], list: string[]): number {
  let best = 0;
  for (const t of tokens) {
    for (const w of list) {
      if (w === t) return 3;
      if (w.startsWith(t)) best = Math.max(best, 2);
      // Inside a word only for longer input: "holcim" in LAFARGEHOLCIM, but not "rwe" in "Verwertung".
      else if (t.length >= 5 && w.includes(t)) best = Math.max(best, 1);
    }
  }
  return best;
}

function close(tokens: string[], list: string[]): number {
  for (const t of tokens) {
    if (t.length < 5) continue; // in a short word one letter is too much: "Drax" is not "Dráva"
    const max = t.length >= 8 ? 2 : 1;
    for (const w of list) {
      if (w.length < 3) continue;
      if (editDistance(t, w, max) <= max) return 1;
      // Still typing: compare with the start of a longer word.
      if (t.length >= 6 && w.length > t.length && editDistance(t, w.slice(0, t.length), max) <= max) return 1;
    }
  }
  return 0;
}

/** Where the typed words were found. "mixed" is part in the name and part in the place. */
export type MatchKind = "name" | "mixed" | "city" | "country";

export interface ResultGroup {
  kind: MatchKind;
  sites: RegisterSite[];
}

export interface SearchResult {
  /** The words that had to match, as folded. Empty means there is nothing to search for yet. */
  tokens: string[];
  /** True when nothing matched as typed and these are close spellings. */
  close: boolean;
  total: number;
  groups: ResultGroup[];
}

const ORDER: readonly MatchKind[] = ["name", "mixed", "city", "country"];

function run(index: SearchIndex, tokens: string[], extra: string[], how: typeof exact): ResultGroup[] {
  const spelled = tokens.map(spellings);
  const found: { site: RegisterSite; kind: MatchKind; score: number }[] = [];
  for (const e of index) {
    let score = 0;
    let inName = true;
    let inCity = true;
    let inCountry = true;
    let all = true;
    for (const t of spelled) {
      const name = how(t, e.name);
      const city = how(t, e.city);
      const country = how(t, e.country);
      if (!name && !city && !country) {
        all = false;
        break;
      }
      inName &&= name > 0;
      inCity &&= city > 0;
      inCountry &&= country > 0;
      score += Math.max(name, city, country);
    }
    if (!all) continue;
    for (const t of extra) if (e.name.includes(t)) score += 0.5;
    // A place comes before a name: "Dublin" lists all of Dublin, whatever its sites are called.
    const kind = inCountry ? "country" : inCity ? "city" : inName ? "name" : "mixed";
    found.push({ site: e.site, kind, score });
  }
  // Best match first and then by name. Never by how much a site reported.
  found.sort((a, b) => b.score - a.score || a.site.name.localeCompare(b.site.name));
  return ORDER.map((kind) => ({
    kind,
    sites: found.filter((f) => f.kind === kind).map((f) => f.site),
  })).filter((g) => g.sites.length > 0);
}

export function search(index: SearchIndex, query: string): SearchResult {
  const typed = words(fold(query));
  const telling = typed.filter((t) => !COMMON.has(t));
  const enough = telling.join("").length >= 2;
  const tokens = enough ? telling : typed;
  const extra = enough ? typed.filter((t) => COMMON.has(t)) : [];
  if (tokens.join("").length < 2) return { tokens: [], close: false, total: 0, groups: [] };
  let isClose = false;
  let groups = run(index, tokens, extra, exact);
  if (groups.length === 0) {
    groups = run(index, tokens, extra, (t, list) => exact(t, list) || close(t, list));
    isClose = groups.length > 0;
  }
  return { tokens, close: isClose, total: groups.reduce((n, g) => n + g.sites.length, 0), groups };
}

/** Countries people try that this register cannot answer for, with the reason. */
export function outsideRegister(query: string): string | null {
  const q = ` ${fold(query)} `;
  if (/ (uk|united kingdom|england|scotland|wales|britain|london) /.test(q)) {
    return "The United Kingdom's last year in this register is 2019, so its sites are not in this search.";
  }
  if (/ (norway|norge|oslo) /.test(q)) {
    return "Norway's last year in this register is 2017, so its sites are not in this search.";
  }
  if (/ (usa|us|united states|america|china|india|canada|australia) /.test(q)) {
    return "This search covers the European register only.";
  }
  return null;
}
