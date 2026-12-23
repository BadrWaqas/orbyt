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

**Pages.** They open under the edge of the Earth, drawn from the poster the home screen already loads. Stars are off where there is text. The header gets a dark ground once a page is scrolled.

**Site links.** Check a company, Near me, Explore, Leaderboard, Method, About. Under 900 px they are behind a Menu button. Story, Validation, Data and Corrections are in the footer.

**Check, site, near me.** The site page shows the plume of a checked site. The search page keeps its own picture, every site in Europe as a point, so the Earth is off there. Those points do not glow: they are reported figures, and only measurements glow (PLAN.md 9.1).

## Shared pieces

In `design/index.css` under "Shared pieces": `.button-primary`, `.button-secondary`, `.field`, `.chip`, `.pair` with `.pair-record` and `.pair-instrument`, `.unit`, `.notice`, `.skeleton-block`, `.data-list`. New tokens: `--limb`, `--limb-deep`, `--edge`, `--size-display`, `--size-page`, `--size-number`, `--control-h`.

## Differences from PLAN.md section 9

- The home hero is left aligned on a wide window, where 9.5 centres it. The module's hero is still centred.
- The page title is up to 56 px, where 9.3 says 36.
- The home screen draws the NO2 layer all the time. Before, it only came on in the module.
- The hero lines are on the home screen, so the module opens without them when it is entered from there.

## To check on real hardware

- Frame rate on the home screen and in the dive, on a mid-range Android phone. The NO2 layer now runs on the home screen, and the globe there is larger. If it is too slow, pass `shown: scene === "module"` to `addNo2Layer` in `globe/Globe.tsx` to go back.
- The poster (`npm run poster`) was drawn for the old home view. It still lines up, but has no NO2 and no limb light, so both arrive with the live map.
