# Share pictures

What a link shows when it is posted. The tags have to be in the page's own HTML file, because a crawler
reads the file and does not run the app.

| Address | Picture | Made by | Kept in the repo |
|---|---|---|---|
| `/site/<name>-<id>`, 2,660 pages | `img/site/<id>.png` | `make-site-pages.mjs`, in the build | no |
| `/check`, `/near`, `/validation`, `/leaderboard` (Results), `/the-plume-that-disappeared` | `img/page/<name>.png` | `make-share-pages.mjs`, in the build | no |
| `/f/<slug>/`, 316 findings | `img/share/<id>.jpg` | `npm run share:cards`, with a browser | yes |
| `/`, `/story`, `/method`, `/data`, `/about`, `/corrections` | `img/share/home.jpg` | the same | yes |

A search inside a page (`/near?town=...`, `/check?q=...`) gets the picture of the page. The host is static
and cannot read the query. The `/near` picture always shows Rotterdam, the page's own example.

## How the drawn pictures work

`web/scripts/cards/` builds an SVG from the published data and turns it into a PNG with
`@resvg/resvg-js` 2.6.2, a build tool that needs no browser. No picture is committed, so it cannot fall
behind the data.

| File | Does |
|---|---|
| `data.mjs` | loads the published files |
| `site.mjs`, `pages.mjs` | lay out a card, and write its title, description and alternative text |
| `map.mjs` | the map round a site, from the site report's `land.json` |
| `text.mjs` | measures and breaks text, using the site report's fonts |
| `ink.mjs`, `render.mjs` | the colours, and SVG to PNG |
| `draw.mjs` | runs the drawing on all processors and keeps the results for the next build |

Drawn pictures are kept in `web/node_modules/.cache/orbyt-cards/`. One is drawn again only when its
content, the fonts or the drawing code change. Its address ends in `?v=` and a code from the same content,
so a preview service that keeps pictures by address fetches a changed one again.

## Count, size and time

Cloudflare Pages allows 20,000 files on the free plan and 25 MiB a file.

| | Before | Now |
|---|---|---|
| Files in `dist` | 9,572 | 12,244 |
| Size of `dist` | about 104 MB | 177 MB |

That leaves 7,756 files. The largest file is 1.3 MB. Megabytes are millions of bytes of content. The 2,665 new pictures take 73 MB, 27 KB each and 44 KB at most.

| Build | Processor time | Clock |
|---|---|---|
| before | 5 s | 6 s |
| nothing kept, all pictures drawn | 99 s | 1 min 36 s |
| all pictures kept from the last build | 18 s | 49 s |

Measured on 2 processors shared with other jobs. With about 20 jobs waiting, the full draw took 7 minutes on
the clock. A fresh checkout, such as a hosting build, always draws all of them.

The card is flat areas and a few inks, so a PNG with a fixed palette of 16 colours stays sharp and small.
With 64 colours the pictures were a quarter larger. WebP would be smaller, but it was not confirmed that
every preview service reads it. One picture for each country or sector would save files, but could not show
a site's figures.

## The finding pictures

All 316 were redrawn on 25 December 2026, with the home picture, and `CARD_VERSION` is 3. A site whose check
failed says "Inconclusive". A figure for a group says "By 4 neighbouring sites together", and never "within
20 km", because two groups reach further than that. Names over 50 characters are set smaller and no longer cut.
On the pictures with an estimate the explanation under the gap bar is left out, and the ratio with its interval
stands beside the verdict. To redraw with a browser of your own: `ORBYT_BROWSER=/path/to/chrome npm run share:cards`.

## The Crete picture

`/the-plume-that-disappeared` shows every 12-month estimate with its interval and marks the periods without one.
It says that the reason for the fall is not known. It uses the story's own `creteFacts`: when the data no
longer tells the story, there is no such picture and the page falls back to the home one.

## What a site picture says

- Name and place. The name is never cut: it gets smaller, and the longest (146 characters) takes four lines.
  Towns in capitals are set in ordinary case, as on the page.
- The latest reported NOx and total CO2, each with its own year. "Last reported for 2007" when the site has
  newer figures for the other gas. A missing figure says "Not reported". A reported zero of NOx says so.
- Under every CO2 figure: "Reported by the site. Orbyt does not check CO2 by satellite."
- "May be a slip in the register" where the register export marks the latest value as unusual: 9 sites, 10
  figures. The link text says that it may be real or a slip.
- The satellite result only for the 15 sites that have one: 2 with an estimate and its interval, 13
  inconclusive with no number. Where a check covers several sites together, it says how many. The other
  2,645 say "No satellite check of its own" and that Orbyt has not checked the figures.
- A map with the site in the middle and its country lighter. The 8 sites without coordinates say so.

Bulgarian town names are in Cyrillic in the register and stay so. Mona Sans has no Cyrillic, so the place is
set in the serif, which has. A letter that no font has stops the build.

## Checks

`npm test` lays out all 2,660 site cards and checks each against the index: both figures and years, the CO2
sentence, the satellite result against `findings.json`, the flags, that the whole name is there and that no
text runs out of its column.

On 25 December 2026, 36 site cards were also looked at one by one: both sites with an estimate, 4
inconclusive ones, all 9 flagged ones, the 4 longest names, Polish, Bulgarian and Greek ones, a withheld name,
no location, a reported zero, under 1 t, old years, Reunion and Iceland. So were the five page pictures and 12 of the redrawn finding pictures. A
separate script read the tags of every built page and compared the figures with the yearly files.

Not checked: how LinkedIn, X or Slack show them. That needs the live address, for example in LinkedIn's Post
Inspector.

## Known limits

- **Values that look too low are not flagged.** The rule for unusual values only looks for high ones. Five
  latest CO2 figures are close to a thousandth of the median the site reported before, which looks like
  thousand tonnes filed as tonnes: Elkem Ísland (362 t against 346,500), Alcoa Fjarðaál (507 against 517,500),
  CEMEX Czech Republic (537 against 559,000), Lovochemie (192 against 232,000) and Molta (2 against 2,037).
  The page and the picture show them as filed. The rule is in the pipeline and was not changed here.
- The maps are Natural Earth at 1:50m, so small islands and the coast on the `/near` picture are coarse.
- `CARD_VERSION` in `make-share-pages.mjs` still has to be raised by hand when the committed pictures change.
