import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { MouseEvent, ReactNode } from "react";

import { useFindings } from "../data/findings";
import { cityName, compassWord, countryName, formatTonnes } from "../data/format";
import { CO2_NOTE, loadRegisterIndex, sitePath, type Register, type RegisterSite } from "../data/register";
import { hrefOf, readAddress, type NearAddress } from "./address";
import { distanceKm } from "./geo";
import { locate, LOCATE_FAILURE, type DevicePosition, type LocateFailure } from "./locate";
import "./near.css";
import { RADII_KM, sitesNear, withheldSites, type Gas, type NearbySite } from "./nearby";
import { findBySlug, loadTowns, loadVillages, placeSlug, type Place } from "./places";
import { Scope } from "./Scope";
import { placeLine, TownSearch } from "./TownSearch";

const FIRST_ROWS = 10;
const FAR_OFF_KM = 500; // beyond this the visitor is outside the register's area altogether

// Countries whose last year in the EEA register (v16) is too old for the site list, which starts
// in 2022. Their towns are in the search, so the page can say why nothing is listed there.
const LAST_REPORTED: Record<string, number> = { GB: 2019, NO: 2017 };

const EXAMPLES = [
  { name: "Dublin", town: "dublin-ie-dublin-city" },
  { name: "Rotterdam", town: "rotterdam-nl-south-holland" },
  { name: "Katowice", town: "katowice-pl-silesia" },
];

type Loaded<T> = { status: "loading" } | { status: "error" } | { status: "ready"; data: T };

function GasName({ gas }: { gas: Gas }) {
  return gas === "nox" ? (
    <>
      NO<sub>x</sub>
    </>
  ) : (
    <>
      CO<sub>2</sub>
    </>
  );
}

function amount(tonnes: number): string {
  return tonnes > 0 && tonnes < 0.5 ? "Under 1 t" : `${formatTonnes(tonnes)} t`;
}

function away(km: number, bearing: number): string {
  return km < 1 ? "Under 1 km away" : `${Math.round(km)} km ${compassWord(bearing)}`;
}

function listText(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** "the Netherlands", "the United Kingdom", but "Ireland". */
const inText = (iso2: string) => (iso2 === "GB" || iso2 === "NL" ? `the ${countryName(iso2)}` : countryName(iso2));

interface ChoiceProps<T extends string | number> {
  legend: string;
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}

function Choice<T extends string | number>({ legend, options, value, onChange }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="near-choice">
      <legend>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface RowProps {
  near: NearbySite;
  most: number;
  homeCountry: string | null;
  checked: boolean;
  active: boolean;
  onActive: (id: string | null) => void;
}

function Row({ near, most, homeCountry, checked, active, onActive }: RowProps) {
  const { site } = near;
  const where = [cityName(site.city), site.country === homeCountry ? null : countryName(site.country)].filter(Boolean).join(", ");
  return (
    <li
      data-active={active}
      onPointerEnter={() => onActive(site.id)}
      onPointerLeave={() => onActive(null)}
      onFocus={() => onActive(site.id)}
      onBlur={() => onActive(null)}
    >
      <div>
        <a className="near-site" href={sitePath(site)}>
          {site.name}
        </a>
        <p>{where}</p>
        {site.sector && <p>{site.sector}</p>}
        {checked && (
          <p className="near-check">
            Has a NO<sub>x</sub> satellite check
          </p>
        )}
      </div>
      <div className="near-figures">
        <p className="near-amount">{amount(near.tonnes)}</p>
        <p>reported for {near.year}</p>
        <p className="near-away">{away(near.km, near.bearing)}</p>
      </div>
      <div className="near-bar" aria-hidden="true">
        <span style={{ width: `${Math.max((near.tonnes / most) * 100, 0.4)}%` }} />
      </div>
    </li>
  );
}

interface Origin {
  lat: number;
  lon: number;
  /** How the page names the place in a sentence: "Cork", or "your location". */
  name: string;
  country: string | null;
}

interface ResultsProps {
  register: Register;
  origin: Origin;
  address: NearAddress;
  places: readonly Place[];
  hasCheck: (site: RegisterSite) => boolean;
  /** False until the findings have loaded, so "none has a check" is never said by mistake. */
  checksKnown: boolean;
  onRadius: (radius: NearAddress["radius"]) => void;
}

function Results({ register, origin, address, places, hasCheck, checksKnown, onRadius }: ResultsProps) {
  const { radius, gas } = address;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [origin, radius, gas]);

  const { current, earlier, nearest } = useMemo(
    () => sitesNear(register.sites, origin, radius, gas),
    [register, origin, radius, gas],
  );

  // The countries the circle reaches, read from the towns inside it.
  const countries = useMemo(() => {
    const found = new Set<string>(current.map((s) => s.site.country));
    if (origin.country) found.add(origin.country);
    for (const p of places) if (!found.has(p.country) && distanceKm(origin, p) <= radius) found.add(p.country);
    return found;
  }, [places, origin, radius, current]);
  const listed = useMemo(() => new Set(register.sites.map((s) => s.country)), [register]);
  const missing = [...countries].filter((c) => !listed.has(c));
  const withheld = useMemo(() => withheldSites(register.sites, countries, gas), [register, countries, gas]);

  const named = withheld.filter((s) => !/^confidential/i.test(s.name));
  const checks = current.filter((s) => hasCheck(s.site)).length;
  // A country with no list at all is a different thing from an empty circle.
  const unlisted = current.length === 0 && origin.country !== null && missing.includes(origin.country);

  const wider = RADII_KM.find((r) => r > radius);
  const shown = all ? current : current.slice(0, FIRST_ROWS);
  const row = (near: NearbySite, most: number) => (
    <Row
      key={near.site.id}
      near={near}
      most={most}
      homeCountry={origin.country}
      checked={hasCheck(near.site)}
      active={activeId === near.site.id}
      onActive={setActiveId}
    />
  );
  const most = Math.max(...current.map((s) => s.tonnes), 1);
  const gasName = <GasName gas={gas} />;

  return (
    <div className="near-results">
      <div className="near-map">
        <Scope
          origin={origin}
          originName={origin.name}
          radius={radius}
          sites={current}
          places={places}
          hasCheck={hasCheck}
          activeId={activeId}
          onActive={setActiveId}
        />
        <ul className="near-key">
          <li data-mark="site">
            <span>Site, larger for more {gasName}</span>
          </li>
          {checks > 0 && (
            <li data-mark="check">
              <span>
                Has a NO<sub>x</sub> satellite check
              </span>
            </li>
          )}
          <li data-mark="town">
            <span>Town</span>
          </li>
        </ul>
      </div>

      <section className="near-list" aria-labelledby="near-count">
        <h2 id="near-count" aria-live="polite">
          {unlisted ? (
            `No list of sites for ${origin.name}`
          ) : (
            <>
              {current.length === 0 ? "No site" : current.length === 1 ? "1 site" : `${current.length} sites`} within {radius} km of{" "}
              {origin.name} reported {gasName}
            </>
          )}
        </h2>

        {missing.map((c) => (
          <p key={c} className="near-missing">
            Sites in {inText(c)} are not listed.{" "}
            {LAST_REPORTED[c]
              ? `The country's last reports in the European register are for ${LAST_REPORTED[c]}, too old to show here.`
              : "The European register has no recent reports from there."}
          </p>
        ))}

        {current.length > 0 ? (
          <>
            <p className="near-lead">
              Yearly totals that large industrial sites reported, largest first. This is not a measure of the air
              where you live.
            </p>
            {gas === "co2" ? (
              <p className="near-lead">{CO2_NOTE}</p>
            ) : (
              <p className="near-lead" hidden={!checksKnown}>
                {checks === 0
                  ? "None of these has a satellite check."
                  : `${checks} of these ${checks === 1 ? "has" : "have"} a satellite check, marked in amber.`}
              </p>
            )}
            <ol className="near-rows">{shown.map((s) => row(s, most))}</ol>
            {current.length > shown.length && (
              <button type="button" className="button-secondary" onClick={() => setAll(true)}>
                Show all {current.length} sites
              </button>
            )}
          </>
        ) : unlisted ? (
          <div className="notice">
            <p>
              This says nothing about what is released around {origin.name}. The sites in {inText(origin.country ?? "")}{" "}
              are missing from our list, and no site from a neighbouring country is within {radius} km.
            </p>
          </div>
        ) : origin.country !== null || (nearest && nearest.km <= FAR_OFF_KM) ? (
          <div className="notice">
            <p>
              That does not mean nothing is released here. Smaller sites do not have to report, and neither do
              traffic or homes.
            </p>
            {nearest && nearest.km <= FAR_OFF_KM && (
              <p>
                The nearest site on the list is{" "}
                <a className="page-link" href={sitePath(nearest.site)}>
                  {nearest.site.name}
                </a>
                , {away(nearest.km, nearest.bearing)}
                {nearest.site.country !== origin.country && ` in ${inText(nearest.site.country)}`}.
              </p>
            )}
            {wider && (
              <button type="button" className="button-secondary" onClick={() => onRadius(wider)}>
                Look within {wider} km
              </button>
            )}
          </div>
        ) : (
          <div className="notice">
            <p>
              The list covers {listed.size} European countries, and none of their sites are near {origin.name}. Type a
              European town to see how it works.
            </p>
          </div>
        )}

        {earlier.length > 0 && (
          <details className="near-earlier">
            <summary>
              {earlier.length === 1 ? "1 site" : `${earlier.length} sites`} last reported {gasName} in an earlier year
            </summary>
            <p>
              They have no report for their country&apos;s latest year. A site may have closed, dropped under the
              reporting threshold, or not reported. A missing report does not mean zero.
            </p>
            <ol className="near-rows">{earlier.map((s) => row(s, Math.max(most, earlier[0].tonnes)))}</ol>
          </details>
        )}

        {withheld.length > 0 && (
          <p className="near-lead">
            {withheld.length === 1 ? "1 site" : `${withheld.length} sites`} in{" "}
            {listText([...new Set(withheld.map((s) => s.country))].map(inText))} reported {gasName} but the register
            withholds the location, so we cannot say how far away {withheld.length === 1 ? "it is" : "they are"}.
            {named.length > 0 && " Named in the register: "}
            {named.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ", "}
                <a className="page-link" href={sitePath(s)}>
                  {s.name}
                </a>
              </span>
            ))}
            {named.length > 0 && "."}
          </p>
        )}
      </section>
    </div>
  );
}

/** The /near page: the largest reported emitters around a town or around the visitor. */
export function NearBody() {
  const [address, setAddress] = useState(() => readAddress(window.location.search));
  const [town, setTown] = useState<Place | null>(null);
  const [device, setDevice] = useState<DevicePosition | null>(null);
  const [locating, setLocating] = useState(false);
  const [failure, setFailure] = useState<LocateFailure | null>(null);
  const [townError, setTownError] = useState<"unknown" | "failed" | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [register, setRegister] = useState<Loaded<Register>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const findings = useFindings();

  useEffect(() => {
    let live = true;
    setRegister({ status: "loading" });
    loadRegisterIndex().then(
      (data) => live && setRegister({ status: "ready", data }),
      () => live && setRegister({ status: "error" }),
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  // Back and Forward. A position is never in the address, so an entry without a town is the
  // empty page.
  useEffect(() => {
    const read = () => {
      setDevice(null);
      setAddress(readAddress(window.location.search));
    };
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const go = useCallback((next: NearAddress, how: "push" | "replace") => {
    const href = hrefOf(next);
    if (how === "push" && href !== window.location.pathname + window.location.search) window.history.pushState(null, "", href);
    else window.history.replaceState(null, "", href);
    setAddress(next);
  }, []);

  // The address names a town: find it, in the towns first and then in the smaller places.
  const slug = address.town;
  useEffect(() => {
    setTownError(null);
    if (!slug) {
      setTown(null);
      return;
    }
    if (town && placeSlug(town) === slug) return;
    let live = true;
    (async () => {
      const towns = await loadTowns();
      const found = findBySlug(towns, slug) ?? findBySlug(await loadVillages(), slug);
      if (!live) return;
      setTown(found);
      if (!found) setTownError("unknown");
    })().catch(() => live && setTownError("failed"));
    return () => {
      live = false;
    };
  }, [slug, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  // The specks and the town names on the scope. Without them the page still works.
  const placed = town !== null || device !== null;
  useEffect(() => {
    if (!placed) return;
    let live = true;
    (async () => {
      const towns = await loadTowns();
      if (live) setPlaces(towns);
      // The villages fill in the coasts and valleys. Not worth it to a visitor who saves data.
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      if (connection?.saveData) return;
      const villages = await loadVillages();
      if (live) setPlaces([...towns, ...villages]);
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [placed]);

  useEffect(() => {
    if (town) document.title = `Industrial sites near ${town.name} | Orbyt Earth`;
    else document.title = "What's near me | Orbyt Earth";
  }, [town]);

  const pick = (place: Place) => {
    setFailure(null);
    setDevice(null);
    setTown(place);
    go({ ...address, town: placeSlug(place) }, "push");
  };

  const useDevice = async () => {
    setFailure(null);
    setLocating(true);
    try {
      const position = await locate();
      setTown(null);
      setDevice(position);
      go({ ...address, town: null }, "push");
    } catch (why) {
      setFailure(why as LocateFailure);
    } finally {
      setLocating(false);
    }
  };

  const checked = useMemo(() => {
    const ids = new Set<string>();
    if (findings.status !== "ready") return ids;
    for (const f of findings.data.findings) if (f.observed || f.verdict) ids.add(f.subject.id);
    return ids;
  }, [findings]);
  const hasCheck = useCallback((site: RegisterSite) => site.ph_id !== null && checked.has(site.ph_id), [checked]);

  const origin = useMemo<Origin | null>(() => {
    if (device) return { lat: device.lat, lon: device.lon, name: "your location", country: null };
    if (town) return { lat: town.lat, lon: town.lon, name: town.name, country: town.country };
    return null;
  }, [device, town]);

  const openExample = (e: MouseEvent<HTMLAnchorElement>, next: string) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go({ ...address, town: next }, "push");
  };

  return (
    <>
      <p className="near-intro">Find the large industrial sites around a town, and what each one reported releasing in a year.</p>

      <div className="near-ask">
        <TownSearch town={town} onPick={pick} />
        <button type="button" className="button-secondary near-locate" onClick={useDevice} disabled={locating}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="9" r="5" />
            <path d="M9 1v3M9 14v3M1 9h3M14 9h3" />
          </svg>
          {locating ? "Finding your location" : "Use my location"}
        </button>
        <p className="near-privacy">
          Orbyt never receives your location. This page compares it with the list of sites here on your device, does not
          store it, and keeps it out of the address. Your browser may use its own service to find it.
        </p>
      </div>
      {failure && (
        <p role="alert" className="near-failure">
          {LOCATE_FAILURE[failure]}
        </p>
      )}

      {townError && (
        <div className="notice" role="alert">
          <p>
            {townError === "unknown"
              ? "This link names a town we do not have. Type its name above to find it."
              : "The list of towns did not load."}
          </p>
          {townError === "failed" && (
            <button type="button" className="button-secondary" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          )}
        </div>
      )}

      {origin && (
        <div className="near-controls">
          <Choice<Gas>
            legend="Gas"
            value={address.gas}
            onChange={(gas) => go({ ...address, gas }, "replace")}
            options={[
              { value: "nox", label: <GasName gas="nox" /> },
              { value: "co2", label: <GasName gas="co2" /> },
            ]}
          />
          <Choice
            legend="Distance"
            value={address.radius}
            onChange={(radius) => go({ ...address, radius }, "replace")}
            options={RADII_KM.map((r) => ({ value: r, label: `${r} km` }))}
          />
          <p className="near-origin">
            {town ? (
              <>
                Measured in a straight line from the centre of {town.name}, {placeLine(town)}.
              </>
            ) : (
              device && (
                <>
                  Measured in a straight line from your location
                  {device.accuracyKm >= 1 && `, which your device knows to within about ${Math.round(device.accuracyKm)} km`}.
                </>
              )
            )}
          </p>
        </div>
      )}

      {origin && register.status === "ready" && (
        <Results
          register={register.data}
          origin={origin}
          address={address}
          places={places}
          hasCheck={hasCheck}
          checksKnown={findings.status === "ready"}
          onRadius={(radius) => go({ ...address, radius }, "replace")}
        />
      )}
      {(origin || slug) && !townError && (register.status === "loading" || !origin) && register.status !== "error" && (
        <p className="text-text-3">Loading the sites.</p>
      )}
      {register.status === "error" && (
        <div className="notice" role="alert">
          <p>The list of sites did not load.</p>
          <button type="button" className="button-secondary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {!origin && !slug && (
        <div className="near-start">
          <p>Or start with one of these</p>
          <ul>
            {EXAMPLES.map((e) => (
              <li key={e.town}>
                <a className="chip" href={hrefOf({ ...address, town: e.town })} onClick={(ev) => openExample(ev, e.town)}>
                  {e.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <section className="near-limits">
        <h2>What this does not tell you</h2>
        <ul>
          <li>
            <strong>How clean your air is.</strong> These are amounts released at the site over a year. What reaches you
            depends on wind, chimney height and weather, and we do not calculate it.
          </li>
          <li>
            <strong>Everything that is released.</strong> Traffic, homes and small businesses are not in this
            list. Industrial sites only have to report above 100 t of NO<sub>x</sub> or 100,000 t of CO<sub>2</sub> a
            year.
          </li>
          <li>
            <strong>Anything about health.</strong> A site near you is not evidence of harm, and we draw no conclusion
            from it.
          </li>
        </ul>
        <p>
          The amounts come from the European Environment Agency&apos;s industrial register, as each site reported them.
          Countries report at different times, so the latest year is not the same everywhere. For local air quality, look
          up your country&apos;s official monitoring stations.
        </p>
      </section>
    </>
  );
}
