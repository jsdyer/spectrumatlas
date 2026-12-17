# Spectrum Atlas

Browse official Innovation, Science and Economic Development Canada technical spectrum records across all ten Canadian provinces and three territories. Filter a selected extract by site, licensee, call sign or licence number and a TX/RX frequency range. Inspect records on a map and export up to 10,000 matches.

<!-- coolcode:guide -->
Start with Langley and choose Purpose-built tower. Compare the count with poles and rooftops. Select a location to move through its matching radio records. Try Bell around Halifax or Vidéotron around Montréal. The provider filter groups familiar names while the exact licensee filter keeps the names on file separate. Select a record to place its transmit and receive frequencies in the Canadian allocation table. Follow either frequency to Spectrum Explorer and compare the same band across provinces and territories.
<!-- /coolcode:guide -->

## Are these cell towers?

The default file includes terrestrial spectrum sites. Choose **Mobile systems** for records explicitly labelled GSM, CDMA, HSPA, LTE, 5GNR or 5GDSS. Choose **Purpose-built tower** to restrict the structure as well. A building, utility pole or indoor installation can carry cellular equipment. The separate fixed radio authorization file lacks those structure and technology fields.

The [ISED field guide](https://ised-isde.canada.ca/site/spectrum-management-system/en/spectrum-management-system-data/text-format-spectrum-licence-site-data-upload) defines the station, site and structure codes. FX identifies a fixed station. The outdoor structure height includes a supporting building and can differ from the antenna height. For directional transmitting antennas, the compass label rounds the bearing to the nearest of eight directions. The exact reported angle is measured clockwise from true north and does not establish where service reaches. In CSV, D followed by degrees indicates a directional antenna, D alone lacks a bearing and N means non-directional. Antenna heights are relative to ground level. Missing and other codes stay visible. A label describes a filing and cannot confirm ownership, a customer’s serving network or current operation.

The display groups combine spelling variants or explicitly named divisions, with Bragg shown under Eastlink. Fido stays separate. The original name, status where supplied, frequencies, date and identifiers remain available. The display name can differ from a current corporate parent or retail brand. Check the exact licensee.

Terrestrial records use the published coordinates when grouping map points and list entries, as in Spectrum Explorer. Fixed service records retain the existing six-decimal grouping. Differences in the last decimal places do not prove that the equipment occupies separate structures. Select the point to inspect all matching rows there. Charts count a coordinate once per category. Multiple categories can share a coordinate, and different reported coordinates can refer to the same physical site. The CSV retains separate rows, including raw structure, setting, reported height and technology in the terrestrial file. Exports include up to 10,000 matching rows.

The build recalculates three 25 km examples from the selected province or territory. See [Langley](https://coolcode.ca/spectrumatlas/examples/langley/), [Halifax](https://coolcode.ca/spectrumatlas/examples/halifax/) and [Montréal](https://coolcode.ca/spectrumatlas/examples/montreal/). Keep their preset centres aligned with web/app.mjs. Public filter links retain the city, radius, frequency and named filters. Typed search text and custom coordinates stay local. Map tiles can disclose the area in view.

## Follow a frequency

[Try the 3500 MHz band near Halifax](https://coolcode.ca/spectrumatlas/?province=NS&lowKHz=3500000&highKHz=3650000&city=halifax&km=25#compare). Select a location and compare records there. The marker places the exact centre within its Canadian allocation. It says nothing about channel width, signal level or reception.

The browser reads the public Spectrum Explorer allocation file at `/spectrum-explorer/data/bands.json` once per visit when needed. That request sends no search terms, coordinates or record identifiers. Each outgoing chart link includes the published frequency and province or territory. Local previews without the sibling file keep working links. Spectrum Explorer can map the entire band back here using public region or city presets. Editions, geographic filters and the treatment of missing coordinates can change counts. Receive frequencies and fixed authorizations provide useful allocation lookups even though the regional counts cover terrestrial transmit records only.

## Linked transmit bands

[Open the BC terrestrial extract from 3,500,000 up to 3,650,000 kHz](https://coolcode.ca/spectrumatlas/?province=BC&lowKHz=3500000&highKHz=3650000). A linked search takes one supported two-letter province or territory code and two ordered, non-negative decimal kHz bounds. Zero is valid. The map, list and export use the reported TX centre, including the lower edge and excluding the upper edge. Receive-only matches and channel overlap do not count. Each record represents a published row with usable coordinates. The page displays the ISED archive date. Compare dates before comparing counts across tools.

Edit either edge or the province to update the band link. City presets can accompany linked bands. Typed text and custom coordinates stay local. Clear the band, clear all filters or switch extracts to restore ordinary inclusive MHz matching on TX or RX. Malformed links show a warning and the ordinary search. Run `python3 tests/regional_browser.py` after building, with Playwright Chromium installed or CHROMIUM_PATH set. Push to main for the existing Pages build. No additional source or refresh job is required.

## Nearby searches

Find records near a city centre, decimal coordinates or a point picked on the map. The radius search uses straight-line distance between published site coordinates and the search centre, sorts matching records nearest first, and combines with the selected province, extract, text and frequency filters. CSV exports include the search centre, radius and each exported match's distance while the radius filter is active. Selecting a city also selects its province. Proximity calculations run in the browser. The optional OpenStreetMap background requests tiles for the area in view.

```sh
python3 scripts/build.py
node --test tests/*.test.mjs
python3 -m unittest discover -s tests
python3 tests/regional_browser.py
python3 -m http.server --directory dist 8000
```

The fixed service and terrestrial spectrum licence ZIPs are downloaded from the [ISED SMS downloads page](https://ised-isde.canada.ca/site/spectrum-management-system/en/spectrum-management-system-data/download-sms-data), then streamed and split into 26 regional extract files, one per province or territory and service. Each file has its own count and extract date. The browser loads just the selected shard. The selector retrieves one region and service at a time. Rows with invalid or geographically implausible positions are omitted. ISED's array contains multiple records at the same coordinates, so the map groups exact locations and shows a bounded subset of points in the current view. The source archive's file date and build date appear in the UI. For offline rebuilds pass `--fixed fixed.zip --terrestrial sites.zip` and optionally `--leaflet leaflet-1.9.4.tgz`.

The headerless fixed service extract uses the [official TAFL field description](https://ised-isde.canada.ca/site/spectrum-management-system/sites/default/files/attachments/2022/tafl_description_ltaf.pdf). The terrestrial extract uses its column names. Licensee and licence identifiers are retained. Account, contact, telephone, email and mailing address fields are excluded. Reported frequencies, grant status and locations describe the records, not measured coverage or actual signal operation. The map does not infer links between sites. No account or token is needed. The optional basemap requests tiles from OpenStreetMap and includes attribution. Leaflet 1.9.4 is vendored at build time with a verified package checksum and its license included in `dist/`.

The December 2026 terrestrial CSV contains unescaped inner quotes in some location, antenna model and manufacturer fields. The reader first uses standard CSV parsing. It can recover a single line with surplus fields only when all 61 quoted field boundaries are unambiguous, the known text fields explain every extra comma, and the province, coordinates, TX frequency, record ID and date pass validation. The December edition recovered 944 rows this way. Tests use synthetic examples of the same quoting patterns. Compare the reader in `scripts/build.py` against Spectrum Explorer’s `scripts/refresh.py` when the source changes. Review any drop below 1,980,000 mapped terrestrial records or malformed widths above 1% of the mapped total before republishing.

Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).

<!-- schedule-reliability -->
## Schedule reliability

Public GitHub repositories can have scheduled workflows disabled after 60 days of inactivity. A separate weekly [schedule guard](.github/workflows/schedule-guard.yml) calls GitHub's enable-workflow API for an explicit list of refresh workflows and itself. It can restore workflows disabled for inactivity, preserves manually disabled workflows, and runs independently of collection failures.

This is an interim mitigation, not a scheduling guarantee: GitHub does not document active-workflow renewal as a permanent exemption, and scheduled runs can be delayed or dropped. A scheduler on our own Linux server is the planned independent trigger. The guard does not collect data, create dummy commits, or change source/check timestamps; successful collection and published data freshness still need monitoring.
<!-- /schedule-reliability -->

## Site identity

The masthead and browser tab use `web/spectrum.svg`, a local copy of the CoolCode directory icon at `assets/browser-icons/spectrumatlas.svg`. Keep both copies in sync when changing the logo. Rebuild the site to include the shared styles and logo on generated pages.
