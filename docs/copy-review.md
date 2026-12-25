# Copy review (M8.1), 23 December 2026

Every public sentence was read against PLAN.md 7.2 (naming rules) and 9.9 (voice): the UI, story, method, data, about and corrections pages, meta tags, share pages and cards, README, METHODS.md and DATA_LICENSES.md. Numbers were checked against `web/public/data/v1` (data version 2026-11, `ph-emg-1.2`) and `docs/validation`. This is not legal advice.

No banned word from rule 3 is used about any operator. The verdict labels match rule 2 on every published finding. The standing line and contact address are in the footer of the five text pages, but not on the globe views (listed below).

## Fixed

| Where | It said | Problem | Now |
|---|---|---|---|
| `story/chapters.json`, chapter 4 | "Most checks come out consistent with what was reported." | False. Of 15 European sites, 2 are consistent and 13 inconclusive. | Most checks so far are inconclusive, and the few verdicts are consistent. |
| Chapter 1 | "every power station, refinery and city leaves a mark" | Contradicts the practical floor of about 6,000 t. | Big cities and industrial areas stand out. |
| Chapter 2 | "{reporters} largest reporters for {year}" | 303 is right, but 34 of them have an earlier year. The rings also include 13 US sites. | "large reporters", "{year} for most", "over Europe". |
| Chapter 3 | "shows up", "the noise cancels", "gives the emission rate" | Too certain. | "can show up", "much of the noise", "an estimate of". |
| Chapter 5 | Plumes "grow where new plants start up and fade where old ones close" | Nothing published shows this. Winter against summer over Europe does hold in the published tiles (January and July compared, 2022 to 2026). | Only the seasonal claim is kept. |
| Chapter 5 | "open any site to see what the satellite saw there" | Only 6 sites have plume images. | "where a check passed". |
| `Story.tsx`, number pair | Interval with no label | It covers sampling noise only. | "95% sampling interval". |
| `MethodBody.tsx`, how we tested it | "Those seven agreed with the monitors with no bias we could detect" | Against the monitors alone the seven read 1.20 times (geometric mean) with a log scatter of 0.70. The 0.91 result is against monitors plus the EPA inventory (V1f). | Says what they were compared with, and gives 0.91. |
| Same | "33 US power plants" | They are 33 footprints, some with several plants. | "power plant sites". |
| Same | 40% is "measured" | It is an excess scatter of 0.36, rounded up. | "set from a test", and the rounding is stated. |
| Same | "It estimates the NOx a source released in a year", then "It is not the annual total" | Contradicts itself. | "a NOx emission rate in tonnes a year". |
| Same, verdicts | One year clearing the bar was not covered | `core/verdict.py` returns inconclusive for it. | Stated. |
| `DataBody.tsx` | "Each facility with a satellite estimate also has a detail file" | All 316 findings have one. | Each facility. |
| Same | "one row for each facility and year" | There is one row per facility. | "for the year in the period column". |
| Same | "you can use them for anything", "open data terms", "public domain" | Settles licence questions the sources do not settle. PUDL and the EPA inventory had no credit here. | Keep the credits, each source keeps its terms. PUDL and the inventory added. |
| `credits.ts`, `no2.ts` | Copernicus credits for 2024 | The map layers and rolling estimates cover July 2022 to October 2026. `layers.json` already says 2022 to 2026. | 2022 to 2026. |
| `credits.ts`, night lights | Short credit | `DATA_LICENSES.md` said the full NASA credit was in the footer. It was not. | Full credit in the footer. |
| `FacilityPanel.tsx` | "No estimate yet" | Suggests one is coming. Most of these sites will not get one, and 13 were checked and failed. | "No estimate". |
| Same | Estimates "scatter by about 40% more than that" | Reads as 1.4 times wider. | "we add a further 40% systematic uncertainty". |
| `ValidationCheck.tsx` | Below 6,000 t "a satellite number here is unlikely" | Shown right beside a number at Los Guinchos and Thomas Hill. | "read any satellite number here with extra care". |
| `Leaderboard.tsx` | Estimates in tonnes without an interval | Rule 4. | Interval under each, and a note on which intervals hold the 40%. |
| `PlumeProfile.tsx`, screen reader text | Estimate without an interval | Rule 4. | Interval added. |
| `Flipbook.tsx` | "One frame for each clear day" | Atherinolakkos has 208 frames for 260 days used. | "each day with a clear enough view". |
| `ShareCard.tsx` | "95% interval", "No estimate yet" | As above. | "95% sampling interval", "No estimate". The pictures are not redrawn, see below. |
| `METHODS.md` 4 | Failed estimates are published "never as a number" | They are in `docs/validation`, section 10 and the US detail files. | Says so. |
| `METHODS.md` 7 | Bias "inside 20% for every gated set" | Both tiers against the monitors alone is +26%. | Corrected, with the cause. |
| `METHODS.md` 7, point 3 | 100 m and 500 m figures compared directly | They do not use the same reference. The 100 m ones reproduce with V1f, the 500 m ones (1.9, 1.10, 1.26) with V2f. With V1f the 500 m ones are 1.9, 1.05 and 1.20. | The references are named. No number was changed. |
| `METHODS.md` 7 | References "span a factor of about 2.5" | It is 2.8 for the pooled set. | "less than a factor of 3". |
| `README.md` | Panel screenshot with 9,124 t | A `ph-emg-1.1` number. The published one is 10,519 t. | Replaced by the current share card. |
| `README.md` | Time rail "over Europe" | The picture shows West and Central Africa. | Caption corrected. |
| `DATA_LICENSES.md` | ERA5 under the Licence to use Copernicus Products | The [data store page](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-pressure-levels) lists CC-BY, and [ECMWF announced the change](https://forum.ecmwf.int/t/cc-by-licence-to-replace-licence-to-use-copernicus-products-on-02-july-2025/13464). | Updated, credit kept. |
| Same | Natural Earth, Copernicus DEM and the Beirle paper missing | All three are used by the pipeline. | Rows added. |

**Update, 25 December.** Fixed since this review: the share page text, CORRECTIONS.md with the November change, the verdict and reason at inconclusive sites, the data version and date in the panel, and "reported" for US monitors. The share pictures still carry the old wording. What needs a decision is in `owner-decisions.md`.

## Not fixed: outside this task's files

1. **`web/scripts/make-share-pages.mjs`** writes the text under every shared link. It still says "95% interval" (make it "95% sampling interval") and "No satellite estimate yet." (make it "No satellite estimate."). The picture's alt text gives the estimate with no interval. For the 13 inconclusive sites it should say "Inconclusive: a quality check failed." **Done on 25 December** in `web/scripts/share-words.mjs`, with a test.
2. **Share pictures.** The numbers on the card checked (Atherinolakkos) are current, but every facility picture carries the old wording. Run `npm run share:cards`, look at them, then raise `CARD_VERSION`.
3. **`CORRECTIONS.md`** says "Nothing has been published yet". The site is live. See the first decision below.

## Not fixed: needs a layout or code change

1. The 13 inconclusive sites show "No estimate" in the panel, with no verdict and no reason. `VerdictBlock` returns nothing when there is no estimate. The reason is in each detail file (`comparison.verdict_reason`).
2. Rule 6: the panel does not show the data version or the date a figure was computed.
3. Rule 5: the leaderboard, share pages and cards use a short display name for some sites. Only the panel adds the register's own name.
4. US figures are stack monitor measurements, but the leaderboard column says "Reported" and the gap bar says "x reported".
5. The label on the curve shows the estimate without its interval. Adding it covers the curve at panel width (tried and taken out).
6. On a 390 px phone the number pair in story chapter 4 is below the card's visible part. It was before this review too.
7. "Nothing to compare" is a sixth verdict label, not in rule 2. No published finding uses it today.
8. Story chapter 4 now says most checks are inconclusive. That is fixed text, so read it again whenever the data changes.
9. Rules 8 and 9: the home screen, the globe and the story have no footer, so no standing line and no contact address. The story now has one sentence saying an estimate is not a finding of non-compliance.
10. `docs/screenshots/2026-11-16` pictures 07 and 11 show the old 9,124 t. Do not use them for the launch.

## For the owner to decide

1. **Log the November change?** The switch to `ph-emg-1.2` on 20 November changed figures on the live site: Atherinolakkos went from 9,124 to 10,519 t, and Melilla from "Consistent with reported" to "Inconclusive". The corrections page says none have been published. Rule 8 suggests an entry, even though it was a method change and not a mistake.
2. **Legal review.** PLAN.md 7.2 asks for one before launch. It has not been done as far as the repo shows.
3. **ERA5.** Is the older credit enough under CC-BY, or should the dataset DOI be cited as well?
4. **EEA.** The [legal notice](https://www.eea.europa.eu/en/legal-notice) gives CC BY 4.0 as the general rule. The [dataset page](https://www.eea.europa.eu/en/datahub/datahubitem-view/9405f714-8015-4b5b-a63c-280b82861b3d) states no licence. Ask the EEA if you want it in writing.
5. **Copernicus DEM.** Its [terms](https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_DEM_GLO30_2024_1) ask for a long notice on adapted data. The site publishes only a terrain flag made from it, and no notice.
6. **The downloads.** No licence is stated for the project's own data files. MIT covers the code only.
7. **Failed US estimates** are in the public detail files as numbers, marked `passed: false`. The site does not show them. Keep them for openness, or take them out?
8. **Replies.** The corrections page promises that operators' replies are published next to the finding. The data contract has no field for one.

## Checked against the source

- NOx/NO2 of 1.38, correction of 1.61 and wind at 500 m: [Beirle et al. 2023](https://essd.copernicus.org/articles/15/3051/2023/).
- Sentinel wording for modified data: [Copernicus Sentinel licence](https://ads.atmosphere.copernicus.eu/licences/ec-sentinel). It does not say which year to put.
- [OpenFreeMap](https://openfreemap.org) credit, added by MapLibre itself. [PUDL](https://github.com/catalyst-cooperative/pudl) data under CC BY 4.0. [GIBS](https://nasa-gibs.github.io/gibs-api-docs) acknowledgement. [Black Marble 2016](https://svs.gsfc.nasa.gov/30876) names.
- Not reached: ESA's own copy of the Sentinel legal notice. Not checked on the EPA's pages: its credit wording and the inventory's terms.
