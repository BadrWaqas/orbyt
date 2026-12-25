# The next science run

Prepared on 25 December 2026, before any of its results exist. It does three things in one command: owner decision 3 (method 1.3), a test of European sites not yet run, and owner decision 6 (more large US plants, to test the 40%).

Nothing on the site changes by running it. Method 1.3 writes files of its own beside the 1.2 ones, and everything new stays under `data/interim`, which git ignores.

## The commands

On the laptop, plugged in, lid open, in one PowerShell window that stays open. This branch has to be merged and pushed first.

```powershell
cd C:\Users\Badrw\Projects\orbyt; git pull; cd pipeline; uv sync --locked
uv run orbyt ph next-run --check
uv run orbyt ph next-run
```

`--check` sends and writes nothing. It must end with `READY`. A `MISSING INPUT` line names a file of an earlier run, or the CDS key, that has to be there first. If Earth Engine has not been used for a while, run `uv run earthengine authenticate` too.

The run is finished when the last line starts with `DONE`. Then read `data/interim/next_run/report.md`.

To do only the part without a wind queue first: `uv run orbyt ph next-run --steps method europe report`. The full command later does the rest and repeats nothing.

## What to expect from Europe

**No more estimates that the site could publish under today's rules. Zero.** Every European footprint of 2,000 t or more that passes the isolation checks, or fails only the sources check, has been run: that is the list of 15. The other 84 of 2024 fail a city or hotspot check or have a city within 30 km.

What the sites already run at 500 m show (66 US and 30 European estimates, 12 passes):

| Isolation | Footprint | Passed, US and Europe | Europe alone |
|---|---|---|---|
| passes all checks | 6,000 t or more | 6 of 13 | 1 of 3 |
| passes all checks | under 6,000 t | 5 of 33 | 4 of 17 |
| fails sources only | under 6,000 t | 0 of 10 | 0 of 10 |
| fails city_far or hotspot | 6,000 t or more | 1 of 11 | none run |
| fails city_far or hotspot | under 6,000 t | 0 of 29 | none run |

- **Weak evidence.** 12 passes, from 9 sites, sort nothing finely. The order of the candidates is this table and then size, and no more should be read into it. For 1 of 11 the 95% range of the true rate is about 0 to 41%.
- **Clear days did not decide it.** No site failed the 40 day gate at 64 to 260 days. The southern islands do have twice the days of Poland or Finland.
- **Coast and terrain did not either.** All 5 European passes are coastal, and 4 of them are at sites with the terrain flag too. The flags of the new sites need the elevation model and are not computed here.
- **The empty sites** say what a pass is worth: 0 of 20, so at most about 14% by chance.

The run takes 9 of the 84, by a rule and not by hand (`next_sites.py`, all 84 with the reason in `next_europe_sites.json`): fails only `city_far` or `hotspot`, the tier 2 rule of the US validation, 6,000 t or more, a register row for 2023 or 2024, and inside the wind files already on disk.

| Site | Register, t | Fails |
|---|---|---|
| Nikola Tesla, Obrenovac (Serbia) | 22,200 | city_far, hotspot |
| Belchatow (Poland) | 18,800 | city_far, hotspot |
| Opole (Poland) | 11,452 | city_far, hotspot |
| Punta Grande, Lanzarote (Spain) | 9,370 | hotspot |
| Kozienice (Poland) | 7,650 | city_far |
| Kostolac (Serbia) | 7,600 | city_far, hotspot |
| Las Salinas, Fuerteventura (Spain) | 7,500 | hotspot |
| Obourg (Belgium) | 7,341 | city_far, hotspot |
| Fos-sur-Mer (France) | 6,724 | city_far, hotspot |

Years 2023 and 2024, so 18 estimates. At the US rate 1 or 2 of them pass, and none is quite possible. Two things to know before looking:

- **A pass here is not a result about a company.** Sites of this kind read a median 2.45 times their footprint in the US, because gas from a city or another plant is in the number. Such a pass could look like "higher than reported" and be wrong. The report stays out of the repository for that reason. Publishing any of them means dropping a check that the US data supports. That would need a decision, with US evidence and not with these results.
- **The two Canary plants look like the best new candidates and are not clean.** They are 61 km apart, with Fuerteventura to the south-west of Lanzarote, downwind in the trade wind. Each is the other's hotspot. Belchatow was looked at in November with an older method, so it is not a blind test.

Cheaper ways to more European content:

- **Melilla.** Its 2024 estimate passes every gate and has no register value to be compared with. See "Is there a third European result already?" below.
- **The United Kingdom.** Probably little: see "What the UK could add" below. The UK loader (`docs/uk-norway.md`) has not read a real file yet.

Not covered: footprints that reached 6,000 t in 2023 only. Their hotspot check needs the NO2 map, which is on the laptop. The 2023 isolated ones were already searched by `eu_set.py`.

## Is there a third European result already?

**No.** Checked on 25 December 2026. Under the published rules the site shows everything it may. Nothing on the site changed.

**Melilla.** The missing figure is the plant's reported NOx for 2024.

- The EEA v16 air release file has no 2024 row for CENTRAL DIESEL DE MELILLA (`ES.CAED/006240000.FACILITY`), for any gas. The last rows are for 2023, with NOx at 3,100,000 kg (3,100 t). Spain did report 2024, with 184 NOx sites.
- It is not a mismatch. The file has no other site within about 50 km in any year, no other id or name for this plant, and no withheld Spanish value in 2024. The unit is kilograms in every year. The warehouse and the register lookup hold the same series.
- 2017 is missing in the same way, for every gas, and is still missing in v16. So a later release may never fill 2024.
- 2023 has a register value, but its estimate fails the lifetime gate: 9.9 h against a limit of 8 h.
- The verdict belongs to the newest year with a register value (`core/verdict.py`, decisions.md M5.3). That is 2023, so "inconclusive" is right. The 2024 period is "unpaired" in the detail file, with its 4,694 t (3,663 to 6,494) and no ratio.
- Setting 2024 against the 3,100 t of 2023 would mix two years. The rules do not allow it.
- If a 2024 value arrives, anything from about 1,630 to 13,500 t gives "consistent with reported". Outside that the verdict stays "inconclusive", because one year alone cannot be "higher" or "lower". It takes the new register file, `eu_set` and `compare`, with the estimates that are on the laptop.

**The other 12.** All fail at least one gate in 2024, the year their verdict is about. Gates: fit r2 0.85 or more, start within 0.5 h, lifetime 1 to 8 h, signal 3 or more.

| Site | 2024 fails | 2023 fails | Of the 2024 failures, passed in another year |
|---|---|---|---|
| Polaniec | fit, start, lifetime, signal | lifetime | fit, start, signal in 2023; lifetime in 2025 |
| Maritsa East 2 | start, lifetime | start, signal | lifetime in 2023 |
| Aalborg Portland | fit, start, signal | fit, start, signal | signal in 2025 |
| Thira | fit, lifetime | fit, lifetime | none |
| Karsy (Ozarow) | fit, start, lifetime, signal | fit, lifetime, signal | start in 2023 and 2025 |
| Dan F, Esbjerg | fit, start, signal | fit, signal | start in 2023 |
| Eemshaven | fit, lifetime, signal | fit, start, signal | lifetime in 2023 |
| **Tornio** | fit, signal | **none** | **both in 2023** |
| Figueira da Foz | start, lifetime | start, lifetime | none |
| Lappeenranta | fit, lifetime, signal | fit, lifetime, signal | none |
| Auvere | fit, start, lifetime, signal | fit, start, lifetime, signal | lifetime in 2025 |
| Marinha Grande | start, lifetime | start, lifetime | none |

- **Tornio is the only one of the 12 with a calendar year that passes every gate.** 2023: 6,053 t (3,741 to 11,314, 74 days) against 2,001 t, ratio 3.02 (1.16 to 7.90), which the rules call "consistent" for that year. The register also has 2024, and 2024 fails, so the verdict is "inconclusive". Showing 2023 instead would be choosing the year for its result.
- Passing one gate in one year and another gate in another year is not a pass. All five must pass in the same year.
- **By how much is known for Auvere only.** 2024: r2 0.59, start 1.50 h (the edge of the allowed range), lifetime 12.0 h (the edge), signal 1.3. 2023: 0.79, 1.50 h, 12.0 h, 1.4. The published files name the failed gates and leave out the values. For the other 11 the values are in the estimate files on the laptop. This prints them, from the `pipeline` folder:

```powershell
uv run python -c "import json,pathlib;[print(p.parent.name,p.name[9:13],'r2 %.2f start %.2f lifetime %.1f signal %.1f'%(f['r2'],f['t0'],f['tau'],o['nox_t_yr']*3.92/(o['hi']-o['lo'])),e['gates_failed']) for p in sorted(pathlib.Path('../data/interim').glob('ph-eu-*/estimate-202[34]-500m.json')) for e in [json.loads(p.read_text(encoding='utf-8'))] for f,o in [(e['profile']['fit'],e['observed'])]]"
```

**For the owner, not needed for the next run.**

- PLAN.md 1.6 likes the idea of showing an estimate for a year the register does not have yet. The decision of 16 November (docs/decisions.md, "Estimate over time") keeps such numbers off the site where the verdict year has none. Changing that would add a number, not a verdict, and today it would touch Melilla only (2024: 4,694 t, 2025: 3,925 t). It would be a new rule made after seeing its one result.
- PLAN.md 1.7 says no calendar year with a register value passes every gate at the 13. Tornio 2023 does.
- METHODS.md and the method page do not say that a verdict is about the newest year the register covers. They should.

## What the UK could add

**Probably no plant of 6,000 t or more, and at most a handful of smaller ones.** The newest UK figures in the repository are the EEA ones for 2019. Read with the same rules, 20 UK footprints had 2,000 t or more.

| UK footprints, 2019 | Number | Which |
|---|---|---|
| 6,000 t or more | 3 | Drax 30,083 t, Stanlow 12,090 t, Cottam 7,514 t |
| of these, passing sources and both city checks | 0 | Drax fails `city_far` (Leeds, 37 km), Stanlow both city checks, Cottam `sources` and `city_far` |
| 2,000 to 6,000 t, passing the same three checks | 4 | Pembroke 3,639 t, Britannia 3,614 t and Foinaven 3,295 t (both offshore), Lerwick 2,020 t |

- **Four is an upper limit for the three checks as run.** The hotspot check needs the NO2 map, which is on the laptop. It can only remove sites.
- **The city list here is a stand-in**, the GeoNames towns of the site and not the Natural Earth list of the rule. On 90 footprints of the stored 2024 table it never flagged `city_far` wrongly and missed 11, so the zero at 6,000 t or more holds. For `city_near` it missed 7 and flagged 2 wrongly. Port Talbot (5,093 t) and Fawley (3,890 t) fail only that one, so they need the real list.
- In 2017 and 2018 the only footprint of 6,000 t or more that passes the three checks is Alba Northern, offshore, in 2018. It reported 9,350 t that year and 344 t in the years before and after, which looks like a data error.
- Under 6,000 t, 5 of 33 isolated estimates passed the gates. Four sites over two years would give about one pass. Offshore platforms and Shetland were not part of any test of the method.
- 2019 is old. Plants have closed since, so only the Defra file can say who qualifies in 2023 and 2024.

So load the UK register for the site lookup, not in the hope of more satellite results.

## More US plants, to test the 40%

Under the rules as written no US plant of 6,000 t or more is left for 2023 and 2024. Two additions, fixed here:

1. **2025 as a third year** for the footprints that pass all four isolation checks.
2. **Seven isolated footprints that were left out for a code.** EPA marks their NOx mass "calculated". In 16 states every single plant has a measured share of exactly 0 in both years, so the code follows the state and not the plant. My reading is that EPA works out the mass there from the monitored rate and the heat input. That is not confirmed. `docs/decisions.md` (M4.2) says "calculated from fuel use", which would be weaker. Look it up with EPA before quoting these plants. The report gives the answer with and without them.

The rule: passes all four isolation checks, the monitors of the footprint add up to 6,000 t or more in that calendar year, under 1% of operating hours without a value, and not one of the first 66 estimates.

| Plant | Years known now |
|---|---|
| Colstrip, Montana | 2023 (7,849 t), 2024 (7,076 t) |
| Intermountain, Utah | 2024 (6,513 t) |
| Laramie River, Wyoming | 2023 (6,257 t) |
| New Madrid, Martin Lake, Shawnee, Gerald Gentleman, Thomas Hill, and the three above | 2025, if its monitors reach 6,000 t |

That is 4 estimates for certain and up to about 12. Of the 7 isolated ones of this size in the first run 4 passed, so expect 2 to 7 more passes, on top of the 7 that carry the 40% today. The same plants in another year test the method less than new plants would.

**What the outcome will mean, fixed now.** The rule of M4.4 stays: the scatter of all passing estimates against the whole footprint over the year, minus what the bootstrap explains, rounded up to the next 0.05. It is worked out with and without the seven added plants, and the larger one counts.

| Rounded excess | What follows | A gap has to be about |
|---|---|---|
| 0.45 or more | **wider**: u_sys goes up to it, however few estimates | 3.3 times at 0.45, 3.6 at 0.50 |
| 0.35 or 0.40 | **unchanged**, 0.40 | 3.0 times |
| 0.30 or less, with 12 or more estimates | **narrower** by one step, to 0.35 | 2.8 times |
| 0.30 or less, with fewer than 12 | unchanged | 3.0 times |

- The rule is harder on good news on purpose. If the true excess is today's 0.36, seven new passes would round to 0.35 or less more than half the time by luck alone, to 0.30 or less about 1 time in 4, and to 0.45 or more about 1 time in 5 (20,000 made-up runs that keep the 7 known estimates).
- If it is really 0.50, seven new passes would show it as wider only about half the time. So "unchanged" is not proof of 40%.
- Whatever comes out, the 95% upper bound of the scatter stays near 0.6 with 14 estimates (0.79 today).
- The run never edits `config.yaml`. Both published verdicts are "consistent" and would stay so with a wider figure.

## Method 1.3

- A day with wind but no usable reading is no longer counted: not in the days used, the 40 day gate, the mean wind of the fan or the bootstrap. A blind day is one with no finite value in the whole flux slice.
- The rolling windows end with the newest image the listings show had arrived, not with the site's own last clear day. 8 of the 15 European sites lost one or two windows that way.
- Checked here on the real 2024 patches of Atherinolakkos: 1.2 gives the published 10,519 t from 260 days, 1.3 gives 10,525 t from 255. No other site was computed, because their patches are only on the laptop.
- Not chosen: a stricter rule that also drops days with a gap right at the plant. There it would drop 16 days and not 5, and it is a different question from the one decided.

## Disk, downloads and time

Only from numbers recorded in the repository or measured on the copy of the data here.

| Part | Size | Based on |
|---|---|---|
| NO2 patches, 22 to 30 site years | 0.2 to 0.3 GB | 272 days take 12 MB |
| Wind, at most 16 files | about 0.6 GB (95 MB each for the big US box, 16 MB for the western one) | the null-test files of 25 to 29 MB, scaled by cells, hours and levels |
| EPA hours of 2025 | about 90 MB | 172 MB for two years |
| Method 1.3 estimates and figures | under 0.1 GB | 0.3 MB a figure |
| Earth Engine | about 1.2 of the 150 EECU-hours a month | 144.7 EECU-seconds a site year |

Have 2 GB free.

- **Method step:** about 30 minutes on the machine here (3 seconds an estimate, 2 seconds a rolling window). Not timed on the laptop. No network.
- **Earth Engine downloads:** nobody wrote down how long they take, so no figure.
- **Wind queue:** nobody can say. Each US quarter of 6,696 fields took about 1.5 hours in November, the Europe ones 2.5 to 5, and the null-test ones 6 minutes to 14 hours. For 16 files one after the other that is a day at the good rate and more than a week at the worst.

## If it stops or stalls

- **Run the same command again.** Patches, wind files and estimates that exist are kept.
- **The wind queue is silent.** The run prints `alive` every half hour and does not cancel a waiting request, because a new one goes to the back of the queue. Leave it. If you must stop, press Ctrl+C: the request being waited for is asked for again next time, the files that came in are kept.
- **A request ends with an error.** It is asked for again after 5 minutes, 20 times. If a file never comes, the run goes on with the other years, writes the report with a list under "Missing", gives no answer on the 40%, and ends with `FAILED`.
- **Earth Engine drops a call.** The call is given up after 4 minutes and the site is tried three times.
- **`holds N months of 2025, not 12`.** The pinned EPA release does not have the full year. This could not be checked here. The US step then stops. Set `next_run.us_years` in `config.yaml` to `[2023, 2024]` and run again: 4 estimates and 8 wind files are left, and write down that 2025 was dropped for this reason.
- **`another next_run is running`.** An old window is still open.

## Afterwards

1. **Empty sites.** The report must say `none` of 20 pass with 1.3. One name there and 1.3 is not published.
2. **Pass or fail changes.** Read the list of sites whose gates changed, and the table of verdicts now and with 1.3. No verdict is expected to change, but only Atherinolakkos has been computed.
3. **The windows.** All 15 European sites should end with the same month. If one does not, say so and do not publish the windows.
4. **The 40%.** Take the line "By the rule fixed before the run" as it stands. Then look at the gated US ratios for one plant that carries the scatter, and write that down without removing it.
5. **The nine European sites.** Do not publish, post or quote them.

Publishing 1.3 is a separate step after that: set `method_version: ph-emg-1.3` in `config.yaml`, then

```powershell
uv run orbyt ph validate
uv run orbyt ph null-test
uv run orbyt ph compare
uv run orbyt ph us-sites
uv run orbyt ph validation-page
uv run orbyt publish
```

then redraw the share cards, and update METHODS.md and CORRECTIONS.md with the new day counts.

## What was tested here and what was not

Tested: the choice of sites from the real tables, the dry run (it stops at the missing inputs, as it should here), method 1.3 on the real 2024 patches of Atherinolakkos, and a rehearsal of the whole run on made-up data with a wind queue that stalls and a second start that finishes it (`pipeline/tests/test_next_run.py`). Not tested: Windows, the real Earth Engine, the real CDS, the 2025 EPA file, and the publishing commands with 1.3.
