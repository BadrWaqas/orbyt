# Visual pass (M7.6)

What changed in how the site looks, why, and what was left alone. The rules are PLAN.md section 9. Pictures are in `docs/screenshots/visual/`: files named `before-after` have the old screen on the left.

All screenshots were taken with a software renderer and without the vector base map (its host is blocked on the build machine). Coastlines, borders and place names are missing from the globe in them, and they say nothing about frame rate.

## What was wrong

| Screen | Problem |
|---|---|
| Home | Six equal cards round a dim grey globe. PLAN.md 9.1 rules out card grids. The plumes, the loudest thing the site has, were switched off here, and nothing said what the site does. |
| Facility panel | The plume picture was below the fold. "10,519 t" ran past the panel's edge. The gap bar was a hairline. The rolling estimates were published but never drawn. |
| Leaderboard | A plain grey table where nothing looked reported or measured. On a phone it was cut off at the right. Stars showed through the figures. |
| Method, Data, About | Text on black. Bullets beside boxed links, and a monospace face the plan does not allow. |

## What was done

**Home.** The Earth is large, to the right on a wide window and at the top on a phone, with the NO2 glowing from the start. The two hero lines set the two voices, one sentence says what the site does, and three buttons say what to do. Under them is one real check. It shows the full interval (0.6 to 3.1 times reported), because that is the one the verdict rests on: the narrower sampling interval next to "Consistent with reported" read as a contradiction. The planned modules are one quiet line.

**Light at the limb.** One CSS picture behind the map, moved and scaled to the globe by `globe/limb.ts`. It costs one transform a frame, fades out as the camera goes in and is then hidden.

**Facility panel.** The site's own averaged plume runs edge to edge under the name, then the number pair, then the verdict as the largest line, then a gap bar with a thick interval, a dot and a line in the record's colour at 1x. `EstimateSeries` draws the reported steps and the rolling 12-month estimates on one axis.

**Leaderboard.** Reported figures are in the serif, estimates in amber. All ratios share one axis down the page, so the column reads as a chart. Under 1024 px each source is a block; table roles are kept for screen readers. Loading, error and empty states say what to do.

**Method.** Each step stands beside the data of one real check: 24 of its days, five days turned to the wind, the average, the fit and the result. The five turned days were picked because their plumes are easy to see, and the caption says so.

**Pages.** Replaced in December by the Earth beside the pages, below.

**Site links.** Check a company, Near me, Globe, Results, How it works, About. Under 900 px they are behind a Menu button, with Method and Data. How it works, Method, Validation, Data and Corrections are in the footer.

**Site.** The site page shows the plume of a checked site.

## One Earth beside every page (December)

Before and after pictures are in `docs/screenshots/polish/`, the old screen on the left.

- **What it is.** `web/src/earth/` paints the same Earth as the globe (same night tiles, same day picture, same sun) on a 2D canvas. Each page turns it to the place it is about: a site page to the site, with a ring on it, validation to the United States, results to the checked sites. From one page to the next it turns, and from the home screen it moves up from where that Earth stood.
- **What it costs.** No WebGL and no graphics card. It paints only while it turns (small, about 90,000 pixels a frame, 6 ms on the build machine) and once in full at rest, in pieces of 7 ms. It never paints while the globe is on screen. The first page loads up to about 0.6 MB of pictures the globe also uses, sharper ones for close views.
- **Without it.** No pictures, no script chunk or a slow connection: the page stands on black. Reduced motion: it cuts from place to place.
- **Check a company.** Every site of the register is a point at its own coordinates, all the same size. A search lights the ones it found and the Earth comes closer. City lights are turned down there, so they are not taken for sites. The register lookup (130 KB) now loads shortly after the page, unless the browser is set to save data.
- **Text column.** All pages start at the left on one line, as the home screen and the search do.
- **Globe.** "Explore the globe" arrives over Europe instead of the whole Earth, and stays still there. Sea and land close in are lighter. A link straight to the globe still opens with the whole Earth and the hero lines.
- **Phone.** The day of an open facility's plume is two short lines in the header, clear of the plume. The panel gives the two numbers and the verdict before its picture.
- **How it works.** The third card shows the averaged plume and the fourth the gap bar. The first card says to scroll on a phone, and the last card stops in place.

## Shared pieces

In `design/index.css` under "Shared pieces": `.button-primary`, `.button-secondary`, `.field`, `.chip`, `.pair` with `.pair-record` and `.pair-instrument`, `.unit`, `.notice`, `.skeleton-block`. New tokens: `--limb`, `--limb-deep`, `--edge`, `--size-display`, `--size-page`, `--size-number`, `--control-h`.

## Differences from PLAN.md section 9

- The home hero is left aligned on a wide window, where 9.5 centres it. The module's hero is still centred.
- The page title is up to 56 px, where 9.3 says 36.
- The home screen draws the NO2 layer all the time. Before, it only came on in the module.
- The hero lines are on the home screen, so the module opens without them when it is entered from there.

## To check on real hardware

- Frame rate on the home screen and in the dive, on a mid-range Android phone. The NO2 layer now runs on the home screen, and the globe there is larger. If it is too slow, pass `shown: scene === "module"` to `addNo2Layer` in `globe/Globe.tsx` to go back.
- The poster (`npm run poster`) was drawn for the old home view. It still lines up, but has no NO2 and no limb light, so both arrive with the live map.
