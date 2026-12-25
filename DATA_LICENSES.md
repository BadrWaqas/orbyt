# Data licences and attribution

The MIT licence in this repo covers the code only. Each data source keeps its own terms. This list follows PLAN.md section 7.3 and covers every source named there, including the ones not in use yet, plus the smaller sources the pipeline reads. Last reviewed 23 December 2026, against each source's own page where it could be reached. This is a student's reading of the terms, not legal advice. Open questions are in `docs/copy-review.md`.

The site shows the credits for the sources in use in the footer of every page, and the map shows the OpenStreetMap, OpenFreeMap and OpenMapTiles credit on the map itself.

## Sources in use

| Source | Used for | Terms and attribution | In use since |
|---|---|---|---|
| Copernicus Sentinel-5P | NO2 columns | Free and open. Credit "Contains modified Copernicus Sentinel data [year]". The site uses 2022 to 2026, the years of the map layers. | M1 |
| ERA5 (Copernicus Climate Change Service) | Wind | Credit "Contains modified Copernicus Climate Change Service information [year]", and state that neither the European Commission nor ECMWF is responsible for any use made of the information. Terms: the Climate Data Store page for ERA5 on pressure levels lists a CC-BY licence and DOI 10.24381/cds.bd0915c6. ECMWF announced that CC-BY would replace the older Licence to use Copernicus Products on 2 July 2025. The credit above is the older wording and is kept until the owner has confirmed what CC-BY needs. | M3 |
| EEA Industrial Reporting database | Reported NOx, EU | Reuse with attribution to the European Environment Agency. The EEA legal notice puts its material under CC BY 4.0 unless an item says otherwise, and asks to be acknowledged as the original source. The dataset page (version 16.0) states no licence of its own, so ask the EEA if you need certainty. | M1 |
| EPA CAMPD hourly emissions | Validation, US | US government data, credit the US EPA Clean Air Markets Division. Read from the PUDL republication (release v2026.11.0, Catalyst Cooperative, data under CC BY 4.0), which needs no API key. Credit PUDL as well. | M4 |
| EPA National Emissions Inventory 2023, facility summary | Validation, US: NOx the stack monitors do not cover | US government data, credit the US EPA. | M4.4 |
| OpenFreeMap vector tiles | Basemap | Free public tiles. Show the OpenFreeMap, OpenMapTiles and "OpenStreetMap contributors" credit on the map. | M0 |
| OpenStreetMap | Basemap data | ODbL. Show "OpenStreetMap contributors". | M0 |
| NASA Black Marble (VIIRS night lights, 2016 composite) via NASA GIBS | Night lights under the globe at low zoom | Free and open. NASA asks for an acknowledgement: credit NASA Earth Observatory images by Joshua Stevens, using Suomi NPP VIIRS data from Miguel Roman, NASA GSFC, and acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS). Shown in the map's credits, the footer and the About page. Zoom 0 to 5, recoloured and painted into the self-hosted picture of the Earth. | M7.2 |
| Natural Earth I with shaded relief and water, 1:50m raster | The Earth from orbit: the dark picture under the globe and its day side | Public domain. No permission or credit is needed; the site shows "Made with Natural Earth". Read from the project's own repository, github.com/nvkelso/natural-earth-raster, commit f04832c. Recoloured, see docs/globe-look.md. Terms: naturalearthdata.com/about/terms-of-use. | December 2026 |
| Natural Earth 1:10m populated places and coastline | City checks when choosing sources, and the coast flag | Public domain. No credit needed. | M3.6 |
| Copernicus DEM GLO-30 | The terrain flag, which can lower a grade | Its terms ask for the notice "produced using Copernicus WorldDEM-30 (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved" on adapted data, and a no-liability sentence when data is distributed. Only a yes or no flag is published, and the notice is not on the site. Whether a flag needs it is an open question. | M5.3 |
| Beirle et al. 2023, NOx point source catalogue v2 (the paper) | Two constants of the method: NOx/NO2 of 1.38 and the correction of 1.61 | CC BY 4.0. Earth System Science Data 15, 3051 (2023). Named as the source in METHODS.md. | M3 |
| Natural Earth 1:50m countries, from the `world-atlas` package | The locator map in the site report PDF, and the map on the share pictures of site pages | Public domain. No credit is required; the report prints "Map: Natural Earth". One change: Crimea is drawn as part of Ukraine (UN General Assembly resolution 68/262), Natural Earth files it under Russia. | M8, site report |
| GeoNames, read from the packages geonamescache 3.0.2 (PyPI) and cities.json 1.1.67 (npm) | Town names and centres for the search on the /near page | CC BY 4.0. Credit GeoNames with a link to geonames.org. The packages' own code licences (MIT for geonamescache) do not cover the data. Changes made: only the register's countries, coordinates rounded to 0.001 degrees, duplicate places merged. | Near me page |

## Sources named in the plan, not in use yet

| Source | Planned use | Terms and what to do | Status |
|---|---|---|---|
| Beirle et al. NOx point source catalogue v2 (the data) | Early demo | CC BY 4.0. Cite the paper. | Not used |
| UK Pollutant Release and Transfer Register (Defra) | Reported NOx and CO2 of UK sites, in a lookup of its own | Open Government Licence v3.0, stated on the gov.uk download page. Credit "Contains public sector information licensed under the Open Government Licence v3.0" and name Defra's UK PRTR as the source. See docs/uk-norway.md. | Loader built, no data fetched or published |
| Climate TRACE | Reported and modelled emissions for comparison | CC BY 4.0. Cite Climate TRACE. | Not used |
| Sentinel-2 cloudless by EOX | Satellite image base layer | Only the 2016 edition is CC BY 4.0. Later editions are non-commercial and must not be used here. If used, credit "Sentinel-2 cloudless, s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)". | Not used |
| Carbon Mapper | Methane plume data | Non-commercial and share-alike. Display with attribution, do not rehost bulk data, and do not mix it into the MIT-licensed downloads. | Not used |
| IMEO Eye on Methane | Methane data | Open. Read and follow the terms of use on the day it is added. | Not used |

## Software in the site

The site bundles open source packages under MIT, BSD, ISC and Apache licences, which ask for their notices to travel with the code. The build writes them to `/software-licences.txt` (`build.license` in `web/vite.config.ts`), and the footer links to it.

## Fonts in the site report

The PDF report embeds cut-down copies of Mona Sans and Source Serif 4, both under the SIL Open Font License 1.1. That licence reserves the names "Mona" and "Source" for the originals, so the copies in `web/src/report/assets/` carry other names. The licence texts are next to them.

## Rules for adding a source

1. Read the source's own terms before the first download, and add a row here in the same commit that adds the source.
2. Put the credit it asks for in the footer list in `web/src/app/credits.ts`.
3. Anything with a non-commercial or share-alike term stays out of the files under `web/public/data/` and out of the downloads on the Data page.
