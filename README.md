# Orbyt Earth

Orbyt Earth puts what was officially reported next to what a satellite measured, and shows the gap on a 3D globe. The first module, Pollution Hunter, takes the NOx emissions that European facilities report to the EU register and compares them with satellite-based estimates made from the same sites' NO2 plumes.

Live: https://orbyt-earth.pages.dev

I am Badr Waqas, a Data Science student at National College of Ireland. This is an independent student project. The estimates are uncertain and are not findings of non-compliance.

![The home screen: the Earth from orbit, three ways in, and one real check](docs/screenshots/2026-12-25/home.jpg)

![Share card for Atherinolakkos Power Station, 2024: reported 7,600 t, satellite estimate 10,519 t, consistent with reported, grade C](web/public/img/share/ph-eu-12a5336d-2024.jpg)

*Atherinolakkos, 2024. The interval under the estimate (9,015 to 12,554 t) covers sampling noise only. With the systematic uncertainty added, the ratio is 1.4 with an interval of 0.6 to 3.1, which is why the verdict is "consistent with reported".*

![The time rail set to February 2025, with NO2 over West and Central Africa](docs/screenshots/2026-11-16/05-time-rail-scrubbed.jpg)

*Monthly NO2 from July 2022 to October 2026. This is February 2025 over West and Central Africa.*

## Where it stands

As of 25 December 2026, data version 2026-12, method `ph-emg-1.2`.

| | |
|---|---|
| European facilities on the globe | 303, with their reported NOx (2024 for 269 of them, an earlier year for the rest) |
| European sites checked with the satellite | 15 |
| Verdicts | 2, both "consistent with reported", both grade C (the lowest) |
| Inconclusive | 13, because at least one quality check failed |
| US power plant sites on the globe for testing | 13, 4 of them with a satellite estimate |
| Sites you can look up, with every year they reported | 2,660 that reported NOx or CO2 since 2022. CO2 is shown as reported and is not checked by satellite |
| Modules live | 1 of 6. The other five are marked "soon" and have no data |

The site has a search for a company or site, a page of what is near a town, a one-page PDF report for each site, the globe with monthly NO2, a results page, a one-minute tour, a story about one plant on Crete, and pages for the method, the test against US monitors, the data files and corrections.

So this is mostly a method, a test of the method, and an honest list of places where it does not work yet. No site has been flagged as higher or lower than reported.

Still to do ([docs/plan-status.md](docs/plan-status.md) has every task):

- Test more US plants above 6,000 t a year, to pin down the uncertainty.
- Try the site on a real mid-range phone. So far it has only been measured on a simulated one, where flights ran below the 50 frames a second I was aiming for ([docs/perf/m7.5.md](docs/perf/m7.5.md)).
- Automate the pipeline. I run it by hand on my laptop.

## How it works

1. Sentinel-5P passes over each site about once a day, around 13:30 local time. I keep the clear days with wind of at least 2 m/s.
2. Each day's NO2 image is rotated so the wind blows the same way, then all the days are averaged. The plume stays and much of the noise cancels.
3. A curve fitted to the averaged plume gives an emission rate and the lifetime of NO2 in the air.
4. The estimate has to pass five quality checks. If one fails, the site shows "inconclusive" and no number.
5. An estimate that passes is compared with the reported total for the same area and year. A site is only called higher or lower when the whole interval clears a margin in two separate years. In practice the gap has to be about 3 times.

The constants, their sources and the reasoning are in [METHODS.md](METHODS.md).

## Architecture

There is no server and no online database. A Python pipeline writes files, the files are committed, and the site is static.

```mermaid
flowchart TB
  subgraph data["Public data"]
    s5p["Sentinel-5P NO2<br/>(Google Earth Engine)"]
    era5["ERA5 wind<br/>(Earth Engine, Climate Data Store)"]
    eea["EEA Industrial Reporting v16<br/>(reported NOx, Europe)"]
    epa["EPA stack monitors and inventory<br/>(US)"]
  end

  subgraph pipe["pipeline/orbyt (Python, run by hand)"]
    choose["candidates.py, eu_set.py<br/>choose isolated sites"]
    extract["extract.py<br/>daily NO2 patches"]
    observe["observe.py, windows.py, core_math.py<br/>rotate, stack, fit, quality checks"]
    validate["validate.py<br/>test against US monitors"]
    config["config.yaml<br/>constants and thresholds"]
    compare["compare.py, core/verdict.py<br/>ratio, verdict, grade"]
    uspub["us_public.py<br/>US test sites"]
    evidence["evidence.py<br/>plume images"]
    layers["grids.py, layers.py<br/>annual and monthly map tiles"]
    publish["core/publish.py<br/>validate against the schemas"]
  end

  subgraph files["web/public (static files in git)"]
    json["data/v1<br/>JSON, CSV, Parquet"]
    img["img<br/>plume images, share cards"]
    tiles["tiles<br/>NO2, night lights"]
  end

  site["web/src (React, MapLibre, deck.gl)<br/>built by Vite, hosted on Cloudflare Pages"]

  eea --> choose --> extract
  eea -- "sources/eea.py: reported figures" --> json
  s5p --> extract --> observe
  era5 --> observe
  config --> observe
  observe --> compare
  eea --> compare
  config --> compare
  observe --> validate
  epa --> validate
  validate -. "uncertainty, set by hand" .-> config
  validate --> uspub
  compare --> evidence
  uspub --> evidence
  compare --> json
  uspub --> json
  evidence --> img
  publish -- "checks, adds manifest and CSV" --> json
  s5p --> layers --> tiles
  json --> site
  img --> site
  tiles --> site
```

The shape of the JSON is defined once, as Pydantic models. The JSON Schemas and the site's TypeScript types are generated from them ([docs/contract.md](docs/contract.md)).

Stack: Python 3.12, NumPy, SciPy, DuckDB, Pydantic. React, TypeScript, Vite, Tailwind CSS, MapLibre GL JS, deck.gl.

## Does the method work?

Partly. I tested it on 33 US power plant sites where the stacks measure NOx every hour, for 2023 and 2024. That gives 66 estimates.

- **Only 7 of the 66 passed every quality check.** None of the 25 at sites under 4,000 t a year passed, 1 of 20 between 4,000 and 6,000 t, and 6 of 21 at 6,000 t or more. The practical floor is about 6,000 t.
- **Those 7 average 0.91 times the known NOx in the area** at the same hours (monitors plus the EPA inventory for sources without monitors). The standard error is 0.14 in log terms, so I cannot tell that from no bias at all.
- **One by one they are much less exact**, from 0.56 to 1.67 times the known total. The scatter is 0.37 in log terms and the correlation is 0.66.

![Satellite estimates against US stack monitors: filled markers passed every check, open markers failed at least one](docs/validation/validation_500m.png)

What to keep in mind:

- Seven points is a small sample. The scatter over the calendar year is 0.41, but seven points only show that it is below about 0.8 (one-sided 95% bound). The 40% systematic uncertainty used for verdicts rests on this.
- Against the monitors alone, all 7 together miss the targets I set (bias within 20%, correlation above 0.7): the bias is +26% and the correlation is 0.13. One site causes most of that. It has refineries and chemical plants nearby that the monitors do not cover, and its estimate is 4.7 times the monitors. The 6 estimates from the well isolated sites do meet both targets (+6%, 0.83).
- The wind level (500 m) was chosen with these same US sites. They are not an independent test of that choice.
- At 20 places with no large source on record, 0 passed every check, with the wind level the method uses now and with the older one. That still allows a false alarm rate of up to about 14% (95% bound). One place failed only one check, and the rejected numbers go up to 44,900 t, so the checks matter.
- Europe has only 2 verdicts, so it says almost nothing about how the method does there. The US plants have tall stacks, and a low stack on a coast may behave differently.

Every estimate, passed or failed, is in [docs/validation](docs/validation/validation_summary.md).

## Run it

The site needs Node 24. The data it shows is in the repo, so no keys are needed. The base map comes from OpenFreeMap over the network.

```
git clone https://github.com/BadrWaqas/orbyt.git
cd orbyt/web
npm ci
npm run dev
```

Then open the address it prints, normally http://localhost:5173. For the production build:

```
npm run build
npm run preview
```

`npm test` runs the web tests.

After a build, `npm run test:browser` checks the site in a real browser, with every outside host blocked.
Get the browser once with `npx playwright-core install --only-shell chromium`, or name your own in `CHROME_PATH`.

The pipeline tests need [uv](https://docs.astral.sh/uv/), which fetches Python 3.12 if you do not have it. They run without keys and without the raw data:

```
cd orbyt/pipeline
uv sync --locked
uv run ruff check .
uv run pytest -q
```

Making the estimates again is a bigger job. The raw data is not in the repo. You need your own Google Earth Engine project (set `PROJECT` in `pipeline/orbyt/sources/gee.py`) and a Copernicus Climate Data Store key, and the wind for Europe alone spent days in the queue. Each module in `pipeline/orbyt` starts with the command that runs it.

## Where things are

| | |
|---|---|
| [METHODS.md](METHODS.md) | The method, constants, validation and limits |
| [docs/validation](docs/validation) | Validation tables and figures, and the empty-site test |
| [docs/decisions.md](docs/decisions.md) | What was decided, when and why |
| [DATA_LICENSES.md](DATA_LICENSES.md) | Terms and credits of every data source |
| [docs/plan-status.md](docs/plan-status.md) | Every task of the plan, checked against the code |
| [docs/owner-decisions.md](docs/owner-decisions.md) | What is waiting for a decision |
| [PLAN.md](PLAN.md) | The build plan |

The code is under the [MIT licence](LICENSE). The data sources keep their own terms.

Contains modified Copernicus Sentinel data 2022 to 2026 and modified Copernicus Climate Change Service information 2022 to 2026. Neither the European Commission nor ECMWF is responsible for any use of it. Reported emissions: European Environment Agency. US data: US EPA, with the monitor series read from PUDL (Catalyst Cooperative, CC BY 4.0).
