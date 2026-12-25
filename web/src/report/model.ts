import { ERA5_ATTRIBUTION, STANDING_LINE } from "../app/credits";
import { CHAINED } from "../data/footprint";
import { countryName, formatOneDecimal, formatRatio, formatTonnes } from "../data/format";
import { CO2_NOTE, sitePath } from "../data/register";
import type { RegisterDetail, RegisterSite } from "../data/register";
import { shareSlug } from "../data/slug.mjs";
import type { Finding, FindingDetail, Grade, Verdict } from "../data/types";
import { NO2_ATTRIBUTION } from "../modules/pollution-hunter/no2";
import { VERDICT_LABEL } from "../panels/VerdictBlock";

// Everything the site report says, worked out before anything is drawn. No drawing code here, so
// the wording and the numbers can be tested on their own (tests/report/).
//
// PLAN.md 7.2 binds every sentence: two facts and a caveat, never a conclusion about conduct, the
// interval wherever the number is, and the fixed verdict labels.
//
// "NO{x}" and "CO{2}" mark subscripts for the drawing step. Register names go in through
// `plain`, so a brace in a name can never be read as one.

export const SITE_URL = "https://orbyt-earth.pages.dev";
/** The register's dataset page. */
const REGISTER_URL =
  "https://www.eea.europa.eu/en/datahub/datahubitem-view/9405f714-8015-4b5b-a63c-280b82861b3d";
/** The register's first reporting year. */
export const FIRST_YEAR = 2007;

type Point = readonly [year: number, tonnes: number];

export interface SatellitePoint {
  year: number;
  value: number;
  lo: number;
  hi: number;
}

export interface ReportedGas {
  /** The latest reported value and its year. Null when the register has none. */
  latest: { year: number; tonnes: number } | null;
  /** Oldest first. A year that is not here has no value in the register, which is not zero. */
  series: Point[];
  /** Said under the number, in the record voice. */
  notes: string[];
}

export type Satellite =
  | {
      kind: "estimate";
      year: number;
      value: number;
      interval: string;
      /** What the interval covers, and how many days are behind it. */
      basis: string;
      verdict: Verdict | null;
      verdictLabel: string | null;
      ratio: string | null;
      grade: string | null;
    }
  | { kind: "none"; verdictLabel: string | null; reason: string };

export interface ReportModel {
  title: string;
  /** The register's own name, when the title is a shorter one. */
  registerName: string | null;
  place: string;
  sector: string;
  registerId: string;
  country: string;
  position: { lat: number; lon: number } | null;
  firstYear: number;
  lastYear: number;
  nox: ReportedGas;
  /** The heading says which of the register's two CO2 figures this is. */
  co2: ReportedGas & { label: string };
  satellite: Satellite;
  /** Every year whose estimate passed the quality checks, for the NOx chart. */
  satellitePoints: SatellitePoint[];
  meaning: string;
  measured: string[];
  limits: string[];
  sources: string[];
  version: string;
  generated: string;
  link: string;
  standing: string;
  fileName: string;
}

export interface ReportInput {
  site: RegisterSite;
  detail: RegisterDetail;
  /** The register release, as findings.json names it, and its last reporting year. */
  source: string;
  lastYear: number;
  finding: Finding | null;
  findingDetail: FindingDetail | null;
  dataVersion: string;
  methodVersion: string;
  now: Date;
}

/** Keeps the subscript braces of our own wording apart from the characters of a name. */
const plain = (text: string) => tidy(text).replaceAll("{", "(").replaceAll("}", ")");

/** Names in the register sometimes hold line breaks and runs of spaces. The words stay as they are. */
const tidy = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();

const tonnes = (value: number) => `${value > 0 && value < 1 ? "under 1" : formatTonnes(value)}\u00a0t`;

function list(items: string[], last = "and"): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${last} ${items[items.length - 1]}`;
}

/** The quality checks an estimate can fail (METHODS.md 4), in plain words. */
const GATE: Record<string, string> = {
  too_few_days: "fewer than 40 usable days",
  poor_fit: "the curve does not fit the data well",
  source_offset: "the plume does not start at the site",
  lifetime_out_of_range: "the plume fades at a rate outside the range we accept",
  low_signal_to_noise: "the signal is too close to the noise",
};

const FLAG: Record<string, string> = {
  coast: "the coast is close",
  terrain: "the ground is uneven",
};

const GRADE: Record<Grade, string> = {
  A: "no flags and at least 80 clear days",
  B: "one flag, or 40 to 79 clear days",
  C: "a cluster, or two or more flags",
};

function gradeText(grade: Grade, finding: Finding, detail: FindingDetail | null): string {
  const flags = (detail?.comparison?.flags ?? []).map((f) => FLAG[f] ?? f);
  if (finding.cluster) flags.unshift("several sources are seen as one");
  const why = flags.length > 0 ? list(flags) : GRADE[grade];
  return `Grade ${grade} on a scale from A to C: ${why}.`;
}

/** The exact reason a site has no satellite number, from the published data and nothing else. */
export function noEstimateReason(
  detail: RegisterDetail,
  finding: Finding | null,
  findingDetail: FindingDetail | null,
): string {
  const year = finding?.period.label;
  if (finding?.verdict === "inconclusive") {
    const period = findingDetail?.comparison?.periods.find((p) => String(p.year) === year);
    const failed = (period?.gates_failed ?? []).map((g) => GATE[g] ?? g);
    const why = failed.length > 0 ? `, because ${list(failed)}` : "";
    return `Orbyt ran the method for ${year} and the result did not pass its quality checks${why}. A result that fails is never shown as a number.`;
  }
  if (finding?.verdict === "unpaired") {
    return "The register has no value for the same year, so there is nothing to compare.";
  }
  const near = detail.surroundings;
  switch (detail.no_check) {
    case "part_of_tested":
      return `This site sits inside the area Orbyt studied around ${plain(detail.part_of?.name ?? "another site")}. The satellite sees that area as one source, so this site has no number of its own.`;
    case "no_recent_nox": {
      const last = detail.nox.at(-1);
      return last
        ? `The latest NO{x} value in the register is from ${last[0]}, and the satellite data used here starts in July 2022. No year can be compared.`
        : "The register holds no NO{x} value for this site, so there is nothing to compare.";
    }
    case "no_location":
      return "The register gives no location for this site, so the satellite data cannot be matched to it.";
    case "too_small":
      return near
        ? `All NO{x} reported within ${near.footprint_km} km adds up to ${tonnes(near.footprint_t)} for ${near.year}. Below about ${tonnes(near.min_reliable_t)} a year the plume is too faint for this method to measure reliably.`
        : "The reported NO{x} is below what this method can measure reliably.";
    case "near_others": {
      const parts: string[] = [];
      if (near && near.n_others > 0) {
        parts.push(
          `${near.n_others} other reporting ${near.n_others === 1 ? "site" : "sites"} within ${near.footprint_km} km (${tonnes(near.others_t)} for ${near.year})`,
        );
      }
      if (near?.neighbour) {
        parts.push(
          `${plain(near.neighbour.name)}, ${Math.round(near.neighbour.distance_km)} km away (${tonnes(near.neighbour.reported_t)})`,
        );
      }
      return `Other large NO{x} sources are too close to tell their plumes apart${parts.length > 0 ? `: ${list(parts)}` : ""}.`;
    }
    // Every 2024 footprint big enough went through the isolation checks and the ones that passed
    // were all run (docs/decisions.md, M5.1). One with no other register source nearby and no
    // estimate can only have failed the city or the hotspot check. Sites without a 2024 value
    // were not in that run.
    case "not_tested":
      return detail.nox.at(-1)?.[0] === 2024
        ? "No estimate was made, because this site did not pass Orbyt's check on nearby pollution: a large city or another NO{2} hotspot is close enough to blur its plume."
        : "No estimate was made: the site has no 2024 value in the register, and the 2024 values decided which sites were tested.";
  }
}

/** "62% lower than in 2007", from the reported series alone. */
function change(series: Point[]): string | null {
  const first = series[0];
  const last = series.at(-1);
  if (!first || !last || first === last || first[1] <= 0 || last[1] <= 0) return null;
  const percent = Math.round((last[1] / first[1] - 1) * 100);
  if (Math.abs(percent) < 1) return `about the same as in ${first[0]}`;
  if (percent >= 200) return `${formatRatio(last[1] / first[1])} the ${first[0]} figure`;
  return `${Math.abs(percent)}% ${percent < 0 ? "lower" : "higher"} than in ${first[0]}`;
}

function meaning(input: ReportInput): string {
  const { finding, detail } = input;
  const observed = finding?.observed;
  if (finding && observed) {
    const n = finding.claimed?.n_facilities ?? 1;
    const reported = finding.claimed
      ? n > 1
        ? `The ${n} reporting sites of this group, ${CHAINED}, reported ${tonnes(finding.claimed.value)} of NO{x} for ${finding.period.label}.`
        : `The site reported ${tonnes(finding.claimed.value)} of NO{x} for ${finding.period.label}.`
      : `Nothing was reported for ${finding.period.label}.`;
    const estimate = `The satellite-based estimate for the area is ${tonnes(observed.value)} (95% interval ${formatTonnes(observed.lo)} to ${formatTonnes(observed.hi)}${observed.interval_basis === "sampling" ? ", sampling noise only" : ""}).`;
    const reading: Record<Verdict, string> = {
      consistent:
        "With the method's own uncertainty added, the two are consistent.",
      higher:
        "The gap is larger than the method's known uncertainty. Sources that do not report, midday sampling or an error in the method could explain it.",
      lower:
        "The gap is larger than the method's known uncertainty. Midday sampling or an error in the method could explain it.",
      inconclusive: "The result is not clear enough to compare the two.",
      unpaired: "There is no reported figure to set it against.",
    };
    return `${reported} ${estimate} ${finding.verdict ? reading[finding.verdict] : ""}`.trim();
  }

  const latest = detail.nox.at(-1);
  if (!latest) {
    return "This page shows what the site reported and nothing more. A missing NO{x} value does not mean zero: sites only have to report a gas above a set amount.";
  }
  // No trend from a figure this page has just said may be a slip.
  const doubted = new Set(detail.unusual?.nox ?? []);
  const ends = [detail.nox[0][0], latest[0]];
  const moved = ends.some((year) => doubted.has(year)) ? null : change(detail.nox as Point[]);
  const trend = moved ? `The NO{x} the site reported for ${latest[0]} is ${moved}. ` : "";
  return finding?.verdict === "inconclusive"
    ? `${trend}The satellite result is inconclusive, so it neither supports nor questions the reported figure.`
    : `${trend}Without a satellite estimate, Orbyt has no independent check of the reported figure and says nothing about whether it is right.`;
}

function unusualNote(years: number[] | null | undefined, latest: Point | undefined): string[] {
  if (!latest || !years?.includes(latest[0])) return [];
  return ["This value stands out. It may be real or a slip in the register, and is shown as filed."];
}

function gas(series: Point[], unusual: number[] | null | undefined): ReportedGas {
  const latest = series.at(-1);
  return {
    latest: latest ? { year: latest[0], tonnes: latest[1] } : null,
    series,
    notes: unusualNote(unusual, latest),
  };
}

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

function isoDay(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function buildReport(input: ReportInput): ReportModel {
  const { site, detail, finding, findingDetail, now } = input;
  const title = tidy(site.name);
  const registerName = tidy(detail.register_name);
  const observed = finding?.observed ?? null;

  const nox = gas(detail.nox as Point[], detail.unusual?.nox);
  // The two CO2 figures of the register are never mixed. The total is shown where there is one.
  const total = detail.co2 as Point[];
  const exclBiomass = detail.co2_excl_biomass as Point[];
  const onlyExcl = total.length === 0 && exclBiomass.length > 0;
  const co2 = onlyExcl
    ? gas(exclBiomass, detail.unusual?.co2_excl_biomass)
    : gas(total, detail.unusual?.co2);
  const lastExcl = exclBiomass.at(-1);
  if (!onlyExcl && lastExcl) {
    const odd = detail.unusual?.co2_excl_biomass?.includes(lastExcl[0]) ? " It stands out, and may be real or a slip." : "";
    co2.notes.push(`Excluding biomass, a separate figure in the register: ${tonnes(lastExcl[1])} for ${lastExcl[0]}.${odd}`);
  }

  const satellite: Satellite =
    finding && observed
      ? {
          kind: "estimate",
          year: Number(finding.period.label),
          value: observed.value,
          interval: `95% interval ${formatTonnes(observed.lo)} to ${formatTonnes(observed.hi)} t`,
          basis: `${observed.interval_basis === "sampling" ? "Sampling noise only. " : ""}${observed.n_days ? `${observed.n_days} clear days. ` : ""}${(finding.claimed?.n_facilities ?? 1) > 1 ? `Covers ${finding.claimed?.n_facilities} sites, ${CHAINED}.` : "Compared with everything reported within 20 km."}`,
          verdict: finding.verdict,
          verdictLabel: finding.verdict ? VERDICT_LABEL[finding.verdict] : null,
          ratio: finding.ratio
            ? `${formatRatio(finding.ratio.value)} the reported figure (${formatOneDecimal(finding.ratio.lo)} to ${formatOneDecimal(finding.ratio.hi)} with the method's own uncertainty added).`
            : null,
          grade: finding.grade ? gradeText(finding.grade, finding, findingDetail) : null,
        }
      : {
          kind: "none",
          verdictLabel: finding?.verdict === "inconclusive" ? VERDICT_LABEL.inconclusive : null,
          reason: noEstimateReason(detail, finding, findingDetail),
        };

  const satellitePoints: SatellitePoint[] = observed
    ? (findingDetail?.comparison?.periods ?? []).flatMap((p) =>
        p.observed
          ? [{ year: p.year, value: p.observed.value, lo: p.observed.lo, hi: p.observed.hi }]
          : [],
      )
    : [];

  const tested = finding?.verdict != null;
  const slug = shareSlug({ id: site.id, name: title, display_name: null });

  return {
    title,
    registerName: registerName.toLowerCase() !== title.toLowerCase() ? registerName : null,
    place: [site.city && tidy(site.city), countryName(site.country)].filter(Boolean).join(", "),
    sector: site.sector ?? "Sector not given in the register",
    registerId: detail.register_id,
    country: site.country,
    position: site.lat !== null && site.lon !== null ? { lat: site.lat, lon: site.lon } : null,
    firstYear: FIRST_YEAR,
    lastYear: input.lastYear,
    nox,
    co2: {
      ...co2,
      label: onlyExcl ? "CO{2} excluding biomass, to air" : "Carbon dioxide (CO{2}) to air",
      notes: co2.latest ? [CO2_NOTE.replace("CO2", "CO{2}"), ...co2.notes] : [],
    },
    satellite,
    satellitePoints,
    meaning: meaning(input),
    measured: [
      "Reported: the site's operator sends one total per calendar year to the EU register. The public files do not say whether a value was measured, calculated or estimated.",
      `Satellite${tested ? "" : ", where a site can be tested"}: Sentinel-5P passes at about 13:30 local solar time. Clear, windy days are turned to one direction and averaged. A curve fitted to the NO{2} plume gives the NO{x} emission.`,
    ],
    limits: [
      "A year with no value does not mean zero. Sites report a gas only above a set amount, and some reports are missing.",
      "An estimate comes from clear, windy middays, not the whole year, and includes other sources close to the site. The method's own error adds more than the interval shows: the full 95% range is about 2.2 times either way.",
      "This page says nothing about permits or compliance.",
    ],
    sources: [
      `Reported emissions: European Environment Agency, ${input.source.replace(/^EEA /, "")} (${REGISTER_URL})`,
      ...(tested ? [`Satellite NO{2}: ${NO2_ATTRIBUTION}`, `Wind: ${ERA5_ATTRIBUTION}`] : []),
      "Map: Natural Earth",
    ],
    version: `Data version ${input.dataVersion}, method version ${input.methodVersion}`,
    generated: longDate.format(now),
    link: `${SITE_URL}${sitePath({ id: site.id, name: site.name })}`,
    standing: STANDING_LINE,
    fileName: `orbyt-site-report-${slug}-${isoDay(now)}.pdf`,
  };
}
