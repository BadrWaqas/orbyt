# Pipeline audit, 23 December 2026

Scope: `pipeline/` (the null sites and null report are audited separately) and the data under `web/public/data/v1`. Read against METHODS.md, PLAN.md section 4 and Appendix A, and `docs/decisions.md`. No published number, constant or line of `core_math.py` was changed.

## Result

The maths is right and the published numbers follow from the data and the rules. One European estimate was reproduced from its raw patches. Twelve bugs in the code around the maths were fixed, none of which moves a published estimate, ratio or verdict. One published figure is wrong (finding 1) and three choices need the owner.

## For the owner to decide

Update, 25 December: finding 1 is published and logged, the wording in finding 2 is corrected (the US sites Martin Lake and Shawnee are chained past 20 km too). The rest of 2, and 3 to 5, are in `owner-decisions.md`.

| # | Severity | Finding | Evidence | What to do |
|---|---|---|---|---|
| 1 | Medium, public | Auvere (`ph-eu-75284d11-2024`) says its reported total adds up 5 facilities. The 1,616 t is the sum of 4. | `cluster.n_facilities` 5, `claimed.n_facilities` 4. The 5 came from the 2023 footprint. The only one of the 316 findings where the two differ. | The code is fixed (ab400e3). Rerun `compare` and `publish`, and log it in CORRECTIONS.md. |
| 2 | Medium, public | "Within 20 km" is not always true. Footprints are chained: a facility within 20 km of any member joins. | Maritsa East 2 (2024): 5,630 t shown, 3,599 t inside 20 km. Two of its four plants are 21.3 and 21.8 km away. Dan F platform: 2,643 t shown, 2,005 t inside 20 km, members out to 33 km. No other subject differs. Across the 2024 register, 34 of 90 footprints of 2,000 t or more reach past 20 km, the longest 134 km. Both subjects are inconclusive, so no verdict is affected. | Either cut the footprint at 20 km from the anchor, or say "chained within 20 km of each other" in the panel, the method page, METHODS.md 1 and `detection.footprint_km`. `eea.add_detection` already uses the plain circle, so the code holds both definitions. |
| 3 | Medium | Days with no usable data are counted as days used, in the published count and in the 40 day gate. | Atherinolakkos 2024: "260 clear days", 5 of them give no flux at all (13, 24 and 30 January, 16 and 20 February). Without them the estimate is 10,525 t instead of 10,519 t. Synthetic: 30 good days plus 12 blind ones pass `too_few_days`. The smallest published count is 74 (Tornio 2023), the headline estimates have 152 or more, so none is near the gate of 40 (Tornio is already under the 80 days of grade A). The blind days of the other subjects were not counted. | Count only days with a finite flux. It changes published day counts, so it belongs with the next method version. |
| 4 | Low | A subject that is "lower" in its newest year only gets the verdict "inconclusive", but its number and ratio are still published. The "higher" case is held for review. | `compare.publish_side` looks at gates and at `exceeds_higher` only. No subject is in this state today. | Say whether an unconfirmed "lower" should show a number. |
| 5 | Low | Cloudy and northern sites lose their last rolling window. | `windows.first_incomplete_month` takes the last clear day as the end of the data. 7 of 15 subjects stop at September 2026 and Tornio at August, while the other 7 reach October. Nothing wrong is shown, windows are missing. | Pass the date of the newest image instead. This adds published windows. |

## Fixed, each with a test that failed first

| Severity | Commit | Bug | Effect on published data |
|---|---|---|---|
| High | 1236a4d | An EEA re-export damaged what `compare` had written. Run on a copy of the real warehouse it dropped Melilla, Auvere and Marinha Grande with their detail files, removed 10 verdicts, and on 9 of those replaced the footprint total by one facility's value. The docstring promised the opposite. With the fix the same run returns all 316 findings. | None, `compare` was run last |
| High | e1ef679 | A day with two cached patches (Earth Engine gives a reprocessed image a new id) was used twice, both times with the older patch. | None in Atherinolakkos (1,120 days, no duplicates). Other subjects not checked |
| Medium | 128112d | An estimate whose bootstrap interval is NaN or touches zero could pass every gate and be published as a number with the verdict inconclusive. It now fails `low_signal_to_noise`. | None, every published passing window has a positive interval |
| Medium | 32d004e | `publish` accepted a verdict without an estimate, a ratio that does not match, and a detail file from an older run. `compare --no-evidence` produces the first. | None, all 316 pass the new check |
| Medium | 1ce9cc0 | A `SystemExit` for one subject ended the whole batch, unlogged. | None |
| Medium | ab400e3 | Facility count and cluster grade came from the selection year. | Finding 1 |
| Medium | 0e7b04b | `batch` skipped the wind fetch when the file held any day of the year, so days added later were dropped silently. | Not checked for the US plants |
| Low | 6e66605 | A year with only calm or windless days crashed with an IndexError and cost the subject its rolling windows. | None |
| Low | 4ba747c | A cached overpass listing was reused after a filter change in config.yaml. | None, the stored filters of Atherinolakkos equal today's |
| Low | 8b5a5a9 | A run stopped while saving a grid window left a broken cache file that failed every later run. | None |
| Low | 3a6efb7 | NaN and infinity passed the data contract, although browsers cannot parse them. | None |
| Low | ef0e52d | A site at or below the map background passed the hotspot check whatever stood next to it. | None, no footprint in the stored EU and US candidate tables is in this state |

## What was checked and holds

**Conversion.** Worked out again by hand: 10,000 t/yr is 3.1001 mol/s of NO2 with f = 1.38, c = 1.61, 0.0460055 kg/mol and 365.25 days, and the code returns 10,000. The fitted q of each published estimate gives its tonnes within rounding (0.2%). CEMS pounds, NEI short tons and EEA kilograms convert correctly. 365.25 days against the 366 of 2024 is a 0.3% effect.

**Synthetic plumes.** An independent generator (great-circle geometry, not the code's flat projection), 10,000 t/yr, 16 wind directions, 3 to 10 m/s, no noise:

| Latitude | True lifetime 2 h | 4 h | 7 h |
|---|---|---|---|
| 51.3 N | 9,801 t | 9,881 t | 9,912 t |
| 35.0 N | 9,761 t | 9,859 t | 9,897 t |
| 65.8 N | 9,833 t | 9,892 t | 9,914 t |
| 33.0 S | 9,758 t | 9,858 t | 9,898 t |

So the method reads 1 to 2.5% low on a perfect scene, lifetimes come back within 1%, and the plume start is within 0.03 h. Turning the wind round gives 38,460 t and fails two gates. This tests rotation, the travel-time axis, the background plane, the fan and the units together. It says nothing about the real air mass factor or wind height.

**One published estimate, end to end.** Atherinolakkos 2024 from its 272 daily patches and the stored 500 m wind: 10,519.05 t, interval 9,015.06 to 12,554.38, no gate failed. The stored file says the same to seven digits, on another operating system. All 272 pass times and ERA5 hours were worked out again and match. With other bootstrap seeds the lower end runs from 8,675 to 9,015 t and the upper from 12,138 to 12,554 t, so quote the interval to two digits at most.

**Published files.** 316 findings. CSV, Parquet and JSON agree in every cell. Every ratio, interval, status, verdict and grade was recomputed from the published inputs and matches, apart from the count in finding 1. Calendar-year rolling windows equal the yearly estimates. Day lists, frame counts and image files match. The manifest names method 1.2 and the commit before the data commit, as expected.

**Register.** All 288 single-facility values equal the warehouse. No facility has two NOx rows in a year. The 15 footprints rebuild exactly for both years, and no facility is in two subjects. All 97 rows of the stored 2024 candidate table follow the isolation thresholds of config.yaml, and give the 13 subjects selected from 2024. Three facilities (Maritsa East 1, Metsa Fibre Kemi, Metsa Fibre Joutseno) are findings of their own and also members of a cluster: right for each comparison, but do not add up the reported column of the download.

**US validation.** All 132 monitor totals equal the warehouse. The table gives the ratios, scatters and excesses of METHODS.md sections 6 and 7, including the 0.36 and 0.40 behind `u_sys`. The US panels match the table.

**Dates.** Months are half-open, 29 February is kept, US passes stay on one UTC day, the nearest hour rounds correctly. The bootstrap is seeded and repeatable.

## Known weak points, not changed

- A listing for a period that is not over (`batch --years 2026`) is cached and never refreshed. Delete the file to extend it.
- Patch files do not record the grid. After a change of `grid_step_deg` or `half_extent_km`, delete them by hand.
- `eu_run` keeps an existing yearly estimate even if new days arrived. `compare` only checks the method version.
- The extraction sets no deadline on Earth Engine calls, a possible cause of the hangs noted under M4.3. `grids.py` does set one.
- `failed_gates` in `core_math.py` still skips the signal test when the interval is NaN. `observe.run_estimate` now covers it.

## What could not be checked

- The downloads: Earth Engine, the CDS, the EEA zip and PUDL are out of reach here. The step from raw ERA5 profiles to the 500 m wind was read and its unit tests pass, but no wind value was derived again.
- The other 14 European subjects and the US estimates from raw patches. Only Atherinolakkos 2024 was rerun.
- V1, the monitors at the hour of each pass: the hourly CEMS file was not available. The NEI totals were not rebuilt either.
- The coast and terrain flags and the city list, for the same reason.
- Whether c = 1.61, f = 1.38 and the 500 m wind are right for Europe. Nothing in this repository can test that.
