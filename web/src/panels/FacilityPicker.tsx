import { useId, useMemo, useState } from "react";
import type { FormEvent } from "react";

import { selectFacility } from "../app/route";
import { countryName } from "../data/format";
import type { Finding } from "../data/types";

/**
 * Every facility as a list (PLAN.md 9.10: the site works without the map, and by keyboard). The
 * markers are drawn on a canvas that Tab cannot enter, and the leaderboard holds only the sources
 * that were checked. One list box takes one Tab stop where 316 markers would take 316, and typing
 * a letter jumps to a name. A button opens the choice, since arrow keys already change it.
 */
export function FacilityPicker({ findings, className = "" }: { findings: Finding[]; className?: string }) {
  const id = useId();
  const [chosen, setChosen] = useState("");
  const countries = useMemo(() => {
    const groups = new Map<string, { id: string; name: string }[]>();
    for (const { subject } of findings) {
      const country = countryName(subject.country);
      const group = groups.get(country) ?? [];
      group.push({ id: subject.id, name: subject.display_name ?? subject.name });
      groups.set(country, group);
    }
    for (const group of groups.values()) group.sort((a, b) => a.name.localeCompare(b.name));
    return [...groups].sort(([a], [b]) => a.localeCompare(b));
  }, [findings]);

  const open = (e: FormEvent) => {
    e.preventDefault();
    if (chosen) selectFacility(chosen);
  };

  return (
    <form className={`facility-picker ${className}`} onSubmit={open}>
      <label className="sr-only" htmlFor={id}>
        Facility
      </label>
      <select id={id} value={chosen} onChange={(e) => setChosen(e.target.value)}>
        <option value="">Choose a facility</option>
        {countries.map(([country, group]) => (
          <optgroup key={country} label={country}>
            {group.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <button type="submit" className="glass quiet-button" disabled={!chosen}>
        Open
      </button>
    </form>
  );
}
