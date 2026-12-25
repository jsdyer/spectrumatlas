# Spectrum Atlas

Browse official Innovation, Science and Economic Development Canada technical spectrum records across all ten Canadian provinces and three territories. Filter a selected extract by site, licensee, call sign or licence number and a TX/RX frequency range. Inspect records on a map and export up to 10,000 matches.

<!-- coolcode:guide -->
Choose Halifax, open **Compare editions** and select **Changed**. Inspect the two columns for the same licence and record ID. **Locate on map** shows both sets of coordinates. A missing ID alone cannot establish that a tower came down. Open a TX frequency to compare that band in Spectrum Explorer. Choose Broadcasting to look up AM, FM and TV call signs, or switch to land mobile, fixed, aviation, maritime or satellite earth stations.
<!-- /coolcode:guide -->

## Using both spectrum tools

[Map the 3500–3650 MHz band around Halifax](https://coolcode.ca/spectrumatlas/?province=NS&lowKHz=3500000&highKHz=3650000&mhz=3550&city=halifax&km=25#map-label). The optional `mhz` parameter keeps the tuning point for a return trip to Spectrum Explorer. Only a single value inside the selected half-open transmit range is accepted. The full band is mapped. **Frequency** opens the tuned value or, for a normal search, the selected record’s transmit frequency or receive frequency. Public presets can travel with the link. Custom coordinates and typed searches stay out of it.

Numbered map markers count distinct visible coordinates. Select a number to zoom in or **Fit matches** to bring all matching coordinates into view. The list, comparison bars and CSV use the selected filters regardless of viewport. Zooming has no effect on which rows are exported. The background switch controls requests for OpenStreetMap tiles.

**Compare editions** searches either side of an old and new filing pair. In the changed group, choose a field to isolate differences such as reported structure height. A group may differ in several fields. The search and field choice affect the comparison list only. Use **Locate on map** and **Back to differences** to inspect the filed coordinates and return to the same entry. These changes describe published filings and cannot establish construction, removal or service coverage.

## Are these cell towers?

The default file includes terrestrial spectrum sites. Choose **Mobile systems** for records explicitly labelled GSM, CDMA, HSPA, LTE, 5GNR or 5GDSS. Choose **Purpose-built tower** to restrict the structure as well. A building, utility pole or indoor installation can carry cellular equipment. The six separate radio authorization files lack those structure and technology fields. Choose broadcasting (AM/FM/TV), fixed, land mobile, aeronautical, maritime or satellite earth stations directly in the source selector. They are independent datasets and can overlap.

The [ISED field guide](https://ised-isde.canada.ca/site/spectrum-management-system/en/spectrum-management-system-data/text-format-spectrum-licence-site-data-upload) defines the station, site and structure codes. FX identifies a fixed station. The outdoor structure height includes a supporting building and can differ from the antenna height. For directional transmitting antennas, the compass label rounds the bearing to the nearest of eight directions. The exact reported angle is measured clockwise from true north and does not establish where service reaches. In CSV, D followed by degrees indicates a directional antenna, D alone lacks a bearing and N means non-directional. Antenna heights are relative to ground level. Missing and other codes stay visible. A label describes a filing and cannot confirm ownership, a customer’s serving network or current operation.

The display groups combine spelling variants or explicitly named divisions, with Bragg shown under Eastlink. Fido stays separate. The original name, status where supplied, frequencies, date and identifiers remain available. The display name can differ from a current corporate parent or retail brand. Check the exact licensee.

Terrestrial records use the published coordinates when grouping map points and list entries, as in Spectrum Explorer. Fixed service records retain the existing six-decimal grouping. Differences in the last decimal places do not prove that the equipment occupies separate structures. Select the point to inspect all matching rows there. Charts count a coordinate once per category. Multiple categories can share a coordinate, and different reported coordinates can refer to the same physical site. The CSV retains separate rows, including raw structure, setting, reported height and technology in the terrestrial file. Exports include up to 10,000 matching rows.

The build recalculates three 25 km examples from the selected province or territory. See [Langley](https://coolcode.ca/spectrumatlas/examples/langley/), [Halifax](https://coolcode.ca/spectrumatlas/examples/halifax/) and [Montréal](https://coolcode.ca/spectrumatlas/examples/montreal/). Keep their preset centres aligned with web/app.mjs. Public filter links retain the city, radius, frequency and named filters. Typed search text and custom coordinates stay local. Map tiles can disclose the area in view.

## What changed near me?

[Compare the 3,500–3,650 MHz allocation around Halifax](https://coolcode.ca/spectrumatlas/?province=NS&lowKHz=3500000&highKHz=3650000&city=halifax&km=25#changes). Within 25 km, the 1 September and 1 December 2026 terrestrial files had 574 newly listed groups, 281 changed groups and 454 absent groups. The next monthly refresh will compare its own edition with the same September baseline. Check the dates above the results. The comparison covers all 13 regions. Choose any place or a custom centre, then filter by provider, technology, frequency or text. The six other sources have independent fields and no retained baseline here.

For each province or territory we group by the submitted licence number and record ID. Many rows can share an ID. The comparison checks the multiset of all 18 displayed fields, including reporting date, antenna direction, duplicate counts and exact published coordinate pairs. A change to any of them, even a spelling edit or a different number of identical rows, counts once per group. Row order and the order of dictionary entries have no effect. Record IDs can be reassigned. Refiling a licence under a different number, changing province or correcting coordinates may produce apparent additions, absences or movements. These comparisons cannot establish when equipment was installed, moved or removed.

The build matches whole regional groups first. Your browser then selects each group with at least one row that matches all active filters in either edition. Both columns show the entire group, even values outside a selected radius or band. The CSV below each table has both editions and preserves repeated rows. **Coordinates differ** is a subset of **Changed**. Dashed and solid rings on the map show the two sets of positions. Select the band link for the provincial allocation at the lower edge, or any TX centre for its own allocation in Spectrum Explorer. The links pass only frequency, terrestrial source and province. Custom coordinates and search text stay in the browser. The comparison downloads one additional regional file when opened, with its uncompressed size shown in the heading.

### What can a different ID mean?

ISED Spectrum Licensing clarified on December 23, 2026 that a correction replaces the whole record. The licensee decides whether to keep the [Site Record ID (field R)](https://ised-isde.canada.ca/site/spectrum-management-system/en/spectrum-management-system-data/text-format-spectrum-licence-site-data-upload), even when correcting coordinates. One correction can therefore appear in both **Newly listed** and **Now absent**.

In the Halifax example above, **440 pairs** matched on every field in Spectrum Atlas after setting aside the ID and last change date. Each pair includes one of the 454 absent groups and one of the 574 newly listed groups. **Inspect matching groups** shows both sides separately. This cannot establish a common installation or explain why a filing changed.

The check compares whole groups within the map selection, before list search. We require an exact, one-to-one match including licence, coordinates, row combinations and repeats. We skip missing licences or IDs, ambiguous matches and selections exceeding 20,000 rows across the two categories. A change in coordinates prevents a match. The original categories and counts stand. Each group CSV includes its comparison status and a note on ID continuity.

### Reproduce the historical edition

The [ISED site data ZIP archived on 14 September 2026](https://web.archive.org/web/20260914212819id_/https://www.ic.gc.ca/engineering/SMS_TAFL_Files/Site_Data_Extract_FX.zip) contains the **1 September 2026** CSV. The [source report](retained/source.json) records the URL, both SHA-256 checksums, and a full accounting of the 1,909,297 rows. The importer retained 1,909,257 mapped rows and excluded 40 without station details. The four repaired rows are included in the mapped count. The compressed baseline contains the same public columns as the map. The raw archive includes unrelated contact fields and must stay outside the repository.

To reproduce the baseline, save that ZIP outside this checkout. Run these commands using Python 3.11 or newer with a new output directory.

```sh
python3 scripts/retain.py /path/to/archived.zip /tmp/atlas-baseline
cmp retained/regions.json /tmp/atlas-baseline/regions.json
```

The command validates both hashes, the source date, structure and totals before comparing regional checksums. Regular builds read the checked-in regional files. They never require the Internet Archive. Each regional change file contains just the earlier rows needed for differences and references into the current map. A digest in the manifest binds the comparison file to this build. Failed validation leaves the current map usable and displays a retry button. To adopt a new baseline, review its archived URL, hashes and report independently, regenerate all regions together, compare group totals and update these examples and tests before publishing.

## Follow a frequency

[Try the 3500 MHz band near Halifax](https://coolcode.ca/spectrumatlas/?province=NS&lowKHz=3500000&highKHz=3650000&city=halifax&km=25#compare). Select a location and compare records there. The marker places the exact centre within its Canadian allocation. It says nothing about channel width, signal level or reception.

The browser reads the public Spectrum Explorer allocation file at `/spectrum-explorer/data/bands.json` once per visit when needed. That request sends no search terms, coordinates or record identifiers. Each outgoing chart link includes the published frequency and province or territory. Local previews without the sibling file keep working links. Spectrum Explorer can map the entire band back here using public region or city presets. Editions, geographic filters and the treatment of missing coordinates can change counts. Each linked band preserves the selected source. Receive-only records do not count in a TX band lookup.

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

The six radio authorization archives and terrestrial spectrum licence ZIP are downloaded from the [ISED SMS downloads page](https://ised-isde.canada.ca/site/spectrum-management-system/en/spectrum-management-system-data/download-sms-data), then streamed and split into 91 regional extract files, one per province or territory and service. Each file has its own count and extract date. The browser loads just the selected shard. The selector retrieves one region and service at a time. Unexpected terrestrial or fixed coordinates stop the build for review; the additional files explicitly account for unmapped or out-of-scope rows. The fixed file allows sites as far east as 45° W when ISED assigns them to Newfoundland and Labrador, including offshore stations in the Grand Banks. ISED's array contains multiple records at the same coordinates, so the map groups exact locations and shows a bounded subset of points in the current view. The source archive's file date and build date appear in the UI. For offline rebuilds pass `--fixed fixed.zip --terrestrial sites.zip --broadcast broadcast.zip --landmobile landmobile.zip --aero aero.zip --maritime maritime.zip --satellite satellite.zip` and optionally `--leaflet leaflet-1.9.4.tgz`.

The headerless authorization extracts use the [official TAFL field description](https://ised-isde.canada.ca/site/spectrum-management-system/sites/default/files/attachments/2022/tafl_description_ltaf.pdf). The terrestrial extract uses its column names. Licensee and licence identifiers are retained. Account, contact, telephone, email and mailing address fields are excluded. Reported frequencies, grant status and locations describe the records, not measured coverage or actual signal operation. The map does not infer links between sites. No account or token is needed. The optional basemap requests tiles from OpenStreetMap and includes attribution. Leaflet 1.9.4 is vendored at build time with a verified package checksum and its license included in `dist/`.

## Regional downloads

The map requests only the selected region and service. The change file waits until someone opens the comparison. Each `file` in the manifest still points to the complete original JSON, which remains available for direct use and for browsers without native gzip streams. When the manifest also supplies a `packed` entry, supported browsers retrieve the smaller file, check its byte length and SHA-256 digest, and keep its columns in typed arrays. A damaged download fails verification. Changing filters or exporting a selection uses the records already in memory.

For example, the December 2026 Ontario spectrum sites file has 1,039,875 rows. Its original JSON is 94.24 MB, about 11 MB over HTTP gzip at publication. The compact file is about 2.95 MB. It keeps the original row order and every duplicate. The BC default falls from about 2.72 MB over HTTP gzip to 0.85 MB. Actual sizes vary with the edition and compression settings.

Run the build and tests above to measure a new edition. For each JSON file at least 200 kB, `scripts/transfers.py` compares the candidate with gzip level 6 on the original JSON. It publishes a compact file only when it saves over 5%. A single regional browser download over 5 MB, or a default BC spectrum sites download over 1.5 MB, stops publication for review. These are project performance budgets. Review the source size, column repetition and file layout before changing them. The Node tests compare every compact column, label and comparison group with the corresponding original file after the build. Chromium also checks that the ordinary map skips historical data and that the original JSON fallback still works.

## How the build accounts for every record

In the map, open **How many ISED records made it onto the map?** for the selected file. [The manifest](https://coolcode.ca/spectrumatlas/manifest.json) gives aggregate counts by source, region and reason for exclusion. The build checks that input records equal mapped records plus explicit exclusions. Mapped totals must agree with both the regional counts and the independent split by reported frequency. Repaired rows already contribute to those totals. A record can refer to the same location as other records.

| Reviewed extract | Source records | Mapped | Excluded |
| --- | ---: | ---: | --- |
| Terrestrial sites, 2026-12-01 | 2,202,467 | 2,202,431 | 36 marked #N/A with no station details |
| Fixed service, 2026-11-30 | 109,806 | 109,678 | 104 coded US, 6 coded IP and 18 missing a region code |

The terrestrial file has 2,202,317 records with a transmit frequency and 114 receive-only records. Spectrum Explorer uses only the former for its band counts. In the fixed file, 50 records have a zero frequency and appear as frequency unavailable. Of 1,608 Newfoundland and Labrador fixed-service records, 32 offshore records at four locations were previously missed by a longitude cutoff. Search for Hibernia in the [Newfoundland and Labrador fixed file](https://coolcode.ca/spectrumatlas/?region=NL&kind=fixed) for an example.

Both files require strict UTF-8 and CSV parsing. The headerless fixed service file is checked for width, function, frequency, identifiers, station class, coordinates and date. The terrestrial file must match all 61 reviewed columns in order. Its December 2026 file had misplaced quotes inside location, antenna model and manufacturer fields. The reader restored 944 single-line records where the quoted boundaries, extra commas and required fields passed the checks. Other malformed lines stop the build. Keep `scripts/site_rows.py` identical in Spectrum Explorer and Spectrum Atlas.

Before deployment the build reopens all 26 regional JSON files and verifies their source, row counts, widths and transmit/receive totals. The browser also checks the regional metadata and record count before displaying or exporting a result.

### Reviewing a changed download

The uncompressed CSV's SHA-256 identifies an edition independently of how the ZIP was packaged. The build compares each import to `scripts/reviewed-extracts.json` and, when available, a newer published manifest. A network failure reading the previous manifest produces a workflow warning. Providing both ZIP paths skips this network check. Neither case disables the checked-in reference. An earlier edition, a changed checksum or mapped count for the same edition, a missing region, or a drop over 10% in source rows, mapped rows, transmit rows or any regional count stops publication. Cross-edition thresholds detect unusual losses and cannot rule out an isolated omission in a new edition.

For a correction or genuine change, inspect the official CSV and field description first. Reconcile the counts independently, check the date inside the ZIP and compute the SHA-256 over the uncompressed CSV bytes. Update only the affected entry in `scripts/reviewed-extracts.json` after review. A reviewed entry takes precedence over the previously deployed version of that same edition. Rerun the full build and tests above before publishing. Use Python 3.11 or later. The source completeness check uses aggregate counts. The separate public edition comparison groups repeated licence and record ID pairs.

Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).

<!-- schedule-reliability -->
## Schedule reliability

GitHub Actions schedules refreshes through [pages.yml](.github/workflows/pages.yml). GitHub can disable public schedules after 60 days of inactivity. The weekly [schedule guard](.github/workflows/schedule-guard.yml) asks GitHub to keep the listed workflows and the guard itself enabled. It can restore workflows disabled for inactivity, respects manual disables and never collects data.

The [CoolCode VPS watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) checks the central registry every five minutes. With GitHub App access, it can request an overdue run through GitHub Actions after a grace period. A dispatch alone does not confirm publication. Compare the [run history](https://github.com/jsdyer/spectrumatlas/actions) with the [published freshness data](https://coolcode.ca/spectrumatlas/manifest.json).
<!-- /schedule-reliability -->

## Site identity

The masthead and browser tab use `web/spectrum.svg`, a local copy of the CoolCode directory icon at `assets/browser-icons/spectrumatlas.svg`. Keep both copies in sync when changing the logo. Rebuild the site to include the shared styles and logo on generated pages.
