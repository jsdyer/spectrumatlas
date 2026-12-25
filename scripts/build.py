"""Build province-split ISED Spectrum Atlas datasets and a vendored map engine."""
import argparse
from contextlib import ExitStack
from collections import Counter
import csv
from datetime import date
import hashlib
import io
import json
import math
from pathlib import Path
import shutil
import re
import tarfile
import tempfile
from urllib.request import Request, urlopen
import zipfile

if __package__:
    from .transfers import publish_transfers
    from .examples import publish
    from .editions import publish_changes
    from .authorization_data import FILES as AUTH_FILES, read_archive
    from .site_rows import NUMBER, site_rows
    from .accounting import REVIEWED, compare, latest_imports, verify_output
else:
    from transfers import publish_transfers
    from examples import publish
    from editions import publish_changes
    from authorization_data import FILES as AUTH_FILES, read_archive
    from site_rows import NUMBER, site_rows
    from accounting import REVIEWED, compare, latest_imports, verify_output

ROOT = Path(__file__).resolve().parents[1]
SOURCE = 'https://ised-isde.canada.ca/site/spectrum-management-system/en/spectrum-management-system-data/download-sms-data'
BASE = 'https://www.ic.gc.ca/engineering/SMS_TAFL_Files/'
EXTRACTS = {'fixed': AUTH_FILES['fixed'], 'terrestrial': 'Site_Data_Extract_FX.zip', **{k:v for k,v in AUTH_FILES.items() if k != 'fixed'}}
LEAFLET = 'https://registry.npmjs.org/leaflet/-/leaflet-1.9.4.tgz'
# Registry SHA-512 integrity for Leaflet 1.9.4.
LEAFLET_SHA512 = 'sha512-nxS1ynzJOmOlHp+iL3FyWqK89GtNL8U8rvlMOsQdTTssxZwCXh8N2NB3GDQOL+YR3XnWyZAxwQixURb+FA74PA=='
PROVINCES = ('AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT')
SITE_FIELDS = ('province_code', 'latitude', 'longitude', 'tx_frequency', 'rx_frequency',
               'licence_category*', 'technology', 'location', 'licensee_name*',
               'licence_number', 'record_id', 'date_last_changed', 'station_type',
               'site_type', 'structure_type', 'structure_height', 'tx_ant_height',
               'tx_ant_omni_indicator', 'tx_ant_azimuth')
FIXED_FIELDS = {
    'function': 0, 'frequency': 1, 'record': 2, 'location': 31, 'callsign': 33,
    'class': 35, 'province': 39, 'latitude': 40, 'longitude': 41,
    'authorization': 47, 'status': 51, 'date': 52, 'holder': 54,
}
STATUS = {
    'G': 'Granted', 'NG': 'Not granted', 'P': 'Preliminarily granted',
    '-4': 'Preliminarily cancelled', '-3': 'Modified', '-2': 'Cancelled',
    '11': 'Authorized', '12': 'Passed technical analysis', '13': 'Passed safety check',
    '14': 'Passed coordination', '15': 'Technical analysis', '16': 'On-air testing',
}


def download(url, destination, maximum):
    request = Request(url, headers={'User-Agent': 'CoolCode Spectrum Atlas public data build'})
    with urlopen(request, timeout=90) as response, destination.open('wb') as file:
        size = 0
        while chunk := response.read(1048576):
            size += len(chunk)
            if size > maximum:
                raise ValueError(f'Unexpected download size at {url}')
            file.write(chunk)


def real_number(value):
    try:
        number = float(value)
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def compact(row, kind, fields):
    if kind == 'terrestrial':
        get = lambda field: row[fields[field]].strip()
        province = get('province_code')
        if province not in PROVINCES:
            raise ValueError('Unknown province')
        lat, lng = real_number(get('latitude')), real_number(get('longitude'))
        tx, rx = real_number(get('tx_frequency')), real_number(get('rx_frequency'))
        category = ' · '.join(s for s in (get('licence_category*'), get('technology')) if s)
        direction = get('tx_ant_omni_indicator')
        if direction == 'D' and get('tx_ant_azimuth'):
            direction += get('tx_ant_azimuth')
        data = (get('location'), get('licensee_name*'), get('licence_number'), get('record_id'),
                category, get('station_type'), '', get('date_last_changed'),
                get('site_type'), get('structure_type'), get('structure_height'), get('technology'), get('tx_ant_height'), direction)
    else:
        get = lambda field: row[FIXED_FIELDS[field]].strip()
        province = get('province')
        if province not in PROVINCES:
            raise ValueError('Unknown province')
        lat, lng = real_number(get('latitude')), real_number(get('longitude'))
        frequency = real_number(get('frequency'))
        function = get('function').upper()
        if function not in ('TX', 'RX'):
            raise ValueError('Invalid TAFL station function')
        tx, rx = (frequency, None) if function == 'TX' else (None, frequency)
        raw_status = get('status')
        status = STATUS.get(raw_status, raw_status)
        data = (get('location'), get('holder'), get('authorization'), get('record'),
                get('class'), get('callsign'), status, get('date'))
    # ISED files fixed equipment east of Newfoundland, including offshore platforms.
    eastern_limit = -45 if kind == 'fixed' and province == 'NL' else -50
    if lat is None or lng is None or not (40 <= lat <= 84 and -142 <= lng <= eastern_limit):
        raise ValueError('Review unexpected station coordinates')
    tx = round(tx, 6) if tx is not None and tx > 0 else None
    rx = round(rx, 6) if rx is not None and rx > 0 else None
    # Spectrum Explorer counts distinct terrestrial coordinate pairs as published.
    if kind == 'fixed':
        lat, lng = round(lat, 6), round(lng, 6)
    return province, (lat, lng, tx, rx, *data)


def fixed_rows(source, stats):
    """Headerless TAFL records. Check landmarks on every line, including exclusions."""
    stats.update(source_rows=0, recovered_width=0)
    reader = csv.reader(source, strict=True)
    for row in reader:
        if len(row) != 61:
            raise ValueError(f'Review TAFL column count at line {reader.line_num}')
        get = lambda k: row[FIXED_FIELDS[k]].strip()
        try:
            date.fromisoformat(get('date'))
        except ValueError:
            raise ValueError(f'Invalid TAFL date at line {reader.line_num}') from None
        if (get('function') not in ('TX', 'RX')
                or get('class') not in ('FX', 'MO')
                or not get('record').isascii() or not get('record').isdecimal()
                or not re.fullmatch(r'[0-9]+-[0-9]+', get('authorization'))
                or not NUMBER.fullmatch(get('frequency'))
                or not 0 <= float(get('frequency')) < 300000
                or any(not NUMBER.fullmatch(get(k)) or real_number(get(k)) is None
                       for k in ('latitude', 'longitude'))):
            raise ValueError(f'Review TAFL fields at line {reader.line_num}')
        stats['source_rows'] += 1
        yield row


def prepare(kind, path, output, reviewed, previous):
    counts = dict.fromkeys(PROVINCES, 0)
    tables = {key: {'': 0} for key in PROVINCES}
    stats = {}
    excluded = Counter()
    frequencies = Counter()
    with ExitStack() as stack:
        streams = {p: stack.enter_context(tempfile.TemporaryFile(mode='w+', encoding='utf-8'))
                   for p in PROVINCES}
        archive = stack.enter_context(zipfile.ZipFile(path))
        members = [item for item in archive.infolist() if item.filename.lower().endswith('.csv')]
        if (len(members) != 1 or members[0].filename != EXTRACTS[kind][:-4] + '.csv'
                or not 100000 <= members[0].file_size <= 3000000000):
            raise ValueError('Unexpected ISED ZIP archive contents')
        member = members[0]
        extract_date = date(*member.date_time[:3]).isoformat()
        with archive.open(member) as source:
            digest = hashlib.file_digest(source, 'sha256').hexdigest()
        with io.TextIOWrapper(archive.open(member), encoding='utf-8-sig', newline='') as text:
            fields = {}
            if kind == 'terrestrial':
                header = next(csv.reader(text, strict=True), [])
                read = site_rows(text, header, PROVINCES, stats)
                fields = {key: header.index(key) for key in SITE_FIELDS}
            else:
                read = fixed_rows(text, stats)
            for row in read:
                if kind == 'terrestrial':
                    # The validated reader permits an empty region only for a
                    # declared #N/A record without any station detail.
                    if not row[fields['province_code']].strip():
                        excluded['noStationDetails'] += 1
                        continue
                else:
                    region = row[FIXED_FIELDS['province']].strip()
                    if region in ('', 'US', 'IP'):
                        excluded[region or 'missingProvince'] += 1
                        continue
                try:
                    province, values = compact(row, kind, fields)
                except ValueError as error:
                    raise ValueError(f"{kind} record {stats['source_rows']}: {error}") from error
                frequencies['withTx' if values[2] else 'receiveOnly' if values[3] else 'withoutFrequency'] += 1
                table = tables[province]
                indexes = [table.setdefault(value, len(table)) for value in values[4:]]
                if counts[province]:
                    streams[province].write(',')
                streams[province].write(json.dumps((*values[:4], *indexes), separators=(',', ':')))
                counts[province] += 1
        report = dict(file=member.filename, extractDate=extract_date, csvSha256=digest,
                      sourceRows=stats['source_rows'], excludedByReason=dict(excluded),
                      recoveredRows=stats['recovered_width'], mappedRows=sum(counts.values()),
                      withTx=frequencies['withTx'], receiveOnly=frequencies['receiveOnly'],
                      withoutFrequency=frequencies['withoutFrequency'], regions=counts)
        print(json.dumps(report, sort_keys=True))
        if not all(counts.values()):
            raise ValueError(f'Missing {kind} region')
        compare(kind, report, reviewed, previous)
        shards = []
        for province in PROVINCES:
            filename = f'{kind}-{province.lower()}.json'
            info = dict(kind=kind, province=province, file=filename, count=counts[province],
                        extractDate=extract_date, csvSha256=digest)
            spool = streams[province]
            with (output / filename).open('w', encoding='utf-8') as target:
                target.write('{"source":')
                json.dump(info, target, separators=(',', ':'))
                target.write(',"index":')
                json.dump(list(tables.pop(province)), target, ensure_ascii=False, separators=(',', ':'))
                target.write(',"rows":[')
                spool.seek(0)
                shutil.copyfileobj(spool, target)
                target.write(']}')
            shards.append(info)
            print(f'{filename}: {counts[province]:,} rows · {((output / filename).stat().st_size / 1048576):.1f} MiB')
    verify_output(output, shards, report)
    return shards, report


def prepare_authorization(kind, path, output, reviewed, previous):
    """Build province shards for each additional authorization service.
    Keep rows in their source layer, including its RX-only and unassigned-frequency records.
    """
    tables = {p: {'': 0} for p in PROVINCES}
    records = {p: [] for p in PROVINCES}
    def consume(row, province, lat, lon, mhz):
        frequency = float(mhz) if mhz is not None else None
        tx, rx = (frequency, None) if row[0] == 'TX' else (None, frequency)
        values = (row[31], row[54], row[47], row[2], row[35], row[33],
                  STATUS.get(row[51], row[51]), row[52])
        table = tables[province]
        records[province].append([lat, lon, tx, rx, *(table.setdefault(v, len(table)) for v in values)])
    report = read_archive(path, kind, consume)
    compare(kind, report, reviewed, previous)
    shards = []
    for province in PROVINCES:
        filename = f'{kind}-{province.lower()}.json'
        info = dict(kind=kind, province=province, file=filename, count=len(records[province]),
                    extractDate=report['extractDate'], csvSha256=report['csvSha256'])
        (output / filename).write_text(json.dumps(dict(source=info, index=list(tables.pop(province)),
              rows=records.pop(province)), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        shards.append(info)
    verify_output(output, shards, report)
    print(json.dumps(report, sort_keys=True))
    return shards, report


def map_engine(path, output):
    import base64
    digest = base64.b64encode(hashlib.sha512(path.read_bytes()).digest()).decode()
    if 'sha512-' + digest != LEAFLET_SHA512:
        raise ValueError('Unexpected Leaflet package checksum')
    with tarfile.open(path, 'r:gz') as archive:
        for internal, external in (
            ('package/dist/leaflet.js', 'leaflet.js'),
            ('package/dist/leaflet.css', 'leaflet.css'),
            ('package/LICENSE', 'LEAFLET-LICENSE.txt'),
        ):
            with archive.extractfile(internal) as source, (output / external).open('wb') as target:
                shutil.copyfileobj(source, target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fixed', type=Path, help='Reuse a saved official fixed service ZIP')
    parser.add_argument('--terrestrial', type=Path, help='Reuse a saved official terrestrial sites ZIP')
    for kind in AUTH_FILES:
        if kind != 'fixed':
            parser.add_argument('--' + kind, type=Path, help='Reuse official ' + kind + ' ZIP')
    parser.add_argument('--leaflet', type=Path, help='Reuse a saved copy of the pinned Leaflet npm tarball')
    cli = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='spectrumatlas-') as working_dir:
        working = Path(working_dir)
        output = working / 'dist'
        shutil.copytree(ROOT / 'web', output)
        shards, imports = [], {}
        reviewed = json.loads(REVIEWED.read_text(encoding='utf-8'))
        previous = {} if cli.fixed and cli.terrestrial else latest_imports()
        for kind, filename in EXTRACTS.items():
            path = getattr(cli, kind) or working / filename
            if not getattr(cli, kind):
                download(BASE + filename, path, maximum=250000000)
            builder = prepare if kind in ('fixed', 'terrestrial') else prepare_authorization
            files, imports[kind] = builder(kind, path, output, reviewed[kind], previous.get(kind))
            shards.extend(files)
        leaf = cli.leaflet or working / 'leaflet.tgz'
        if not cli.leaflet:
            download(LEAFLET, leaf, maximum=2000000)
        map_engine(leaf, output)
        publish(output, shards, SOURCE)
        changes = publish_changes(output, imports['terrestrial'])
        publish_transfers(output, shards, changes)
        (output / 'manifest.json').write_text(
            json.dumps({'built': date.today().isoformat(), 'source': SOURCE, 'imports': imports, 'shards': shards, 'changes': changes}, separators=(',', ':')),
            encoding='utf-8',
        )
        (output / '.nojekyll').touch()
        destination = ROOT / 'dist'
        shutil.rmtree(destination, ignore_errors=True)
        shutil.move(str(output), destination)


if __name__ == '__main__':
    main()
