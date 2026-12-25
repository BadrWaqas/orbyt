# Speed, round two, 25 December 2026

Less work for the phone, with the same picture. Raw numbers: `round-two.json`, from `web/scripts/work.mjs`.

**No frame rate is claimed here.** The build machine has no graphics card. M7.5 measured 32 to 39 fps in flights on a simulated phone, before the new Earth, the NO2 on the home screen and the drifting plumes. Whether flights now reach 50 fps is not known until someone runs the measurement at the end of this page.

## Before and after

`main` is the older site, `v1` is `pollution-hunter-v1`, `now` is this branch. Counted in a 412 x 915 window at pixel ratio 2, held at full quality.

| Work for one drawn frame | main | v1 | now |
|---|---|---|---|
| Draw calls, home screen turning | 32 | 26 | 22 |
| Draw calls, module turning | 309 | 297 | **22** |
| Draw calls, flight to Crete | 144 | 158 | **24** |
| Draw calls, landed, plume drifting | 28 | 28 | 25 |
| Triangles, module turning | 117,000 | 146,000 | 112,000 |
| Texture reads per pixel, halo and bloom, enlarged | 5 | 5 | 4 |
| Script time, flight, ms (noisy) | 11.6 | 13.1 | 8.4 |
| Script time, landed, ms (noisy) | 5.5 | 5.1 | 3.3 |

| While nothing changes, over 5 seconds | main | v1 | now |
|---|---|---|---|
| Animation frames asked for, still globe | 301 | 300 | **20** |
| Main thread, still globe | 392 ms | 441 ms | **29 ms** |
| Globe frames drawn behind another page, after a facility was open | 30 | 302 | **0** |
| Main thread, the same | 411 ms | 811 ms | **30 ms** |

| Memory and React | main | v1 | now |
|---|---|---|---|
| Texture memory, home screen | 10.1 MB | 22.7 MB | 22.7 MB |
| Largest texture (the day side of the Earth) | 1.3 MB | 10.7 MB | 10.7 MB |
| React updates while the globe turns | 0 | 0 | 0 |
| React updates in the 4 s of a flight | 9 | 7 | 6 |

| First load, KB (requests) | main | v1 | now |
|---|---|---|---|
| `/` | 971 (33) | 1129 (31) | 1068 (29) |
| `/explore` | 976 (34) | 1129 (31) | 1068 (29) |
| `/story` | 976 (34) | 1129 (31) | 1068 (29) |
| `/check` | not there | 375 (16) | 374 (14) |
| `/site/...` | not there | 431 (19) | 430 (17) |
| `/near` | not there | 768 (18) | 768 (16) |
| `/leaderboard` | 365 (10) | 390 (12) | 390 (11) |
| `/method` | 333 (8) | 615 (15) | 615 (13) |
| `/validation` | not there | 361 (13) | 337 (11) |
| `/data` | 334 (10) | 359 (13) | 335 (11) |
| `/about`, `/corrections` | 333 (8) | 358 (11) | 334 (9) |

JavaScript on a globe route is 542 KB, from 603 in v1 and 588 in main. A link straight to a facility is left out: how many map tiles it loads depends on how fast the machine draws. The base map's own tiles are blocked on this machine, so its bytes, draw calls and triangles are in none of these numbers.

**When each data file loads now.** `findings.json` (24 KB) with the globe, or on the leaderboard, check, site, near and method pages. `layers.json` with the globe only. A facility's detail when it opens. The register index (118 KB) on `/near`, or when the search on `/check` is used (since the page Earth: shortly after `/check` opens, so its row above is about 118 KB low). The towns (277 KB) on `/near`. Each file is asked for once a visit, where v1 asked for some of them twice at the same time. About and Corrections load no data at all.

## What changed

- **Markers.** A sort key made MapLibre draw each of about 270 markers in a call of its own. The list is now sorted before it is handed over, which gives the same order in one call for each tile. This is the largest saving.
- **Repaints.** MapLibre could keep itself awake for as long as the page was open (its label placement and its check of the globe's rounding set each other off). It came and went from run to run, more often after a facility had been open. `globe/rest.ts` ends that, and draws nothing under another page.
- **deck.gl.** Its loop asked for a frame 60 times a second for good. It now gets four a second at rest (`deckRest.ts`). A layer that did not change is no longer made again, and the drift only moves a clock.
- **Plume frames.** Decoding the 12 megapixel sheet and blurring each day ran on the page's thread, during the flight. A worker does it, one day ahead, and gives its memory back when the facility closes.
- **The drift** also rests when the facility is off screen or the camera is above zoom 5, where it moves a pixel or less.
- **Under the Earth.** The plain land colour is not drawn while the picture of the Earth covers it.
- **Downloads.** deck.gl without its WebGPU shaders and without layers the site never draws.
- **Small.** The light at the limb no longer asks for the page's layout in every frame, and the satellite on the home screen's orbit stops when it is out of sight.

## The step-down for slow devices

`globe/quality.ts`, tested in `tests/quality.test.ts`. The time between frames is measured while the globe moves. If the middle frame of three runs of 30 in a row takes over 25 ms, the globe goes down one level:

| Level | Pixel ratio, at most | Also |
|---|---|---|
| full | 2 | |
| reduced | 1.5 | |
| low | 1 | the drift rests, the panels' glass is not blurred |

It only goes down, at most twice a visit, so it cannot flicker or loop. The size changes at rest or in the slow turn, never in a flight, and the globe is redrawn in the same moment. The level is kept until the tab closes. A screen that shows only 30 frames a second, as in battery saver, is not taken for a slow device.

Run for real here, where software drawing is very slow: full, reduced after about 25 s, low after about 40 s, then no change, and low again at once after a reload.

## The same picture

v1 and this branch, drawn with motion off so both stand still. Home, module, two facilities, method and check, each on a phone and a desktop window, and one day with a strong plume. The largest difference in any pixel is 4 of 255, and most are identical. Three pairs are in `docs/screenshots/speed/`, v1 on the left. Two things are not covered: the drift in motion, whose code is the same apart from the cheaper read, and the place names, which cannot load here.

## Not done

- Texture memory is as in v1. The day side needs its size to stay sharp at pixel ratio 2.
- `/method` still loads a facility's whole sheet of days (203 KB) for 29 small pictures. A small picture made by the pipeline would do.
- `/near` loads 395 KB of lists for the example it opens with.

## Measuring a real Android phone

You need the phone, Chrome, and this branch deployed. Without a deploy: `cd web`, `npm run build`, `npx vite preview --host --port 4173`, then use `http://<laptop's address>:4173` on the same Wi-Fi.

1. Unplug the phone, turn battery saver off, close other apps, and let it cool for 5 minutes.
2. In Chrome open a **new tab** and go to `https://orbyt-earth.pages.dev/explore?meter=1&quality=full`
3. Do not touch the screen for about 45 seconds. When it says "Done", take a screenshot.
4. Do steps 2 and 3 twice more, each in a new tab. Note the middle value of "flight, near" and of "flight, far".
5. Once more in a new tab with `https://orbyt-earth.pages.dev/explore?meter=1`, without `quality=full`. The "start" and "end" lines say whether the phone stepped down.

The target is met if both middle values in step 4 are 50 or more. If they are not, but step 5 ends on "reduced" or "low" with better numbers, the step-down is doing its job. If step 5 ends on "low" and flights are still under 50, the graphics card is not the limit, and the next thing to try is fewer base map layers close in. Write down the phone's model with the numbers.
