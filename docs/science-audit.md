# Science audit, 25 December 2026

Scope: `pipeline/orbyt` against METHODS.md, PLAN.md Appendix A and `docs/decisions.md`, by independent calculation. The earlier audit is `audit-pipeline.md`. The code is in `pipeline/audit/`. Nothing published, no constant, no rule and no line of `core_math.py` was changed.

## Is any published number or verdict wrong?

**No error was found in any published number or verdict that could be recomputed.** One published estimate, Atherinolakkos 2024, was rebuilt from its raw satellite patches. The other five were refitted from their published curves. The raw patches of those five, and the inputs of the inconclusive sites, are not on this machine.

Six pieces of text say more than the code supports, or say it wrongly (below). One bug was fixed in a file that is not published.

## What was recomputed

| Check | Result |
|---|---|
| Atherinolakkos 2024 from 272 patches, second implementation | 10,514 t against 10,519 published. Interval 8,932 to 12,557 (1,000 draws, another seed) against 9,015 to 12,554. Ratio 1.38 (0.62 to 3.09), consistent, no gate failed |
| Same with the 100 m wind | 9,114 t against 9,124 |
| Fit of all 6 published estimates, from 12 starting points | Within 2 t of each published value, so no fit is stuck in a wrong minimum |
| Pass time and ERA5 hour, 272 days, other sun formulas | Zenith within 0.07 degrees. Hour never more than 30 minutes from the pass. Right UTC day |
| Wind | Speed and direction follow from u and v on all 272 days. The sign and axes of the rotation hold on plumes blowing every way |
| 303 European reported totals against the raw register | Year, unit (kg to t) and site all match. No site has two rows for one year and gas |
| 15 groups and 29 group years, grown by another search | Same members, same sums |
| Ratio, interval, status, verdict, grade | All 15 European subjects match |
| 606 rolling windows | All 12 whole months. Calendar windows equal the yearly estimates |
| 7,980 register series and their unusual-value flags, 2,179 surroundings | All match |
| US validation, METHODS.md 6 and 7 | Every ratio, scatter and excess that was recomputed matches, including 0.36 and 0.40 behind the 40% |

Not checked: the downloads, the step from raw ERA5 to the 500 m wind, the hourly US monitor file, the coast and terrain flags, the city list and the map tiles.

## How well does the method recover a known plume?

**In perfect conditions, within 0.3%** for emission and lifetime, so units, rotation, projection, stacking and fit are right together.

**With realistic wind errors it reads about 7% high and the lifetime 15 to 25% short.** One error at a time, no noise, lifetime 3 h unless stated:

| Error added | Emission / truth | Lifetime / truth |
|---|---|---|
| None | 1.003 | 0.998 |
| Wind direction, 8 degrees | 1.017 | 0.972 |
| Wind direction, 15 degrees | 1.050 | 0.885 |
| Wind speed, 15% | 1.004 | 0.988 |
| Both | 1.057 | 0.860 |
| Both, true lifetime 1.2 h | 1.059 | 0.939 |

The cause is the wind direction, not the units. The likely route is that on days when the real plume runs beside the assumed line, part of it falls outside the fan or in the flanks that set the background, more so far downwind. The curve then falls too fast and the fit starts higher.

**The 95% interval holds the truth 72% of the time (153 of 211), not 95%.** In 57 of the 58 misses the interval is above the truth. The width is right: with the average offset of each case taken out it holds the truth 94% of the time (226 of 240). The two hardest wind cases are left out of the 72% and do worse. The site calls this interval "sampling noise only", which is correct. It must not be read as the full error.

**The interval used for verdicts, with the 40% added, held the truth in all 243 passing runs, and no run gave a false "higher" or "lower".** This does not test the 40%, because the synthetic years leave out the air mass factor and wind height errors.

Synthetic years, 170 days, 8,000 t, lifetime 3 h, mean wind 6 m/s, latitude 38, wind errors of 15 degrees and 15%, with clouds, noise and a tilted background, unless the case says otherwise:

| Case | Runs | Passed every gate | Mean / truth, all | Mean / truth, passed | Sampling interval holds the truth | With the 40% | Fitted lifetime | Not consistent |
|---|---|---|---|---|---|---|---|---|
| 2,000 t | 16 | 3 | 1.38 | 1.21 (scatter 0.05) | 3 of 3 | 3 of 3 | 2.8 h | 0 |
| 15,000 t | 16 | 16 | 1.09 | 1.09 (scatter 0.04) | 9 of 16 | 16 of 16 | 2.5 h | 0 |
| lifetime 1.2 h | 16 | 12 | 1.10 | 1.07 (scatter 0.06) | 10 of 12 | 12 of 12 | 1.1 h | 0 |
| lifetime 6 h | 16 | 16 | 1.07 | 1.07 (scatter 0.06) | 10 of 16 | 16 of 16 | 4.6 h | 0 |
| wind 9 m/s | 15 | 15 | 1.05 | 1.05 (scatter 0.11) | 11 of 15 | 15 of 15 | 2.4 h | 0 |
| latitude 65.8 | 15 | 15 | 1.07 | 1.07 (scatter 0.06) | 10 of 15 | 15 of 15 | 2.6 h | 0 |
| wind speed read 20% high | 15 | 15 | 1.28 | 1.28 (scatter 0.04) | 0 of 15 | 15 of 15 | 2.1 h | 0 |
| low noise | 15 | 15 | 1.07 | 1.07 (scatter 0.03) | 9 of 15 | 15 of 15 | 2.6 h | 0 |
| base | 17 | 17 | 1.07 | 1.07 (scatter 0.07) | 14 of 17 | 17 of 17 | 2.4 h | 0 |
| 4,000 t | 17 | 17 | 1.07 | 1.07 (scatter 0.12) | 15 of 17 | 17 of 17 | 2.6 h | 0 |
| 30,000 t | 17 | 17 | 1.08 | 1.08 (scatter 0.04) | 7 of 17 | 17 of 17 | 2.5 h | 0 |
| lifetime 2 h | 17 | 17 | 1.10 | 1.10 (scatter 0.07) | 13 of 17 | 17 of 17 | 1.7 h | 0 |
| wind 4 m/s | 17 | 17 | 1.07 | 1.07 (scatter 0.06) | 12 of 17 | 17 of 17 | 2.6 h | 0 |
| 60 days | 17 | 17 | 1.02 | 1.02 (scatter 0.11) | 15 of 17 | 17 of 17 | 2.4 h | 0 |
| wind direction error 30 | 17 | 17 | 1.18 | 1.18 (scatter 0.08) | 3 of 17 | 17 of 17 | 1.8 h | 0 |
| lifetime 1.5 to 6 h over the year | 17 | 17 | 1.03 | 1.03 (scatter 0.05) | 15 of 17 | 17 of 17 | 2.9 h | 0 |

Under 4,000 t the passing runs are few and read about 20% high (3 of 16 at 2,000 t). That is the ones that happened to come out large. The site already labels such sites below reliable detection.

**Real scenes.** Known plumes were added to the 2024 patches around Atherinolakkos.

| Test | Result |
|---|---|
| 3,000 t added at the plant | The estimate rises by 3,012 t |
| 10,000 t added at the plant | It rises by 10,040 t, or 10,551 t with wind errors |
| Three points at sea, four wind turns, nothing added | 0 of 12 pass. Largest rejected number 3,596 t |
| 4,000 t added there | 4 of 12 pass, mean 1.08 times the truth |
| 8,000 t added there | 9 of 12 pass, mean 1.03 |
| 16,000 t added there | 12 of 12 pass, mean 0.97, lowest 0.70 |

The 12 cases share the same scenes, so they are not 12 independent tests. The lowest, 0.70, passes every gate. The point is 93 km from the plant, whose own plume probably disturbs the background there.

## For the owner

No published number needs to change before launch. In order of importance:

1. **"About 40% uncertainty" is easy to misread.** The 40% is one standard deviation in log units. At 95% it is a factor of about 2.2 either way before sampling noise. The PDF report says an estimate "carries about 40% uncertainty beyond the interval shown", next to a 95% interval (`web/src/report/model.ts`). The ratio bars are right. Suggested: "The method's own error adds more: the full 95% range is about 2.2 times either way."
2. **The PDF report's "What this means" gives the interval without its limit.** It says "95% interval 9,015 to 12,554" and leaves out "sampling noise only" (`meaning()` in the same file). The alt text of the plume curve does too (`PlumeProfile.tsx`). Suggested: "95% sampling interval", as the share cards say.
3. **"Covers everything within 20 km" in the PDF report is not what is measured.** The fan reaches 20 km to each side at the source and up to 76 km to each side downwind, so sources further away can add to it. Suggested: "Compared with everything reported within 20 km."
4. **"The plume faded at a rate that is not physical" is too strong near the 1 hour limit.** Lifetimes come out short, so a true 1.2 h failed the gate in 4 of 16 runs, fitted at 0.89 to 0.97 h. Atherinolakkos 2023 fails with 0.90 h. Its verdict rests on 2024 and does not change. Suggested: "at a rate outside the range we accept". Leave the gate alone: changing it now would be choosing after seeing results.
5. **METHODS.md 3 and PLAN.md 4.3 say the fan is "20 km wide at the source".** The code, Appendix A and the published `fan_half_width_km` use 20 km as the half-width: 40 km wide, growing 0.6 km per km, capped at 152 km. Correct the text, not the code.
6. **"13:30 local time" should say solar time.** The Atherinolakkos passes run from 12:25 to 13:47 local solar time (5th to 95th percentile), median 13:07. "Early afternoon" is enough. Low.

**The 7% high reading.** Do not correct for it alone. The US test compares finished estimates with monitors, so it already contains this error, and it found 0.91 times the truth. Atherinolakkos 7% lower would be 1.29 times reported instead of 1.38, still consistent. Add the 7% and the short lifetime to METHODS.md 9. A later method version could take the flanks further out, tested on US data.

Known already and not repeated: days without a reading counted as days used (`owner-decisions.md`, point 3). It is 5 of the 260 days here.

## Fixed

`observe.reported_tonnes` gave every estimate the register value of the one year in `findings.json`, whatever year was estimated. At one inconclusive site the 2023 estimate was divided by the 2024 total, 1,616 t instead of 2,544 t. This went only into `estimate-<year>.json` and its diagnostic picture, which are not published, but the review of a "higher" result uses that picture. `compare.py`, which writes the verdicts, joins the right year. The value is now left empty for another year. The test failed first (`tests/test_observe.py`).

## Run it again

From `pipeline/`, with `PYTHONPATH=.:audit`: `audit/published_check.py EEA_CSV`, `audit/us_check.py PATCH_DIR LAT LON`, `audit/real_check.py PATCH_DIR LAT LON`, `audit/bias_cause.py`, `audit/coverage.py OUT WORKER WORKERS REPS`, `audit/injection.py PATCH_DIR LAT LON OUT`. The runs behind the tables are in `docs/validation/science_audit_synthetic.jsonl` and `science_audit_injection.jsonl`, read with `audit/coverage_table.py`.
