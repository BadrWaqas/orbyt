# UK and Norway: where current site figures can come from

Checked on 25 December 2026. The search has no UK or Norwegian sites, because their data in the EU register ends in 2019 and 2017. This page holds no emission figure of any site.

## Recommendation

| Country | Recommendation | Why |
|---|---|---|
| UK | Use the **UK PRTR** from Defra. The loader is built and waits for its first run. | Covers the whole UK to 2024, has positions and facility ids, keeps the two CO2 figures apart, open licence, same reporting rules as the EU register. |
| Norway | **Do not add it yet.** Ask the Norwegian Environment Agency for a file. | The figures are on public web pages, but no page I could read offers one file with site, year, gas, value and position. |

## The one command (UK)

```
cd pipeline
uv run orbyt register uk
```

It fetches 18 yearly XML files, 2007 to 2024, into `data/raw/uk_prtr/`. The three newest are 14 to 17 MB each. It then writes `web/public/data/v1/register-uk/`, in the same shape as `register/`, and validates the result before replacing an earlier one. `register/` is only read. `uv run orbyt publish` checks the new folder too.

**The first run is a test.** The shell used to build this could not reach gov.uk, so the loader has never read a real UK file. It was written from the E-PRTR XML manual and the UK column names. If a file has another layout, unit, coordinate system or CO2 code, the run stops, says what it found, and writes nothing.

After the first run, compare about ten sites by hand with the CSV preview pages before anyone sees them. Files under `web/public/` go online with the next deploy, even while no page reads them. Do not commit the folder until that check is done.

## UK PRTR in detail

Publisher's pages: [data downloads](https://www.gov.uk/government/publications/download-industrial-emissions-and-waste-transfer-uk-prtr-data) and [guidance](https://www.gov.uk/guidance/uk-pollutant-release-and-transfer-register-prtr-data-sets).

| Question | Answer |
|---|---|
| Latest year | 2024. Files published 30 June 2026, CSV versions added 24 July 2026. The guidance page expects each year's data about a year after that year ends. |
| Format | One XML and one CSV per year, 2007 to 2024. The loader uses the XML. |
| 2024 address | <https://assets.publishing.service.gov.uk/media/6a3d096c4c7605ab56723a63/uk_prtr_dataset_2024.xml>. All 18 addresses are in `pipeline/orbyt/sources/uk_prtr.py`. |
| Fields | Facility id and any earlier id, parent company, name, address, position, activity, pollutant, medium, yearly quantity, method, confidentiality marks |
| Units | Kilograms per year. The [E-PRTR XML manual](https://www.eionet.europa.eu/schemas/eprtr/EPRTRUserManual.pdf) allows only "KGM" as the unit. |
| Facility ids | The register's own, for example `Wales_...` or `EW_EA-...`. They are not the EU register's ids. |
| Positions | Longitude and latitude in decimal degrees |
| Thresholds, to air | 100,000 kg a year for NOx and 100 million kg for CO2, from [Annex II of the PRTR regulation](https://www.legislation.gov.uk/eur/2006/166/annex/II/2019-07-26?view=plain), the version the site already cites. Below them a gas is not listed. |
| CO2 and biomass | Two codes, `CO2` and `CO2 EXCL BIOMASS`. In the [EEA's checking rules](https://cdr.eionet.europa.eu/help/eprtr_lcp/Documents/E-PRTR_and_LCP_QAQC_V7.0.pdf) the first is the total with biomass and the second is optional. The 2024 preview has at least one site with only the second. |
| Coverage | England, Wales, Scotland, Northern Ireland and offshore installations, by a [draft implementation report](https://consult.defra.gov.uk/industrial-reporting-team/the-uk-pollutant-release-and-transfer-register-nat/supporting_documents/2025%20TC%20%20draft%20UK%20PRTR%20Implementation%20Report%20in%20accordance%20with%20Decision%20I_5.pdf) from Defra |
| Licence | [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/), stated on the download page. It suits a public student site, with a credit. The licence page itself did not load today, so read it once before launch. |

**Do not switch to the CSV files.** In the [2023](https://www.gov.uk/csv-preview/6a633033e2d191f0bc8b6e66/uk_prtr_dataset_2023.csv) and [2022](https://www.gov.uk/csv-preview/6a633033abcde513b38b6e41/uk_prtr_dataset_2022.csv) previews there is one row per site and one pollutant column, so a site's other pollutants appear to be missing. The [2024 preview](https://www.gov.uk/csv-preview/6a633033243ee000f7127f33/uk_prtr_dataset_2024.csv) has several pollutant blocks and other column names. The previews are cut short, so this was seen in part of each file.

### What the loader does

- Reads releases to air only. NOx, total CO2 and CO2 excluding biomass are three series. None is added to or stands in for another.
- A withheld quantity is absent and a reported zero stays zero.
- Leaves out a position that is blank or outside the UK and its waters.
- Joins a site's years when its id changed, unless the two ids overlap in time or two sites claim the same old id.
- Gives each site an id that cannot be mistaken for an EU one, and stops if an id is in both lookups.
- Uses the EU lookup's sector names, from the first digit of the same Annex I activity code.

### Limits to keep in mind

- `surroundings` counts UK sites only. Near the Irish border it misses sites in Ireland.
- Some CO2 totals are marked as taken from emissions trading reports. Whether biomass is in those totals cannot be told from the file.
- Defra gives a file a new address when it replaces it. The command then stops and says which page has the new link.

### What the website still needs

No page reads `register-uk/` yet. That is left until the first run has been checked. It needs:

1. `web/src/data/register.ts` to load both lookups and keep a source on each site.
2. The site page, the PDF report and the near me page to name the UK register, not the EU one, for UK sites.
3. New wording wherever the site says the UK is not included: `check/CheckPage.tsx`, `check/NotFound.tsx`, `check/SiteMap.tsx`, `check/search.ts`.
4. The credit in `web/src/app/credits.ts`, and the row in `DATA_LICENSES.md` moved to "in use".

## Other UK sources, not recommended

| Source | Latest year | Why not |
|---|---|---|
| [Environment Agency Pollution Inventory](https://data.gov.uk/dataset/pollution-inventory) | 2025, ZIP files | England only. Its page puts it under a conditional licence for internal or personal use, for one year. That does not fit a public site. |
| [Scottish Pollutant Release Inventory](https://www.sepa.org.uk/data/scottish-pollutant-release-inventory) | 2025 by its page description, 2024 in the [report I read](https://shiny.data.gov.scot/sepa/spri/report.html) | Scotland only. Its [2023 schedule](https://www.sepa.org.uk/media/3ilmizxu/spri-schedule.pdf) sets the CO2 threshold at 10 million kg, a tenth of the PRTR's, so the two lists differ. I found no direct file address. |
| [Natural Resources Wales inventory](https://cdn.cyfoethnaturiol.cymru/688081/gn25-emissions-inventory-reporting.pdf?rmode=pad) | Not checked | Wales only, and it feeds the UK PRTR. |
| [NAEI point sources](https://naei.energysecurity.gov.uk/data/maps/emissions-point-sources) | 2024, one [103 MB spreadsheet](https://naei.energysecurity.gov.uk/sites/default/files/2026-10/NAEIPointsSources_2024.xlsx) | Mixes operator reports with modelled values, so it cannot be shown as "reported by the site". |

Northern Ireland's own inventory was not looked at, because the UK PRTR includes it.

## Norway

| Source | What it has | What is missing |
|---|---|---|
| [Norske Utslipp](https://www.norskeutslipp.no/no/Landbasert-industri/?SectorID=600) | Yearly figures by company. [NOx](https://www.norskeutslipp.no/no/Komponenter/Utslipp/Nitrogenoksider/?ComponentType=utslipp&ComponentPageID=159&SectorID=600) in tonnes, [CO2](https://www.norskeutslipp.no/no/Komponenter/Utslipp/Karbondioksid-fossilt/?ComponentType=utslipp&ComponentPageID=180&SectorID=600) in thousands of tonnes, each with an Excel export of the table | The page text I got shows sector totals, not the company table. No licence, threshold or position on these pages. |
| [New agency visualisation](https://www.miljodirektoratet.no/aktuelt/datavisualisering/utslipp-fra-landbasert-industri/) | Land-based industry, 2024 and 2025 | No download, field list or licence in the page text |
| [Map service "industri"](https://kart3.miljodirektoratet.no/arcgis/rest/services/industri/MapServer/0) | Facility id and number, name, position (UTM zone 33N), latest reporting year | No emission values, only a yes or no for releases to air |
| [Open data entry](https://data.norge.no/en/datasets/34c4cd16-3dbc-329d-8333-5e2aa1dd585d) | Described as positions plus the latest reported emissions, under the Norwegian open licence (NLOD 1.0) | Its [download page](https://kartkatalog.miljodirektoratet.no/dataset/Details/60) lists no file |

Three more reasons to wait:

- **The series is split.** Since July 2026 the agency shows its larger land-based sites for [2024 and 2025 in the new tool](https://www.miljodirektoratet.no/aktuelt/fagmeldinger/2026/juli-2026/utslipp-fra-landbasert-industri-og-offshore-i-2025/), while the old site has them to 2023. Sector totals on the old site therefore drop after 2023. That is a change in coverage and not in emissions.
- **CO2 means something else.** The Norwegian component page covers fossil CO2 only. It must not go in the total CO2 column.
- **Offshore petroleum is a separate section** of Norske Utslipp.

If the owner wants Norway, ask the agency (contact on the [open data page](https://kartkatalog.miljodirektoratet.no/dataset/Details/60)) for: a yearly table of NOx and CO2 to air by `anlegg_nummer`, with fossil and biogenic CO2 marked, offshore sites included, the thresholds, and confirmation that NLOD covers it. The map service can supply positions by the same number. No loader was built, because its layout would be a guess.

## What could not be verified

- Pages were read through a fetch tool that summarises them and often returns a stored copy, some from October to December 2026. Dates and licences above are as those copies had them.
- Parts of pages that need JavaScript were not visible. The Norwegian tool may offer a download there.
- No data file was downloaded, so the number of UK sites that the lookup will hold is not known.
