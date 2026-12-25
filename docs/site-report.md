# Site report

"Download report" gives one A4 page as a PDF for any site in the register lookup. The browser makes it from the published data files. Nothing is sent anywhere.

## Using it

```tsx
import { ReportButton } from "../report/ReportButton";

<ReportButton siteId={site.id} />                          // a site page
<ReportButton siteId={subject.id} className="text-button" /> // the facility panel
```

`siteId` is the 8 character register id or the subject id (`ph-eu-a43eff1e`). For a subject outside the EU register, such as a US test site, the button draws nothing. A failed load says so on the button and can be tried again.

## Files

| File | What it does |
|---|---|
| `web/src/report/ReportButton.tsx` | The button. The only part that is in the first load. |
| `generate.ts` | Loads the data files, builds the page, starts the download. |
| `model.ts` | Every word and number of the page. No drawing, so it can be tested. |
| `draw.ts`, `text.ts`, `map.ts` | The layout, the type and the locator map. |
| `assets/` | Fonts and land shapes, made by `web/scripts/make-report-fonts.py` and `make-report-map.mjs`. |

## What is on the page, and where it comes from

- Name, place, sector, position, reported NOx and CO2: the register lookup (`data/v1/register/`).
- Satellite estimate, interval, verdict, grade: `findings.json` and the finding's detail file, as published. The page calculates no estimate of its own.
- No estimate: the reason is the site's own. A failed quality check is named. Otherwise the reason is the `no_check` value of the register lookup with its figures.
- `not_tested` is worded as "did not pass the check on nearby pollution". Every footprint of 2,000 t or more was put through the isolation checks and all that passed were run (docs/decisions.md, M5.1), so a large site with no other register source nearby can only have failed the city or hotspot check.
- CO2 and CO2 excluding biomass are separate register figures. The chart shows the first. If a site only has the second, the heading says so.
- An empty year has a hollow dot on the axis. A reported zero has a flat bar.
- The amber interval on the chart is the published 95% interval, which is sampling noise only. The text next to it gives the ratio with the method's 40% systematic uncertainty added.

The foot carries the standing line of PLAN.md 7.2 and says the page is not an official document. There is no frame, seal or signature line.

## The library

jsPDF 4.2.1 (MIT). It is maintained, embeds TrueType fonts as real text and draws vector shapes.

| Choice | Why not |
|---|---|
| pdf-lib | Last release in 2021, and needs a separate font package for accents. |
| PDFKit, pdfmake | Built for Node or larger, with a layout engine one fixed page does not need. |
| The browser's print dialog | No file name of ours, a different result in each browser, and extra steps on a phone. |
| A picture in a PDF | The text could not be selected or searched. |

Cost, compressed, all on the first press and nothing before it:

| File | Size |
|---|---|
| `generate-*.js`: jsPDF, the page code and the land shapes | 197 KB |
| Three fonts | 59 KB |

`npm run build` prints the first. The first load did not grow: the main script is 97.1 KB with and without the report.

jsPDF can also load html2canvas, DOMPurify and canvg for features this page does not use. The build writes them as separate files and no visitor downloads them.

## Fonts and alphabets

Titles and register text are Source Serif 4, the rest is Mona Sans, as on the site. Mona Sans has no Greek or Cyrillic, so a letter it lacks is set in the serif. The fonts hold Latin with accents, Greek and Cyrillic. Arabic, Hebrew and Asian scripts are not covered and would print as question marks. No site in the register needs them.

## The map

Natural Earth 1:50m, public domain. It is centred on the site, 1,000 km across, and distances from the centre are true. The ring is 20 km around the site, the area an estimate covers unless the site heads a chained group (METHODS.md 1). Crimea is drawn as part of Ukraine. Other borders are Natural Earth's own, which include Kosovo as a separate shape.

## Checks

```
cd web
npm test                                   # wording rules and numbers for every site
CHROME_PATH=... node tests/report/layout.mjs        # overflow and missing glyphs, slow
CHROME_PATH=... node tests/report/render.mjs out a43eff1e 12a5336d   # save PDFs to look at
```

After a change to the layout, render a few PDFs and look at them: `pdftoppm -r 110 -png file.pdf page`. The two browser scripts use port 4187.
