import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { useFindings } from "../data/findings";
import { useEarthScene, type EarthPoint, type EarthScene } from "../earth/scene";
import { cityName, countryName, formatTonnes } from "../data/format";
import type { Verdict } from "../data/types";
import { VERDICT_LABEL } from "../panels/VerdictBlock";
import { loadRegisterIndex, sitePath } from "../data/register";
import type { Register, RegisterSite } from "../data/register";
import { SiteFooter } from "../app/SiteFooter";
import { go, useRoute } from "../app/route";
import { touring } from "../tour/tour";
import { Co2, Co2Note, Nox } from "./gas";
import { NotFound } from "./NotFound";
import { buildIndex, search, type MatchKind } from "./search";
import { SiteLink } from "./SiteLink";

// The search page. One field, and under it what it found. The register lookup (130 KB) follows once
// the page is up, or with the first letter for a visitor who has asked their browser to save data.

const FIRST_SHOWN = 12;
/** Real entries: a company name on many sites, a city, a country and one with a satellite check. */
const EXAMPLES = [
  { name: "Holcim", what: "company" },
  { name: "Rotterdam", what: "city" },
  { name: "Ireland", what: "country" },
  { name: "Atherinolakkos", what: "checked by satellite" },
];

type Load = { status: "idle" | "loading" | "error" } | { status: "ready"; data: Register };

/** Longer than any name in the register. A pasted page would otherwise end up in the address. */
const MAX_QUERY = 100;

const readQuery = () => (new URLSearchParams(window.location.search).get("q") ?? "").slice(0, MAX_QUERY);

/** What a group of results has in common. A shared word in a name is said to be just that. */
function groupTitle(kind: MatchKind, query: string, sites: RegisterSite[], close: boolean): string {
  const count = `${formatTonnes(sites.length)} ${sites.length === 1 ? "site" : "sites"}`;
  if (close) return `${count} close to \u201c${query}\u201d in ${kind === "name" ? "the name" : "the name or place"}`;
  if (kind === "country") return `${count} in ${countryName(sites[0].country)}`;
  if (kind === "city") return `${count} in places called \u201c${query}\u201d`;
  if (kind === "name") return `${count} with \u201c${query}\u201d in the name`;
  return `${count} matching \u201c${query}\u201d by name and place`;
}

export function CheckPage() {
  const [query, setQuery] = useState(readQuery);
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [active, setActive] = useState(-1);
  const [hovered, setHovered] = useState<string | null>(null);
  // A finger in the field brings the keyboard up, which covers half the screen.
  const [typing, setTyping] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [byAmount, setByAmount] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const wanted = useRef(false);
  const fetchIndex = useCallback(() => {
    if (wanted.current) return;
    wanted.current = true;
    setLoad({ status: "loading" });
    loadRegisterIndex()
      .then((data) => setLoad({ status: "ready", data }))
      .catch(() => {
        wanted.current = false;
        setLoad({ status: "error" });
      });
  }, []);

  // With a mouse the cursor starts in the field. On a phone that would throw the keyboard up
  // over the page before anything has been read. A link with a search in it loads either way.
  useEffect(() => {
    if (!touring() && window.matchMedia("(hover: hover) and (pointer: fine)").matches) input.current?.focus();
    // The sites on the Earth are the page's picture, so their list follows once the page is up.
    const thrifty = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (readQuery()) fetchIndex();
    if (thrifty) return;
    const timer = window.setTimeout(fetchIndex, 400);
    return () => window.clearTimeout(timer);
  }, [fetchIndex]);

  // The address keeps the search, so it can be shared and Back returns to it.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = query.trim();
      const href = q ? `/check?${new URLSearchParams({ q })}` : "/check";
      if (window.location.pathname.replace(/\/+$/, "") === "/check") window.history.replaceState(null, "", href);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  // The header's own link to this page, or Back and Forward between two searches: the page stays
  // and only the address changes, so the field follows it.
  const route = useRoute();
  const opened = useRef(route);
  useEffect(() => {
    if (opened.current === route) return;
    opened.current = route;
    setQuery(readQuery());
    setShowAll(false);
    setActive(-1);
  }, [route]);

  const register = load.status === "ready" ? load.data : null;
  const index = useMemo(() => (register ? buildIndex(register) : null), [register]);
  // The field always keeps up with the typing. The search follows as fast as the device allows.
  const settled = useDeferredValue(query);
  const result = useMemo(() => {
    const found = index ? search(index, settled) : null;
    // By amount only when the visitor asks for it. Sites with no NOx figure go last.
    if (found && byAmount) for (const g of found.groups) g.sites.sort((a, b) => (b.nox_t ?? -1) - (a.nox_t ?? -1));
    return found;
  }, [index, settled, byAmount]);

  // Sites with a published result of the satellite check say so in the list.
  const findings = useFindings();
  const verdicts = useMemo(() => {
    const list = findings.status === "ready" ? findings.data.findings : [];
    return new Map<string, Verdict>(list.flatMap((f) => (f.verdict ? [[f.subject.id, f.verdict] as const] : [])));
  }, [findings]);
  const flat = useMemo(() => result?.groups.flatMap((g) => g.sites) ?? [], [result]);
  const lit = useMemo(
    () => (result && result.tokens.length > 0 ? new Set(flat.map((s) => s.id)) : null),
    [result, flat],
  );

  // Every site of the register as a point on the Earth. Together they draw Europe. The points are
  // all one size: this is where the reports come from, and says nothing about how much. A search
  // lights the ones it found, and the Earth comes closer to them.
  const map = useMemo(() => {
    if (!register) return { points: [], frame: null };
    const points: EarthPoint[] = [];
    const frame: EarthPoint[] = [];
    for (const { id, lat, lon } of register.sites) {
      if (lat === null || lon === null) continue;
      const found = lit?.has(id) ?? false;
      const point: EarthPoint = { id, lat, lon, kind: found ? "lit" : "site" };
      points.push(point);
      if (found) frame.push(point);
    }
    return { points, frame: frame.length > 0 ? frame : null };
  }, [register, lit]);
  const pointedAt = hovered ?? (active >= 0 ? (flat[active]?.id ?? null) : null);
  useEarthScene(
    useMemo<EarthScene>(
      () => ({
        layout: "map",
        lon: 9,
        lat: 50,
        lights: 0.15,
        points: map.points,
        frame: map.frame,
        marked: pointedAt ? (map.points.find((p) => p.id === pointedAt) ?? null) : null,
      }),
      [map, pointedAt],
    ),
  );
  const placed = useMemo(() => register?.sites.filter((s) => s.lat !== null).length ?? 0, [register]);
  const limit = showAll ? flat.length : FIRST_SHOWN;
  const shown = Math.min(limit, flat.length);
  const searching = query.trim().length >= 2;

  const change = (text: string) => {
    setQuery(text);
    setActive(-1);
    setHovered(null);
    setShowAll(false);
    fetchIndex();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && shown > 0) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (a === -1 && step === -1 ? shown - 1 : (a + step + shown) % shown));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = active >= 0 ? flat[active] : flat.length === 1 ? flat[0] : null;
      if (chosen) go(sitePath(chosen));
      else if (window.matchMedia("(pointer: coarse)").matches) input.current?.blur(); // put the keyboard away
    } else if (e.key === "Escape" && query) {
      e.preventDefault();
      change("");
    }
  };

  const optionId = (i: number) => `${listId}-${i}`;
  useEffect(() => {
    if (active >= 0) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
    // optionId only depends on listId, which never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const status =
    !searching || load.status === "idle"
      ? ""
      : load.status === "loading"
        ? "Loading the register"
        : load.status === "error"
          ? ""
          : result && result.total === 0
            ? "No site found"
            : `${result?.total ?? 0} ${result?.total === 1 ? "site" : "sites"} found`;

  let row = 0; // counts across the groups, so the arrow keys walk one list
  return (
    <article className="page check-page" data-searching={searching || typing}>
      <div className="check-layout">
        <div className="check-main">
          <h1 className="check-title">Check a company</h1>
          <p className="check-intro">
            Type a name to see how much NO<sub>x</sub> and CO<sub>2</sub> its industrial sites reported, and the
            satellite check where there is one. It covers 30 European countries, without the UK and Norway.
          </p>

          <form role="search" className="check-form" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor={`${listId}-input`} className="check-label">
              Company, site, city or country
            </label>
            <div className="check-box">
              <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
                <circle cx="9.5" cy="9.5" r="6" />
                <path d="M14 14l5 5" />
              </svg>
              <input
                ref={input}
                id={`${listId}-input`}
                className="field check-input"
                type="text"
                maxLength={MAX_QUERY}
                inputMode="search"
                enterKeyHint="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={shown > 0}
                aria-controls={listId}
                aria-activedescendant={active >= 0 ? optionId(active) : undefined}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                value={query}
                onFocus={() => {
                  fetchIndex();
                  setTyping(window.matchMedia("(pointer: coarse)").matches);
                }}
                onBlur={() => setTyping(false)}
                onChange={(e) => change(e.target.value)}
                onKeyDown={onKeyDown}
              />
              {query && (
                <button
                  type="button"
                  className="icon-button check-clear"
                  aria-label="Clear the search"
                  onClick={() => {
                    change("");
                    input.current?.focus();
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M3 3l10 10M13 3L3 13" />
                  </svg>
                </button>
              )}
            </div>
          </form>
          <p className="sr-only" role="status">
            {status}
          </p>

          {!searching && (
            <div className="check-examples">
              <p id={`${listId}-try`}>Try one of these</p>
              <ul aria-labelledby={`${listId}-try`}>
                {EXAMPLES.map(({ name, what }) => (
                  <li key={name}>
                    <button type="button" onClick={() => change(name)}>
                      {name} <span className="text-[14px] text-text-2">{what}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!searching && (
            <section className="check-what" aria-labelledby={`${listId}-what`}>
              <h2 id={`${listId}-what`}>What you get for a site</h2>
              <dl>
                <div>
                  <dt>Its own figures</dt>
                  <dd>
                    The <Nox /> (nitrogen oxides, from burning fuel) and <Co2 /> it reported to the EU register,
                    year by year since 2007.
                  </dd>
                </div>
                <div>
                  <dt>A satellite check</dt>
                  <dd>
                    For <Nox /> only{verdicts.size > 0 && <>, and for {verdicts.size} sites so far</>}. Most are too
                    small for a satellite to check, and the page says why.
                  </dd>
                </div>
                <div>
                  <dt>A link to share</dt>
                  <dd>Each site has its own page, with its source and a way to report a mistake.</dd>
                </div>
              </dl>
            </section>
          )}

          {searching && load.status === "loading" && (
            <div className="check-loading" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton-block" />
              ))}
            </div>
          )}
          {load.status === "error" && (
            <div className="notice check-notice" role="alert">
              <p className="notice-title">The list of sites did not load</p>
              <p>Check your connection, then try again.</p>
              <button type="button" className="button-secondary" onClick={fetchIndex}>
                Try again
              </button>
            </div>
          )}

          {result && result.close && (
            <p className="check-close">
              Nothing is spelled exactly like &ldquo;{query.trim()}&rdquo;. These are close.
            </p>
          )}
          {flat.length > 1 && (
            <div role="group" aria-label="Order of the list" className="check-order">
              <span>Order</span>
              <button type="button" className="text-button" aria-pressed={!byAmount} onClick={() => setByAmount(false)}>
                Best match, then name
              </button>
              <button type="button" className="text-button" aria-pressed={byAmount} onClick={() => setByAmount(true)}>
                Largest reported <Nox />
              </button>
            </div>
          )}
          <div id={listId} role="listbox" aria-label="Sites found" className="check-results">
            {result?.groups.map((g) => {
              const from = row;
              row += g.sites.length;
              const visible = g.sites.slice(0, Math.max(0, shown - from));
              if (visible.length === 0) return null;
              const title = groupTitle(g.kind, settled.trim(), g.sites, result.close);
              return (
                <div key={g.kind} role="group" aria-label={title} className="check-group">
                  <div className="check-group-head" role="presentation">
                    <p className="check-group-title">{title}</p>
                    {g.kind !== "city" && g.kind !== "country" && g.sites.length > 1 && (
                      <p className="check-group-note">
                        Found by matching the words in site names. This is not an official list of who
                        owns what, and a company can have sites under other names.
                      </p>
                    )}
                  </div>
                  {visible.map((site, i) => {
                    const at = from + i;
                    const verdict = site.ph_id ? verdicts.get(site.ph_id) : undefined;
                    const twin = register?.same_name[site.id];
                    const former = register?.other_names[site.id]?.[0];
                    return (
                      <SiteLink
                        key={site.id}
                        id={optionId(at)}
                        role="option"
                        aria-selected={at === active}
                        tabIndex={-1}
                        href={sitePath(site)}
                        className="check-row"
                        onPointerEnter={() => setHovered(site.id)}
                        onPointerLeave={() => setHovered(null)}
                      >
                        <span className="check-row-name">{site.name}</span>
                        <span className="check-row-place">
                          {[cityName(site.city), countryName(site.country)].filter(Boolean).join(", ")}
                          {twin && <span className="check-row-former">Register ID {twin}</span>}
                          {verdict && (
                            <span className="check-row-verdict">Satellite check: {VERDICT_LABEL[verdict]}</span>
                          )}
                          {former && <span className="check-row-former">In the register: {former}</span>}
                        </span>
                        <span className="check-row-values">
                          <Value gas="NOx" tonnes={site.nox_t} year={site.year_nox} doubt={register?.unusual[site.id]?.includes("nox")} />
                          <Value gas="CO2" tonnes={site.co2_t} year={site.year_co2} doubt={register?.unusual[site.id]?.includes("co2")} />
                        </span>
                      </SiteLink>
                    );
                  })}
                </div>
              );
            })}
          </div>
          {flat.length > shown && (
            <button type="button" className="button-secondary check-more" onClick={() => setShowAll(true)}>
              Show all {formatTonnes(flat.length)} sites
            </button>
          )}
          {shown > 0 && (
            <p className="check-foot">
              Tonnes a year, the latest each site reported. <Co2 />: <Co2Note />
            </p>
          )}

          {result && result.total === 0 && settled.trim().length >= 2 && <NotFound query={settled.trim()} />}
          <SiteFooter />
        </div>

        <figure className="check-figure">
          {register && (
            <figcaption>
              {lit && searching
                ? `${formatTonnes(flat.length)} of ${formatTonnes(register.sites.length)} sites lit`
                : `${formatTonnes(placed)} of the ${formatTonnes(register.sites.length)} sites you can look up. The register gives no coordinates for the others.`}
            </figcaption>
          )}
        </figure>
      </div>
    </article>
  );
}

interface ValueProps {
  gas: "NOx" | "CO2";
  tonnes: number | null;
  year: number | null;
  /** The figure stands out and may be a slip in the register. The site's page explains. */
  doubt?: boolean;
}

function Value({ gas, tonnes, year, doubt = false }: ValueProps) {
  return (
    <span className="check-value">
      <span className="check-value-gas">
        {gas === "NOx" ? <Nox /> : <Co2 />}
        {year !== null && ` ${year}`}
      </span>{" "}
      {tonnes === null ? (
        <span className="check-value-none">not reported</span>
      ) : (
        <span className="check-value-number">{tonnesText(tonnes)} t</span>
      )}
      {doubt && <span className="check-value-doubt">may be a register slip</span>}
    </span>
  );
}

/** Whole tonnes, except under one tonne, where rounding to 0 would read as a reported zero. */
export function tonnesText(tonnes: number): string {
  return tonnes > 0 && tonnes < 1 ? "under 1" : formatTonnes(tonnes);
}
