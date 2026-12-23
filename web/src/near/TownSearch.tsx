import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { countryName } from "../data/format";
import { loadTowns, loadVillages, nearestCity, searchPlaces, type Match, type Place } from "./places";

interface Props {
  /** The town on show, so the field carries its name. */
  town: Place | null;
  onPick: (place: Place) => void;
}

const VILLAGES_FROM_LETTERS = 3;

export const placeLine = (p: Place) => [p.region, countryName(p.country)].filter((t, i, all) => t && all.indexOf(t) === i).join(", ");

/** The town field: a combobox over the towns file, which loads when the field is first used. */
export function TownSearch({ town, onPick }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(town?.name ?? "");
  // The search may lag a letter behind on a slow phone. The typing never does.
  const query = useDeferredValue(text);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [wanted, setWanted] = useState(false);
  const [towns, setTowns] = useState<Place[] | null>(null);
  const [villages, setVillages] = useState<Place[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => setText(town?.name ?? ""), [town]);

  useEffect(() => {
    if (!wanted || towns) return;
    let live = true;
    loadTowns().then(
      (list) => live && setTowns(list),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [wanted, towns]);

  // If the small places fail to load, the towns still work, so nothing is said about it.
  const wantVillages = open && towns !== null && villages === null && text.trim().length >= VILLAGES_FROM_LETTERS;
  useEffect(() => {
    if (!wantVillages) return;
    let live = true;
    loadVillages().then(
      (list) => live && setVillages(list),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [wantVillages]);

  const places = useMemo(() => [...(towns ?? []), ...(villages ?? [])], [towns, villages]);
  const matches = useMemo(() => (open && towns ? searchPlaces(places, query, countryName) : []), [open, towns, places, query]);
  const longEnough = text.trim().length >= 2;
  const showList = open && matches.length > 0;
  const current = Math.min(active, matches.length - 1);

  const pick = (match: Match) => {
    setOpen(false);
    setText(match.place.name);
    onPick(match.place);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (showList && query === text) pick(matches[current]);
      else setOpen(true);
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (!showList) setOpen(true);
    else setActive((current + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
  };

  let note: string | null = null;
  if (open && longEnough && !showList) {
    if (query !== text) note = null;
    else if (failed) note = "The list of towns did not load.";
    else if (!towns || (text.trim().length >= VILLAGES_FROM_LETTERS && !villages)) note = "Looking through the towns.";
    else note = "No town by that name. Check the spelling, or try a larger town nearby.";
  }

  return (
    <div className="near-search">
      <label htmlFor={`${id}-input`}>Your town</label>
      <input
        ref={input}
        id={`${id}-input`}
        className="field"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-activedescendant={showList ? `${id}-${current}` : undefined}
        aria-describedby={`${id}-note`}
        placeholder="Type a town or village"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        value={text}
        onFocus={(e) => {
          setWanted(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setWanted(true);
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      />
      <ul id={`${id}-list`} role="listbox" aria-label="Towns" className="near-options" hidden={!showList}>
        {matches.map((m, i) => {
          const city = m.place.geonamesId === null ? null : nearestCity(m.place, places);
          return (
            <li
              key={`${m.place.name}|${m.place.country}|${m.place.lat}|${m.place.lon}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === current}
              // Before the field loses focus and the list closes.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(m)}
              onPointerMove={() => setActive(i)}
            >
              <span className="near-option-name">
                {m.place.name}
                {m.alias && <span> ({m.alias})</span>}
              </span>
              <span className="near-option-place">
                {placeLine(m.place)}
                {city && `, near ${city.name}`}
              </span>
            </li>
          );
        })}
      </ul>
      <p id={`${id}-note`} role="status" className="near-search-note">
        {note}
        {note && failed && (
          <>
            {" "}
            <button
              type="button"
              className="page-link"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setFailed(false);
                setWanted(false);
                window.setTimeout(() => setWanted(true));
                input.current?.focus();
              }}
            >
              Try again
            </button>
          </>
        )}
      </p>
    </div>
  );
}
