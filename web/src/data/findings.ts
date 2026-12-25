import { useCallback, useEffect, useState } from "react";

import { request } from "./request";
import type { FindingDetail, FindingsPayload, Manifest, ValidationPayload } from "./types";

const BASE = "/data/v1/pollution-hunter";

// One request per file for the visit, shared by everything that asks for it: the globe and the
// page over it both want the findings, the panel and the plume on the globe the same detail.
// A failed one is forgotten, so it can be tried again.
const requests = new Map<string, Promise<unknown>>();

function getJson<T>(path: string): Promise<T> {
  let pending = requests.get(path) as Promise<T> | undefined;
  if (!pending) {
    pending = request(path).then((response) => {
      if (!response.ok) throw new Error(`${path} answered ${response.status}`);
      return response.json() as Promise<T>;
    });
    requests.set(path, pending);
    pending.catch(() => requests.delete(path));
  }
  return pending;
}

export type Loadable<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error" };

/** Fetch a JSON file from the data contract. `path` null means there is nothing to load yet. */
function useJson<T>(path: string | null): Loadable<T> & { retry: () => void } {
  const [state, setState] = useState<Loadable<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!path) return;
    let live = true;
    setState({ status: "loading" });
    getJson<T>(path).then(
      (data) => live && setState({ status: "ready", data }),
      () => live && setState({ status: "error" }),
    );
    return () => {
      live = false;
    };
  }, [path, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}

/** The compact list for the map: one row per subject and period. Not asked for until `wanted`. */
export function useFindings(wanted = true) {
  return useJson<FindingsPayload>(wanted ? `${BASE}/findings.json` : null);
}

export type FindingsState = ReturnType<typeof useFindings>;

/** Full detail for the panel. Small, and cached by the browser after the first visit. */
export function useFindingDetail(findingId: string | null) {
  return useJson<FindingDetail>(findingId ? `${BASE}/finding/${findingId}.json` : null);
}

/** The check of the method against US stack monitors, for the /validation page. */
export function useValidation() {
  return useJson<ValidationPayload>(`${BASE}/validation.json`);
}

export interface FieldDescription {
  name: string;
  description: string;
}

/** The columns of the CSV and Parquet downloads, written next to them by the publish step. */
export function useFields() {
  return useJson<FieldDescription[]>(`${BASE}/fields.json`);
}

/** Data version, method version and build time. */
export function useManifest() {
  return useJson<Manifest>("/data/v1/manifest.json");
}
