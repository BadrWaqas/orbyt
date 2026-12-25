# Frontend audit, 23 December 2026

Audited from commit ff85035, on the production build and the dev server, in headless Chromium with and without WebGL. Ranked by harm to a visitor. "Reproduced" means seen on the old build before the fix. Every fix is its own commit.

## Fixed

| # | Finding | How to see it on ff85035 | Commit |
|---|---|---|---|
| 1 | Without WebGL the map's constructor throws, React unmounts everything and `/`, `/explore`, `/story` and every facility link are black. The same if the map's chunk does not arrive. | Start Chromium with `--disable-webgl --disable-3d-apis`, or block `Globe-*.js` | f4a467f |
| 2 | 288 of 316 facilities could only be opened by clicking a marker on the canvas. The leaderboard lists 28. No keyboard path, none without the map (PLAN.md 9.10). Now one list box holds them all: seen when Tab reaches it, always there when there is no live globe. | `/explore`, press Tab | d6bcf0a |
| 3 | From the home screen, Leaderboard, then a row: the panel opens but the camera ends on the opening view and not at the facility. Entering the story from the home screen left the map interactive. Both were the dive overtaking the flight. | Map centre was 10, 28 with a Nebraska plant open. Now -101.1, 41.1 at zoom 7.5 | 3129d96 |
| 4 | Story: the wheel did nothing over the right two thirds of a desktop window (or zoomed the globe, see 3), and no key scrolled it. | `/story`, wheel over the globe, or Page Down | d18b45d |
| 5 | A five-digit estimate ran out of its column. On a 360 px phone the unit was cut off: "10,519". | `/explore?f=ph-eu-12a5336d` at 360 px | 59e8fe2 |
| 6 | Story with the findings missing or slow printed an invented figure: "one of the 0 largest reporters for , sized by". | Answer `findings.json` with a 500 | 025d1ca |
| 7 | An unknown facility link dropped the id and said nothing. A link on a slow connection showed nothing either. The prompt "Pick a facility on the globe" was hidden behind the time rail on a desktop. | `/explore?f=unknown` | 50ab9c2 |
| 8 | A phone's fourth story chapter hid its two numbers below the fold of a box with no sign that it scrolls (279 of 429 px shown). | `/story` at 360 x 740 | 66eab29 |
| 9 | Page text scrolled through the header links and made both unreadable. | `/method` at 360 px, scroll 300 px | ee2aaf8 |
| 10 | Every page was served with the home page's title, share text and canonical address, which tells a search engine they are copies of `/`. | `curl /leaderboard`, look for `canonical` | 2d3de09 |
| 11 | Reduced motion: the last story chapter played the months at 2 a second, and the story left the flipbook playing at 6 frames a second on every facility opened after it. | Reduced motion on, scroll the story, open a facility | 8cfe7bb |
| 12 | From 768 to 1099 px wide the time rail lay on top of the open panel (rail 312 to 632, panel from 376). | `/explore` at 820 px, open a facility | 2358404 |
| 13 | Closing the panel lost the keyboard focus to the page body. | Open, press Escape | 9e774fc |
| 14 | The header came after the content in the tab order, so the links followed every leaderboard row. | `/leaderboard`, press Tab | 70d28f4 |
| 15 | Closing a facility left two equal history entries, so the next Back did nothing. | Open, close, Back | 4ece559 |
| 16 | An address that does not exist showed the home screen under the wrong address. A share link whose page is gone lost its facility. | `/nope`, `/f/old-name-ph-eu-12a5336d/` | 15e43b0 |
| 17 | The leaderboard asked for `findings.json` (288 KB) a second time, with a retry that did not reach the globe. | Network panel, `/leaderboard` | b73a43b |
| 18 | At 320 px (400 percent zoom) the header links, a filter and the data page ran off the side. | `/data` at 320 px | 3ccd47b |
| 19 | Method links on the data and corrections pages reloaded the whole site. | Click one | ba4b320 |

Found by reading, fixed, and **not reproduced**: `/card/%` throws while decoding (0791488; the preview server refuses the address first), and a failed `layers.json` was remembered, so nothing could ask again (1cda663; a second request comes only from a later mount).

## Checked, no problem found

- All 316 facility panels at 360 px: they load, with no script error and no number or panel overflow.
- No sideways overflow at 360, 412, 768 and 1024 px on eight routes.
- Text tokens against the black, panel and raised surfaces: lowest contrast 4.66:1.
- With the vector map's server blocked, the globe, the NO2 layer and the markers still come up.
- Back, Forward and Escape through module, panel and leaderboard.

## Open

Checked again on 25 December. Fixed since: the story plume in reduced motion, the legend under the panel, the map credits, the request time limit and the turned phone (reproduced at 400 x 800). The gap in the rail and the points under "Not covered" are still open.

- **Story plume in reduced motion.** The code plays the daily frames there on purpose ("whatever the motion setting"). At 6 frames a second that is what the setting asks to avoid. Owner's decision.
- **Legend under the panel** from 768 to 1023 px: both sit top right, so the legend is covered while a facility is open.
- **Map credits** overlap the lower edge of the time rail at 1280 px.
- **Rail and gaps.** If a month is ever missing, the right arrow key cannot step over it. All 52 months are there today.
- **Requests have no time limit.** A stalled connection shows its loading text until the browser gives up.
- A phone turned on its side in the module keeps the globe's old size until the camera is moved (from the code, not tested).

## Not covered

- Real phones, Safari, Firefox and screen readers. Only headless Chromium was used.
- Frame rate and long-run memory: there is no GPU here. `no2Glow.ts` was not reviewed.
- How Cloudflare Pages serves the new `/leaderboard.html` and its five siblings at the short address. It works in the local preview and follows the host's documented behaviour. Check `/data` after the next deploy, since a `data/` folder has the same name.
