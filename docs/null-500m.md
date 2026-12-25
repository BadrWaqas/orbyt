# The null test at 500 m (M4.5, PLAN.md 4.9 V3)

**Finished in December 2026: 20 of 20 sites ran, 0 passed every gate. PASS** by the criteria below, which were fixed on 23 December before any result. The report is `docs/validation/null_test_500m.md`.

- The 95% upper bound of the false positive rate is about 14%, the same as at 100 m. The rate is not shown to be zero.
- One near miss: ph-null-09 Appenzell fails only `lifetime_out_of_range`, with a fit of 35,800 t from 49 days. At 100 m no site failed fewer than two gates.
- Rejected fits reach 44,900 t (Newport). The gates reject these places, not the size of the number.
- Nothing was changed because of the result.

The rest of this page is the plan the run followed, kept as it was written on 23 December, when 7 of the 12 wind files were on disk. "Missing" and "not tested" below mean on that day.

## The sequence

On the laptop, plugged in, lid open. Everything goes in one PowerShell window that stays open.

1. Restart Windows. That ends any hidden script left over from November.
2. Get this code. The local edits to `era5_levels.py` and `test_era5_levels.py` are the first commit of this work, so put the local copies aside first:

   ```powershell
   cd C:\Users\Badrw\Projects\orbyt
   git stash push pipeline/orbyt/sources/era5_levels.py pipeline/tests/test_era5_levels.py
   git pull
   cd pipeline
   uv sync --locked
   ```

3. Dry run. It prints the state of the 12 files and the exact request of each missing one. Nothing is sent, downloaded or written:

   ```powershell
   uv run python -m orbyt.modules.pollution_hunter.null_run --check
   ```

   Expected: 7 files `ok`, 5 `missing` (nullalps Q4, nulleast Q3 and Q4, nullwest Q3 and Q4), and the last line starting `5 of 12 wind files to download, 0 unusable`. A `MISSING INPUT` line names a file of the 100 m run, or the CDS key, that has to come back first. If Earth Engine has not been used for a while, run `uv run earthengine authenticate` too.

4. The run:

   ```powershell
   uv run python -m orbyt.modules.pollution_hunter.null_run
   ```

5. If it ends with `FAILED`, or the laptop restarted, run step 4 again. Files, winds and estimates that exist are kept. A request that was still in the CDS queue is asked for again and queues again.

It is finished when the last line starts with `DONE`. Then read `docs/validation/null_test_500m.md` and commit it with its `.csv`. `null_test.md` and `null_test.csv` (100 m) are not touched. Do not start the old scripts in `data/interim/m45` again.

## What the run does

1. Checks the inputs and signs in to Earth Engine, so a lost login shows at once and not after the queue.
2. Works out the 500 m wind of the 12 sites that need no new file, so a missing hour or level also shows before the queue.
3. Downloads the 5 missing files, the three groups at the same time, one request per group at a time.
4. Estimates the 20 sites with the unchanged `batch` command, from the overpass patches already on disk.
5. Writes the report, only if all 20 sites are complete.

## Which site reads which file

| Sites | File | New request |
|---|---|---|
| Tripoli, Dumfries, Nevers, Lovec, Olbia, Diekirch, Vila Real, Soro | `eu_2024` | no |
| Big Spring, Faribault, Marion, Brunswick | `us_2024` | no |
| Aosta, Appenzell | `nullalps_2024` | Q4 |
| Kanab, Walla Walla, Mendocino | `nullwest_2024` | Q3, Q4 |
| Superior, Plattsburgh, Newport | `nulleast_2024` | Q3, Q4 |

METHODS.md section 9 and the 16 November entry of `docs/decisions.md` said that the 10 US sites lie outside the US box (both corrected on 25 December). Six do. The other four are inside it (29 to 46 N, 102.25 to 78.5 W). The two Alpine sites are inside the Europe box, but its levels stop at 850 hPa, too low for them.

## The five requests

ERA5 hourly u and v on pressure levels, 2024, every day of the quarter. Boxes and hours are those of the November log, so the 7 files on disk stay valid. Fields are counted as the CDS counts them, 31 days for every month. The largest request it has accepted from this project is 9,114 fields, and it refused 11,718.

| Group | Box N, W, S, E | Hours UTC | Levels hPa | Fields | Size of a quarter | Missing |
|---|---|---|---|---|---|---|
| nullalps | 47.75, 6.75, 45.25, 10.0 | 11 to 13 | 875 to 700 | 4,464 | 1.4 MB | Q4 |
| nulleast | 47.25, -92.5, 41.0, -70.75 | 17 to 20 | 1000 to 850 | 5,208 | 25 to 26 MB | Q3, Q4 |
| nullwest | 46.5, -124.25, 36.5, -112.0 | 20 to 22 | 1000 to 750 | 6,138 | 28 to 29 MB | Q3, Q4 |

About 111 MB in all. Sizes are from the November downloads.

The nullalps list names 725 hPa, which ERA5 does not have (it goes from 750 to 700). The request is left as it was, and the check does not ask the file for that level. Aosta, with targets of 712 to 745 hPa, is therefore interpolated across 50 hPa instead of 25.

## How long it takes

Nobody can say. What the CDS queue did before:

| When | Requests | Time each |
|---|---|---|
| 14 to 15 November, one plant at a time | 1 plant in about 31 hours | requests rejected with "maximum number of queued requests" |
| 15 to 16 November, US box, 8 quarters | 6,696 fields | about 1.5 hours |
| 16 to 20 November, Europe box, 18 quarters | 9,114 fields | 2.5 to 5 hours, 3 days 13 hours in all, 18 of them with the runner dead |
| 23 to 25 November, null groups | 4,464 to 6,138 fields | 6 minutes, 5 hours, 9.7 hours and 13.9 hours for the four that were logged |

Two groups have two requests left, one after the other. At the November times that is anything from a few hours to more than a day, and one bad queue makes it longer. The time of the batch at 500 m for these sites was not recorded.

## Pass and fail, fixed before any result

Written on 23 December 2026. The same words are in `null_report.CRITERIA` and are printed in the report.

- **PASS:** all 20 sites have a complete estimate and none passes every gate.
- **FAIL:** one site or more passes every gate. It counts whatever a later look at the site finds.
- **NO RESULT:** a site has no estimate, another method or wind level, or a day without wind that had wind at 100 m. No report is written then.
- Failing `too_few_days` alone counts as rejected, and such sites are named, because they say nothing about the other gates.
- Gate counts, near misses (one gate failed) and changes since 100 m are described, not judged.
- No gate, constant, site or wind level changes because of this result alone.

What a PASS would mean: 0 of 20 puts the 95% upper bound of the false positive rate at about 14%, the same as at 100 m. It does not show the rate is zero. It also does not show that 500 m is as safe as 100 m, because 20 sites cannot tell the two apart. After a FAIL, the site list, the gates and the published verdicts are for the owner to review. With 1 of 20 the bound is about 22%.

## What went wrong in November

The logs end without a Python error and without the line the script writes after each try. So the connection errors in them did not end the run: the client was waiting to try again, and would have tried 500 times. All three processes were stopped from outside, or hung. A restart, a sign-out or sleep would fit, but the logs do not say which. It went unnoticed because the windows were hidden and the watchdog left no line either.

| Problem | Now |
|---|---|
| Hidden windows, no sign of life. Python kept its "file is in" lines in a buffer, so the last file of each group is not in the log | One window in the foreground, unbuffered logs, a line every half hour |
| The runner looked for its fetchers by command line and matched its own launch command | It holds its own processes, and a second run refuses to start |
| Windows could sleep in the middle | It asks Windows to stay awake. A closed lid still sleeps |
| `DONE` was logged even if the batch or the report failed, and `batch` ended with success when a site failed | `DONE` only when the report is written. `batch` ends with an error if any site failed |
| **`null_report --level 500m` wrote over the published `null_test.md` and `.csv`** | It writes `null_test_500m.md` and `.csv` |
| With a nullalps file missing, Aosta and Appenzell read the Europe file and took the 850 hPa wind, with only a count in the log. Other missing files sent single-site requests to the CDS | A null site reads only its own files and stops when a day has no wind or its target is below the lowest level |
| The null files came first for every subject, so a US plant inside the nulleast box would have read them on a rerun | Only null sites read them |
| A batch that hangs waits for ever (seen in M4.3) | Killed and started again after an hour without output, three times at most |

## Not tested

Everything above is tested with made-up files (`pipeline/tests/test_null_run.py`), on Linux. Not tested: Windows, the request to stay awake, the real CDS, the real Earth Engine, and the 7 real files, which were not available. The dry run in step 3 checks those 7. Step 2 of the run may stop on a European site whose target is below 850 hPa on some day. That would need one more wind group, decided before any estimate exists.
