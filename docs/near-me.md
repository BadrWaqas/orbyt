# What's near me (/near)

A visitor types a town, or presses "Use my location", and sees the industrial sites that reported the most NOx or CO2 to the European register within 25, 50 or 100 km.

## What it shows

- Sites come from the register lookup (`web/public/data/v1/register/`, see `web/src/data/register.ts`). Nothing is estimated here. Every amount is a reported yearly total, with its year.
- A site is in the main list when its latest report of the gas is for its country's latest reporting year. Sites that last reported the gas earlier sit in a closed section under it, because their amount is old and a missing report does not mean zero.
- A country's latest year is the latest year in which any of its sites in the lookup reported either gas.
- A satellite check is mentioned only where the published findings hold a satellite estimate or a verdict for that site. The page shows no verdict: that belongs on the site's own page, with its interval.
- Distances are great-circle distances on a sphere from the town's centre, rounded to whole kilometres. They cross water and borders. Sites in another country carry its name.

Cases the page handles in words: nothing in the circle (with the nearest site and a wider circle to try), a country with no recent reports in the register (the UK, last year 2019, and Norway, 2017, are not in the lookup), sites whose location the register withholds, a visitor outside Europe, an address with an unknown town, and files that do not load.

Once a place is chosen the page leads with one sentence that names the largest site, its distance and its amount, then the largest three rows, the circle and the rest. A figure the register lookup marks as unusual says so, in that sentence and in its row. Where no site in the circle has a satellite check, the page gives the published reason for the largest one and links to its page.

Before a search it shows a sample: the live result for the first town in `EXAMPLES`, not stored figures.

## Location

The browser is asked for a position only when the button is pressed. The position stays in the memory of the open page. It is not stored in the browser and not sent. A marker in the browser history, `nearDevice`, says only that a location was used, so that Back from a site page can show the list again until the page is closed. `near/address.ts` has no field that could hold it, so it cannot end up in the address. The browser itself may use its maker's location service to find the position, and the page says so.

An address holds a town picked by name: `/near?town=cork-ie-county-cork&r=25&gas=co2`. `r` is left out at 50 and `gas` at NOx.

## The towns files

`pipeline/orbyt/sources/geonames.py` builds two files from GeoNames data (CC BY 4.0), read from two packages with pinned versions and checksums: `geonamescache` 3.0.2 (PyPI) and `cities.json` 1.1.67 (npm). The commands are at the top of that file.

| File | Holds | Size, gzip | Loaded |
|---|---|---|---|
| `places/towns.json` | 17,324 places of 5,000 people and more | 281 KB | when the page opens, for the sample and the search |
| `places/villages.json` | 46,464 smaller places | 479 KB | from the third letter typed, or when an address names one |

Both cover the 32 countries of the EEA register and share one columnar shape:

| Field | Meaning |
|---|---|
| `regions` | `[country, region, count]`. The places come in this order, so the first `count` belong to the first region |
| `names` | names, one per line |
| `lat`, `lon` | thousandths of a degree |
| `rank` | size: ten times the power of ten, plus the leading digit. 61 is one million. Used for order only |
| `aliases` | `[index, "name\|name"]`, other names for places of 20,000 people and more |
| `ids` | `[index, GeoNames id]`, only where name, region and country do not single out one place |

The region is the county in Ireland and the UK, unless it has the town's own name. Where two towns in one region share a name, the county is added, and where that is not enough the search names the nearest city. Entries with the same name in the same region within 3 km are merged.

The search ignores case and accents and treats "ue" like "ü" and "aa" like "å". It allows one typing error from four letters and two from eight, and only when the letters as typed find fewer than three places and no exact name. "Newport, Wales" narrows by region or country.

## The scope

A drawing with north up and distance to scale. The size of a dot grows with the square root of the reported amount, from a smallest size that stays visible, relative to the largest in the circle. The faint specks are the other places in `towns.json`. The drawing is hidden from screen readers because the list beside it says the same in words.

## Tests

- `cd web && npm test`: distances, directions, search over the published files, addresses, and which sites are listed.
- `cd pipeline && uv run pytest tests/test_geonames.py`: the towns files.
