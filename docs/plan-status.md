# Plan status, 25 December 2026

Every task of PLAN.md section 6 checked against the code and the published data, not against commit messages. "Changed" means built another way or dropped on purpose, with the entry in `docs/decisions.md`. "Owner" means only Badr can do it. First written on 23 December, checked again and recounted on 25 December.

## Count

| Status | Tasks | On 23 December |
|---|---|---|
| Done | 43 | 39 |
| Changed on purpose, goal met | 3 | 3 |
| Partly | 2 | 6 |
| Missing | 3 | 3 |
| Owner only | 3 | 3 |
| **Total** | **54** | **54** |

46 of 54 tasks are finished (85%). This is a count of tasks, not of effort or of results: the site has 2 verdicts where the plan first hoped for 25, and most exit criteria that need other people are untested (below).

- Finished since 23 December: M4.5 (null test at 500 m), M6.7 (diagrams in the drawer), M8.1 (the review exists as a document) and M8.5 (README).
- Partly: M1.6 waits for a 2 GB file, M7.5 for a real phone.
- Missing: M2.1 to M2.3, one block (the Beirle catalogue), which the project's own estimates replaced in practice.
- Work after the plan is not counted: clusters (M5.6), the site lookup, "near me", the PDF report and the visual pass (M7.6).

## Tasks

| Task | Status | Evidence |
|---|---|---|
| M0.1 Repo skeleton | Done | `PLAN.md`, `AGENTS.md`, `LICENSE`, folders. Repo is `orbyt`, no Makefile (decisions, M0) |
| M0.2 WSL2 setup | Changed | Native Windows, npm (decisions, M0) |
| M0.3 Web stack, tokens, fonts | Done | `web/package.json`, `design/tokens.css`, both fonts self-hosted through fontsource |
| M0.4 Globe | Done | `globe/Globe.tsx`, `globe/style.ts`. Turning stops on first touch in the module |
| M0.5 Cloudflare Pages | Done | Live address in README. The Pages settings and preview deployments cannot be checked from the repo |
| M0.6 CI | Done | `.github/workflows/ci.yml`: ruff, pytest, tsc, web tests, build |
| M1.1 Earth Engine project | Done | Recorded in decisions, M1.1. Not checkable from the repo |
| M1.2 Annual mean NO2 | Done | `sources/gee.py`, `tests/test_gee.py` |
| M1.3 NO2 tiles | Done | `layers.py`, `tiles/no2/2024`, later finer over Europe |
| M1.4 Raster layer, legend | Done | `no2Layer.ts`, `Legend.tsx` |
| M1.5 EEA loader | Done | `sources/eea.py`, 303 EEA findings published |
| M1.6 Markers, first panel | Partly | Works, but the basis is "Not published" for all 303 EEA facilities. The flag may be in the 2 GB Access database, which was not read (decisions, M1.5) |
| M2.1 Beirle catalogue loader | Missing | No `sources/beirle.py`. The download waits for WDCC approval (decisions, M4.2) |
| M2.2 Reported against catalogue | Missing | `pipeline/notebooks/` is empty. Needs M2.1 |
| M2.3 Catalogue figure in the panel | Missing | Nothing third-party is shown. The project's own estimates took its place, but no decision says it was dropped |
| M2.4 Feasibility gate | Done | Count of 10, written in PLAN.md 1.7 and decisions, M5.1 |
| M2.5 Leaderboard v0 | Done | Became M6.4 |
| M3.1 core_math and tests | Done | Five Appendix A tests pass. The background rule was changed on purpose (decisions, M3.5) |
| M3.2 extract | Done | `extract.py`, cost logged in decisions |
| M3.3 ERA5 wind | Done | `era5.py`, then 500 m in `era5_levels.py` |
| M3.4 observe | Done | `observe.py`, `diagnostic.py` |
| M3.5 Review of the first result | Done | decisions, M3.5 |
| M3.6 detect and flipbook | Done | `detect.py`. The per-day mark is not shown (decisions, M3.7) |
| M3.7 Panel evidence | Done | `PlumeImage`, `PlumeProfile`, `Flipbook` |
| M4.1 US stack data | Done | `sources/campd.py`, through PUDL |
| M4.2 Validation plants | Done | `validation_plants.json`, 33 sites. Chosen from the monitors, not the catalogue |
| M4.3 Comparisons | Done | `validate.py`, 66 estimates at two wind levels |
| M4.4 Interpretation, METHODS | Done | `METHODS.md` 5 to 8, 500 m wind, c kept, `u_sys` 0.40 |
| M4.5 Null test | Done | 0 of 20 pass at 500 m, the wind the site uses, as at 100 m. The 95% upper bound of the false positive rate stays 14%, with one near miss (Appenzell) (`docs/validation/null_test_500m.md`) |
| M4.6 /validation page | Done | Was missing: no route, no `validation.json`. Added now: `ValidationBody.tsx`, `ValidationScatter.tsx`, `validation_export.py` |
| M5.1 Candidates | Done | `candidates.py`, `eu_set.py`, `eu_subjects.json` (15) |
| M5.2 Batch and rolling windows | Done | `eu_run.py`, `windows.py`, 39 to 41 windows in each detail file |
| M5.3 Verdict rules | Done | `core/verdict.py`, `compare.py`, tests |
| M5.4 Review "higher" flags | Done | No published finding is "higher", so there was nothing to review. The hold is in `compare.py` |
| M5.5 Schemas and types | Done | `contracts.py`, `schemas/`, `types.ts` |
| M6.1 VerdictPanel, GapBar | Done | `FacilityPanel`, `VerdictBlock`, `GapBar` |
| M6.2 Monthly NO2 layers | Changed | 52 months, July 2022 to October 2026, as PNG tiles. No R2 or PMTiles (decisions, M6.2) |
| M6.3 Time rail | Done | `TimeRail.tsx`, `timePlayer.ts` |
| M6.4 Leaderboard | Done | Three filters, sorted by the lower bound |
| M6.5 Share pages and cards | Done | 316 pages at build time, 317 pictures, drawn again on 25 December. Every site page and five other pages have a picture made in the build (`docs/share-cards.md`) |
| M6.6 Mobile sheet | Done | `SheetHandle.tsx`, three snap points |
| M6.7 Method drawer and page | Done | `MethodDrawer.tsx`, `MethodDiagrams.tsx`: five steps, each with a small diagram from the open facility's own data, for all 6 facilities with an estimate |
| M6.8 /data page | Done | `DataBody.tsx`, CSV, Parquet, JSON, field list |
| M7.1 deck.gl glow | Done | `no2Glow.ts`, `sitePlume.ts` |
| M7.2 Night lights | Changed | 1,365 plain tiles, no PMTiles (decisions, M7.2) |
| M7.3 Intro | Done | `App.tsx`. One button of the two in 9.7 |
| M7.4 Scroll story | Done | `chapters.json`, five chapters |
| M7.5 Performance | Partly | 32 to 39 fps in flights on a stand-in, budget is 50 (`docs/perf/m7.5.md`). Never run on a real phone, and not measured again since the new globe of 23 December |
| M8.1 Wording review | Done | Every public sentence read, `docs/copy-review.md`. New text since then has tests for the banned words in the PDF report and for the share links. The legal check of 7.2 is separate and has not been done (`owner-decisions.md`) |
| M8.2 Contact operators | Owner | No "higher" verdict today, so nothing is owed yet |
| M8.3 Corrections, about, licences | Done | Pages, footer, `DATA_LICENSES.md` |
| M8.4 Domain, R2 | Owner | Still on pages.dev |
| M8.5 README | Done | Pictures, status, architecture diagram, validation result, how to run it |
| M8.6 Clip and post | Owner | |

## Exit criteria

| Milestone | Met | Note |
|---|---|---|
| M0 | Not confirmed | Live globe in 2.75 s on the stand-in phone, no real phone on record |
| M1 | Yes | |
| M2 | Differently | Paired numbers are live, from the project's own estimates and not the catalogue |
| M3 | Yes | Atherinolakkos, the largest isolated reporter |
| M4 | Yes, on a small sample | 6 isolated estimates: r = 0.83, bias +6%. All 7 that passed: r = 0.13, bias +26% against the monitors, r = 0.66 and -3% with the inventory's other sources. Quote the first pair only with "6 estimates" |
| M5 | No, target revised | 2 verdicts, not 25 (decisions, 15 and 20 November) |
| M6 | Not tested | No record of a stranger trying a link |
| M7 | Not tested | Same |
| M8 | Open | |

## Other sections

| Section | State |
|---|---|
| 2.5 files | All present now. `validation.json` was missing. Daily detections are left out of the detail files on purpose (decisions, M3.7), so any text that promises them is wrong |
| 2.7 frontend | Routes complete now. The month in the address (`t=2024-06`) was missing and is added. The app does not read the module list from `manifest.json`, and a module's code is not loaded on demand: `registry.ts` waits for a second module. No Zustand, small stores do the job |
| 2.8 updates | By hand, as planned for the MVP. The monthly workflow is an after-launch item and is not written |
| 4.9 V4 sensitivity | Partly. Wind level done on all plants and it misses the 15% mark (77% move more). Fan width and window length were only tried on Belchatow. Needs the raw data |
| 4.9 V5 Europe sanity | Cannot be judged. Only 2 European estimates stand next to a reported figure, and a rank correlation of 2 says nothing |
| 5 repo | Added now: `orbyt/cli.py` (standard library, not Typer). Not built: `core/module.py`, `core/store.py`, `sources/beirle.py`, a real `_template/`, Makefile (changed), `pipeline.yml` (after launch) |
| 7.2 rules | In the panel: what could explain a gap, the site flags, other facilities in the footprint, data version, date and a corrections link. US test sites say "stack monitors" where they said "reported". The home screen carries the standing line. Still open: no contact address on the home and globe views, and no standing line on the globe |
| 9.6 components | EstimateSeries was missing and is added. Still open: marker rings do not take the verdict colour, no module switcher inside the globe view |
| 9.8 charts | The new scatter and series have hover values and tables |
| 9.10 access | Findings are reachable by keyboard through the results page and a list on the globe that Tab opens. Markers cannot be tabbed through on the globe. Under reduced motion the story holds one clear day, named in the text. Data requests give up after 20 seconds without data, and turning a phone refits the globe. Frame rate is under budget |

## Needs a decision or an action from Badr

Ten points with options and a recommendation, most important first: [owner-decisions.md](owner-decisions.md).

## Still open, small, and not waiting for a decision

- Run on the laptop: fan width and window length for V4, and a time limit on Earth Engine calls in `extract.py`, which cannot be tried without an account.
- A contact address on the home and globe views, and the register's own name beside short names on the leaderboard and the share cards.
- If a month is ever missing, the time rail's arrow key cannot step over it. None is missing today.
