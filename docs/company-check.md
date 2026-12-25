# Check a company

`/check` searches every European site that reported NOx or CO2 to the EU register in 2022 or later.
`/site/<name>-<id>` is one site's result: what it reported, what the satellite saw, what that means,
and how to dispute it.

## Data

Source: `F1_4_Air_Releases_Facilities.csv` of the EEA Industrial Reporting database v16.

```
cd pipeline
uv run python -m orbyt.modules.register.export              # downloads the bundle if needed
uv run python -m orbyt.modules.register.export --csv PATH   # uses a file you have
uv run python -m orbyt.modules.register.verify --csv PATH   # checks the result, see below
uv run python -m orbyt.core.publish --types                 # validates, writes schemas and types
```

Run the export again after every change to `findings.json`: `ph_id` and `part_of` point into it, and
publish refuses a link to a finding that is not there.

| File under `/data/v1/register/` | Content |
|---|---|
| `index.json` | 2,660 rows, about 130 KB compressed. The site loads it shortly after the page, or with the first letter when the browser is set to save data |
| `sites/<xx>.json` | 256 files by the first two characters of the id, about 13 KB at most. Full yearly series |

The shape is in `core/contracts.py` (`RegisterIndex`, `RegisterDetail`). The loader is
`web/src/data/register.ts`. The id is the hash part of the `ph-eu-<hash>` subject ids.

Rules the export keeps:

- "Carbon dioxide (CO2)" and "Carbon dioxide (CO2) excluding biomass" are separate series. They are
  never added and one never replaces the other. In 14 site-years since 2022 only the second exists, and
  the page then says that no total CO2 was reported.
- A year without a report is absent, a gas never reported is null, and a reported zero stays zero.
- The latest NOx and the latest CO2 can be from different years. Each carries its own year.
- Values are the register's own. Nothing is corrected.

## Figures that stand out

Some values in the register are far out of line: one French waste site reports 15,249,999.872 t of
CO2 for 2023 and nothing for any other year. The register has no flag for this and `eea.py` has no list
of known errors, so the export marks a value since 2022 when either holds:

- it is more than 10 times the median of the site's other years, with at least 3 of them;
- it is less than a hundredth of that median. Several sites filed CO2 near a thousandth of their usual
  figure (Elkem Ísland 362 t against 346,500), which looks like thousand tonnes entered as tonnes. A
  reported zero is never marked. A plant that is closing down can be marked, so the page says it may be real;
- there are fewer other years and it is above the 99th percentile of its sector for that gas.

This marks years at 31 sites. The value is shown as filed, with a sentence that it may be real or a slip.
The limits are in `modules/register/config.yaml`. They are an editorial choice, not a statistic.

## Why a site has no satellite check

A number appears only when `findings.json` has a published estimate. Otherwise the export gives one
reason, from the register and the limits in `pollution_hunter/config.yaml`:

| Reason | Rule | Sites |
|---|---|---|
| `part_of_tested` | Counted in the 20 km footprint of a site that was tested | 38 |
| `no_recent_nox` | No NOx since 2022 | 474 |
| `no_location` | The register gives no coordinates | 7 |
| `too_small` | All NOx within 20 km is under 6,000 t | 1,984 |
| `near_others` | Others within 20 km exceed a quarter of the site's NOx, or a source 20 to 60 km away exceeds a quarter of the footprint | 151 |
| `not_tested` | None of the above | 6 |

The counts include the 15 sites with a published estimate or an inconclusive test, whose finding is shown
in place of the reason. The city and NO2 map checks of `candidates.py` need data this step does not read. A
`not_tested` site with a 2024 figure can only have failed one of them, so its page says "Too close to other
pollution to check".

## Search

`web/src/check/search.ts`, tested on the published index by `npm test` in `web/`. It folds accents,
case, Greek and Cyrillic, knows common English city names, and allows one wrong letter from 5 letters
and two from 8, only when nothing matches as typed. Order: best match, then name. The visitor can switch
to the largest reported NOx, which orders by each site's latest figure, whatever its year. The page never
gives a site a rank.

Sites that share a word in their name are listed as "22 sites with 'holcim' in the name", with a line
saying it is a text match and not an ownership list. No total is shown for a name.

## Reporting limits quoted when nothing is found

NOx 100,000 kg a year and CO2 100 million kg a year, releases to air: Regulation (EC) No 166/2006, Annex
II, column 1a. Read on 23 December 2026 at
<https://www.legislation.gov.uk/eur/2006/166/annex/II/2019-07-26>. The other conditions (a listed
activity above its capacity threshold) are described at
<https://industry.eea.europa.eu/industrial-emissions/about>. Regulation (EU) 2024/1244 replaces the 2006
one for later reporting years, so check the limits again when the next release is loaded.

The UK's last year in v16 is 2019 and Norway's is 2017, so both are outside the search. The page says so.

## Checks done on 23 December 2026

- `verify.py` reads the CSV again with Python's `csv` module, without the export's DuckDB query. 80 random
  values (seeds 1 and 2) matched, and so did the list of sites and the years of every series (64,446
  yearly rows).
- The latest NOx agrees with every single-site finding in `findings.json`. For clusters the finding holds
  the 20 km total and this lookup holds the site's own figure. No published number changed.

## Share pages

`web/scripts/make-site-pages.mjs` writes `dist/site/<slug>.html` for each site with its own title,
description and picture. The picture, `dist/img/site/<id>.png`, is drawn in the same step
([share-cards.md](share-cards.md)). The host has to serve `/site/<slug>` from `<slug>.html`. Without that the
app shell still opens the right site, but the link shows the home picture.
