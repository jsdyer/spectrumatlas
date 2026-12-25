"""Check the built regional explorer in Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
def run():
    directory = ROOT / 'browser-checks'
    directory.mkdir(exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=ROOT/'dist')) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
                page = browser.new_page(viewport={'width': 1240, 'height': 900})
                errors = []
                files = []
                page.on('request', lambda request: files.append(request.url.split('?')[0].split('/')[-1]))
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.route('https://tile.openstreetmap.org/**', lambda route: route.abort())
                page.goto(f'http://127.0.0.1:{server.server_port}/')
                page.locator('#results li').first.wait_for()
                assert page.locator('link[rel=icon]').get_attribute('href') == './spectrum.svg'
                assert 'terrestrial-bc.columns.gz' in files and 'terrestrial-bc.json' not in files
                assert not any(name.startswith('changes-') for name in files)
                assert page.locator('.brand img').evaluate('img => img.naturalWidth > 0')
                assert page.locator('#province option').count() == 13
                assert page.locator('#location-total').inner_text().endswith('British Columbia')
                assert not page.locator('#fit-results').is_disabled()
                page.locator('#nearby-city').select_option('nu')
                page.wait_for_function("document.getElementById('message').textContent.includes('nearest first')")
                assert page.locator('#province').input_value() == 'NU'
                page.locator('#kind').select_option('terrestrial')
                page.locator('#results li').first.wait_for()
                page.locator('#results button').first.click()
                assert 'NU · Terrestrial' in page.locator('#detail').inner_text()
                with page.expect_download() as download:
                    page.locator('#export').click()
                assert 'terrestrial-nu' in download.value.suggested_filename
                page.locator('#province').select_option('ON')
                page.wait_for_function("document.getElementById('message').textContent.includes('records in this extract')", timeout=90000)
                assert page.locator('#results li').count() == 20
                assert 'terrestrial-on.columns.gz' in files and 'terrestrial-on.json' not in files
                assert not any(name.startswith('changes-') for name in files)
                assert not page.locator('#nearby-coordinates').input_value()
                page.screenshot(path=directory/'desktop.png', full_page=True)
                page.set_viewport_size({'width': 390, 'height': 844})
                page.goto('about:blank')
                page.goto(f'http://127.0.0.1:{server.server_port}/')
                page.locator('#results button').first.wait_for()
                city = page.locator('#nearby-city').bounding_box()
                assert city['y'] >= 0 and city['y'] + city['height'] < 844
                page.locator('[data-city=halifax]').click()
                page.wait_for_function("""() => document.querySelector('#message').textContent.includes('nearest first')
                    && document.querySelector('#results-label').textContent.includes('Halifax')""")
                page.get_by_role('link', name='View matching records').click()
                assert page.locator('#province').input_value() == 'NS'
                assert page.locator('#results button').count() > 0
                page.evaluate('window.scrollTo(0, 0)')
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                page.screenshot(path=directory/'mobile.png', full_page=True)
                url=f'http://127.0.0.1:{server.server_port}/?province=BC&lowKHz=3500000&highKHz=3650000'
                # The optional neighbour can be unavailable. The direct link still works.
                assert page.locator('.frequency-guide a').first.get_attribute('href').endswith('&province=NS#sites')
                page.route('**/spectrum-explorer/data/bands.json',lambda route:route.fulfill(json=[
                    dict(low=3500000,high=3650000,label='3500–3650 MHz',services='MOBILE [example]')
                ]))
                page.goto(url)
                page.wait_for_function("document.querySelector('#message').textContent.includes('records in this extract')")
                assert page.input_value('#kind')=='terrestrial'
                assert page.input_value('#province')=='BC'
                manifest=json.loads((ROOT/'dist/manifest.json').read_text())
                shard=next(s for s in manifest['shards'] if s['kind']=='terrestrial' and s['province']=='BC')
                records=json.loads((ROOT/'dist'/shard['file']).read_text())['rows']
                expected=sum(r[2] is not None and 3500<=r[2]<3650 for r in records)
                assert int(page.inner_text('#count').replace(',',''))==expected
                assert shard['extractDate'] in page.inner_text('#band-summary')
                page.locator('.frequency-scale').first.wait_for()
                assert 'MOBILE [example]' in page.inner_text('.frequency-guide')
                assert page.locator('#band-explorer').get_attribute('href').endswith('?mhz=3500&province=BC#sites')
                link=page.locator('.frequency-guide a').first.get_attribute('href')
                assert link.startswith('https://coolcode.ca/spectrum-explorer/?mhz=') and link.endswith('&province=BC#sites')
                page.fill('#minimum','0')
                page.fill('#maximum','3500000.125')
                page.wait_for_function("location.search.includes('lowKHz=0&highKHz=3500000.125')")
                assert int(page.inner_text('#count').replace(',',''))==sum(r[2] is not None and 0<=r[2]<3500.000125 for r in records)
                page.click('#clear-band')
                assert page.locator('#band-note').is_hidden()
                assert 'lowKHz' not in page.url
                assert int(page.inner_text('#count').replace(',',''))==len(records)
                page.goto(url+'&highKHz=1')
                page.locator('#invalid-band').wait_for()
                assert page.input_value('#kind')=='fixed'
                assert page.locator('#band-note').is_hidden()
                base=f'http://127.0.0.1:{server.server_port}/'
                page.goto(base+'?province=NS&lowKHz=535&highKHz=1605&kind=broadcast')
                page.wait_for_function("document.querySelector('#message').textContent.includes('records in this extract')")
                broadcast=json.loads((ROOT/'dist'/'broadcast-ns.json').read_text())['rows']
                expected=sum(r[2] is not None and .535<=r[2]<1.605 for r in broadcast)
                assert expected>0 and int(page.inner_text('#count').replace(',',''))==expected
                assert page.input_value('#kind')=='broadcast'
                assert 'kind=broadcast' in page.url and 'kind=broadcast' in page.locator('#band-explorer').get_attribute('href')
                page.select_option('#kind','landmobile')
                page.wait_for_function("document.querySelector('#message').textContent.includes('records in this extract')")
                assert page.input_value('#minimum')=='535'
                assert 'kind=landmobile' in page.url
                page.goto(base+'?region=SK&kind=maritime')
                page.wait_for_function("document.querySelector('#message').textContent.includes('records in this extract')")
                assert int(page.inner_text('#count').replace(',',''))==next(s['count'] for s in manifest['shards'] if s['kind']=='maritime' and s['province']=='SK')
                page.goto(base+'?city=langley#compare')
                page.wait_for_selector('#providers button')
                assert 'Langley' in page.inner_text('#summary-area')
                assert 'Purpose-built tower' in page.inner_text('#types')
                page.locator('#types button').filter(has_text='Purpose-built tower').click()
                assert page.input_value('#structure')=='T'
                assert 'structure=T' in page.url
                assert 'Purpose-built tower' in page.inner_text('#detail')
                page.reload()
                page.wait_for_selector('#types button[aria-pressed=true]')
                page.locator('#types button[aria-pressed=true]').click()
                assert page.input_value('#structure')==''
                page.select_option('#tech','5G')
                with page.expect_download() as download:
                    page.click('#export')
                import csv
                with download.value.path().open(encoding='utf-8') as file:
                    rows=list(csv.DictReader(file))
                assert rows and all(r['technology'] in ('5GNR','5GDSS') for r in rows)
                assert 'structure_type' in rows[0] and 'provider_display_group' in rows[0]
                assert 'tx_antenna_height_m' in rows[0] and 'tx_direction_code_and_degrees' in rows[0]
                page.select_option('#nearby-city','halifax')
                page.wait_for_selector('#compare:not([hidden])')
                assert page.input_value('#tech')=='5G'
                page.select_option('#kind','fixed')
                page.wait_for_selector('#status-field:not([hidden])')
                assert page.locator('#structure-field').is_hidden()
                page.wait_for_selector('#results button')
                assert 'Fixed radio' in page.inner_text('#detail')
                page.goto(base+'?city=qc&provider=Videotron#compare')
                page.wait_for_selector('#providers button[aria-pressed=true]')
                assert page.input_value('#provider')=='Vidéotron'
                assert 'Licence holder as filed' in page.inner_text('#detail')
                page.select_option('#holder',index=1)
                assert page.input_value('#holder') in page.inner_text('#detail')
                page.fill('#query','private test')
                page.wait_for_selector('#private-note')
                assert 'private' not in page.url and page.locator('#share').is_hidden()
                page.goto(base+'?city=halifax&provider=Bell#compare')
                page.wait_for_selector('#providers button[aria-pressed=true]')
                assert 'Bell' in page.inner_text('#detail')
                page.set_viewport_size({'width':320,'height':740})
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                page.goto(base+'?region=NL&kind=fixed')
                page.wait_for_selector('#results button')
                page.click('#import-details summary')
                assert 'Fixed radio' in page.inner_text('#import-totals')
                assert 'coded US' in page.inner_text('#import-exclusions')
                # An earlier edition or partial but valid JSON must not replace
                # the last selection with plausible results under the new label.
                data = json.loads((ROOT/'dist'/'fixed-nu.json').read_text())
                for damaged in [dict(data, rows=data['rows'][:-1]),
                                dict(data, source=dict(data['source'], province='NL'))]:
                    page.route('**/fixed-nu.json*', lambda route: route.fulfill(json=damaged))
                    page.select_option('#province','NU')
                    page.wait_for_function("document.querySelector('#message').textContent.includes('does not match')")
                    assert page.locator('#results li').count() == 0
                    assert page.locator('#export').is_disabled()
                    page.unroute('**/fixed-nu.json*')
                    page.select_option('#province','NL')
                    page.wait_for_selector('#results button')
                # Check a real local comparison, including the phone-sized table.
                link=base+'?province=NS&lowKHz=3500000&highKHz=3650000&city=halifax&km=25#changes'
                page.goto(link)
                page.wait_for_selector('#change-title')
                assert '25 km around Halifax' in page.inner_text('#change-scope')
                assert page.locator('#change-band').get_attribute('href').endswith('?mhz=3500&province=NS&kind=terrestrial#sites')
                assert page.locator('#change-share').get_attribute('href') == link
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                if manifest['imports']['terrestrial']['extractDate']=='2026-12-01':
                    assert page.locator('#change-filters b').all_text_contents()==['574','281','454','0']
                    assert '440 pairs match under different IDs' in page.inner_text('#change-description')
                    page.click('#change-pairs')
                    assert '1–6 of 880' in page.inner_text('#change-page')
                    assert page.locator('.change-entry .badge').all_text_contents()==['Now absent','Newly listed']*3
                    assert 'in the other edition' in page.locator('.change-entry').first.inner_text()
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                    page.click('#change-filters .delta-changed')
                    entry=page.locator('.change-entry').first
                    assert 'J0988' in entry.inner_text()
                    entry.get_by_role('button',name='Locate on map').click()
                    assert 'J0988' in page.inner_text('#position-key')
                    page.click('#position-key a')
                    with page.expect_download() as download:
                        entry.get_by_role('button',name='Download this group (CSV)').click()
                    csv=download.value.path().read_text()
                    assert '2026-09-01' in csv and '2026-12-01' in csv and 'J0988' in csv
                    assert 'record_id_note' in csv and 'licensee may change the Site Record ID' in csv
                    page.click('#change-next')
                    assert '6–10' in page.inner_text('#change-page')
                page.fill('#query','___unknown___')
                page.wait_for_function("document.getElementById('change-title').textContent.startsWith('0 ')")
                assert page.locator('#change-share').is_hidden()
                assert page.locator('#change-overlap').is_hidden()
                change_file=manifest['changes']['regions']['NS'].get('packed',{}).get('file','changes-ns.json')
                page.route('**/'+change_file+'*',lambda route:route.fulfill(json={}))
                page.goto('about:blank')
                page.goto(link)
                page.wait_for_selector('#change-retry')
                assert page.locator('#change-body').is_hidden()
                assert page.locator('#results button').count() > 0
                page.unroute('**/'+change_file+'*')
                page.click('#change-retry')
                page.wait_for_selector('#change-title')
                page.select_option('#kind','fixed')
                page.wait_for_function("document.getElementById('message').textContent.includes('records in this extract')")
                assert page.locator('#changes').is_hidden()
                page.goto(base+'?province=NS&lowKHz=76000&highKHz=108000&mhz=100&kind=broadcast&city=halifax&km=25#map-label')
                page.wait_for_selector('#return-band')
                assert 'mhz=100&province=NS&kind=broadcast&city=halifax&km=25#lookup' in page.locator('#return-band').get_attribute('href')
                assert '76 MHz' in page.inner_text('#map-range')
                page.click('#drop-band')
                assert page.locator('#map-band').is_hidden()
                assert 'mhz=' not in page.url
                page.goto(base+'examples/halifax/')
                assert 'Bell' in page.inner_text('main')
                assert page.locator('link[rel=icon]').get_attribute('href') == '../../spectrum.svg'
                assert page.locator('.brand img').evaluate('img => img.naturalWidth > 0')
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                # Browsers without native gzip streams can use the original JSON.
                page.add_init_script('window.DecompressionStream = undefined')
                files.clear()
                page.goto(base+'?region=NS')
                page.wait_for_selector('#results button')
                assert 'terrestrial-ns.json' in files
                assert 'terrestrial-ns.columns.gz' not in files
                assert not errors, errors
                browser.close()
        finally:
            server.shutdown()

if __name__ == '__main__':
    run()
