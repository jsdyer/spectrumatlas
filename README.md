# Spectrum Atlas

Browse official Innovation, Science and Economic Development Canada technical spectrum records across all ten Canadian provinces and three territories. Filter a selected extract by site, licensee, call sign or licence number and a TX/RX frequency range. Inspect records on a map and export up to 10,000 matches.

<!-- coolcode:guide -->
Choose Nunavut and the Iqaluit city preset, then switch from fixed authorizations to terrestrial sites. The radius sorts matches by straight-line distance from the selected centre. Export the matching coordinates and frequencies.
<!-- /coolcode:guide -->

## Linked transmit bands

[Open the BC terrestrial extract from 3,500,000 up to 3,650,000 kHz](https://coolcode.ca/spectrumatlas/?province=BC&lowKHz=3500000&highKHz=3650000). A linked search takes one supported two-letter province or territory code and two ordered, non-negative decimal kHz bounds. Zero is valid. The map, list and export use the reported TX centre, including the lower edge and excluding the upper edge. Receive-only matches and channel overlap do not count. Each record represents a published row with usable coordinates. The page displays the ISED archive date. Compare dates before comparing counts across tools.

Edit either edge or the province to update the band link. Additional text and radius filters stay local. Clear the band, clear all filters or switch extracts to restore ordinary inclusive MHz matching on TX or RX. Malformed links show a warning and the ordinary search. Run `python3 tests/regional_browser.py` after building, with Playwright Chromium installed or CHROMIUM_PATH set. Push to main for the existing Pages build. No additional source or refresh job is required.

## Nearby searches

Find records near a city centre, decimal coordinates or a point picked on the map. The radius search uses straight-line distance between published site coordinates and the search centre, sorts matching records nearest first, and combines with the selected province, extract, text and frequency filters. CSV exports include the search centre, radius and each exported match's distance while the radius filter is active. Selecting a city also selects its province. Proximity calculations run in the browser. The optional OpenStreetMap background requests tiles for the area in view.

```sh
python3 scripts/build.py
node --test tests/*.test.mjs
python3 -m http.server --directory dist 8000
```

The fixed service and terrestrial spectrum licence ZIPs are downloaded from the [ISED SMS downloads page](https://ised-isde.canada.ca/site/spectrum-management-system/en/spectrum-management-system-data/download-sms-data), then streamed and split into 26 regional extract files, one per province or territory and service. Each file has its own count and extract date. The browser loads just the selected shard. The selector retrieves one region and service at a time. Rows with invalid or geographically implausible positions are omitted. ISED's array contains multiple records at the same coordinates, so the map groups exact locations and shows a bounded subset of points in the current view. The source archive's file date and build date appear in the UI. For offline rebuilds pass `--fixed fixed.zip --terrestrial sites.zip` and optionally `--leaflet leaflet-1.9.4.tgz`.

The headerless fixed service extract uses the [official TAFL field description](https://ised-isde.canada.ca/site/spectrum-management-system/sites/default/files/attachments/2022/tafl_description_ltaf.pdf). The terrestrial extract uses its column names. Licensee and licence identifiers are retained. Account, contact, telephone, email and mailing address fields are excluded. Reported frequencies, grant status and locations describe the records, not measured coverage or actual signal operation. The map does not infer links between sites. No account or token is needed. The optional basemap requests tiles from OpenStreetMap and includes attribution. Leaflet 1.9.4 is vendored at build time with a verified package checksum and its license included in `dist/`.

Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).

<!-- schedule-reliability -->
## Schedule reliability

Public GitHub repositories can have scheduled workflows disabled after 60 days of inactivity. A separate weekly [schedule guard](.github/workflows/schedule-guard.yml) calls GitHub's enable-workflow API for an explicit list of refresh workflows and itself. It can restore workflows disabled for inactivity, preserves manually disabled workflows, and runs independently of collection failures.

This is an interim mitigation, not a scheduling guarantee: GitHub does not document active-workflow renewal as a permanent exemption, and scheduled runs can be delayed or dropped. A scheduler on our own Linux server is the planned independent trigger. The guard does not collect data, create dummy commits, or change source/check timestamps; successful collection and published data freshness still need monitoring.
<!-- /schedule-reliability -->
