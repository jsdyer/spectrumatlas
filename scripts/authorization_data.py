"""ISED SMS authorization CSV importer (61 fields, documented MHz and WGS84).
Shared by Spectrum Explorer and Spectrum Atlas; preserve file provenance.
"""
from collections import Counter
import csv
from datetime import date
from decimal import Decimal, InvalidOperation
import hashlib
import io
import math
import re
from zipfile import ZipFile

BASE = 'https://www.ic.gc.ca/engineering/SMS_TAFL_Files/'
FILES = {
    'broadcast': 'TAFL_Broadcast-LTAF_RadioDiff.zip',
    'fixed': 'TAFL_LTAF_Fixe.zip',
    'landmobile': 'TAFL_LandMobile-LTAF_MobileTerrestre.zip',
    'aero': 'TAFL_LTAF_Aero.zip',
    'maritime': 'TAFL_LTAF_Maritime.zip',
    'satellite': 'TAFL_LTAF_Satellite.zip',
}
LABELS = dict(broadcast='Broadcasting', fixed='Fixed radio', landmobile='Land mobile',
              aero='Aeronautical', maritime='Maritime', satellite='Satellite earth stations')
REGIONS = tuple('AB BC MB NB NL NS NT NU ON PE QC SK YT'.split())
NONREGIONAL = {'': 'missingProvince', 'US': 'US', 'IP': 'IP', 'CW': 'CW',
               'Ontario, Quebec, Manitoba': 'multipleProvinces'}

def rows(text, stats, kind):
    """Known malformed channel quote is repaired only with all 61 fields intact."""
    for line_no, line in enumerate(text, 1):
        try:
            row, = csv.reader([line], strict=True)
        except csv.Error:
            # Reviewed land-mobile defect: extraneous quotation mark after E369 in field 8.
            fields = line.rstrip('\r\n')[1:-1].split('","')
            if (kind != 'landmobile' or len(fields) != 61
                    or fields[7] != 'E369"' or not line.startswith('"')
                    or not line.rstrip('\r\n').endswith('"')):
                raise ValueError(f'{kind}: unreviewed source quoting on line {line_no}') from None
            repaired = line.replace(',"E369"",', ',"E369",', 1)
            row, = csv.reader([repaired], strict=True)
            stats['recoveredRows'] += 1
        if len(row) != 61:
            raise ValueError(f'{kind}: expected 61 columns on line {line_no}')
        row = [v.strip() for v in row]
        if row[0] not in ('TX', 'RX') or not re.fullmatch(r'[0-9]+', row[2]):
            raise ValueError(f'{kind}: invalid function or frequency ID on line {line_no}')
        try:
            frequency = Decimal(row[1])
        except InvalidOperation:
            raise ValueError(f'{kind}: invalid frequency on line {line_no}') from None
        if not frequency.is_finite() or not 0 <= frequency < 300000:
            raise ValueError(f'{kind}: frequency out of range on line {line_no}')
        if row[52]:
            date.fromisoformat(row[52])
        stats['sourceRows'] += 1
        yield row, frequency

def values(row, frequency):
    """Same mapped inclusion and six-decimal coordinates used by Atlas.
    Region-less, multi-region and out-of-Canada records are counted as exclusions.
    Frequency zero is an unspecified value, not an assignment at 0 Hz.
    """
    region = row[39]
    if region not in REGIONS:
        if region not in NONREGIONAL:
            raise ValueError(f'Unreviewed authorization province code: {region!r}')
        return None, NONREGIONAL[region]
    try:
        lat, lon = float(row[40]), float(row[41])
    except ValueError:
        return None, 'missingCoordinates'
    if not (math.isfinite(lat) and math.isfinite(lon) and 40 <= lat <= 84 and -142 <= lon <= (-45 if region == 'NL' else -50)):
        return None, 'outsideMapCoordinates'
    return (region, round(lat, 6), round(lon, 6), frequency if frequency else None), None

def read_archive(path, kind, consume):
    """Call consume(row, region, lat, lon, MHz Decimal-or-None) once per mapped row."""
    stats = dict(sourceRows=0, recoveredRows=0)
    excluded, totals, frequencies = Counter(), Counter(dict.fromkeys(REGIONS, 0)), Counter()
    with ZipFile(path) as z:
        members = z.infolist()
        if len(members) != 1 or members[0].filename != FILES[kind][:-4] + '.csv':
            raise ValueError(f'{kind}: unexpected archive contents')
        member = members[0]
        if not 0 < member.file_size <= 3_000_000_000:
            raise ValueError(f'{kind}: unexpected archive size')
        with z.open(member) as raw:
            digest = hashlib.file_digest(raw, 'sha256').hexdigest()
        with io.TextIOWrapper(z.open(member), encoding='utf-8-sig', newline='') as source:
            for row, frequency in rows(source, stats, kind):
                item, reason = values(row, frequency)
                if reason:
                    excluded[reason] += 1
                    continue
                region, lat, lon, mhz = item
                totals[region] += 1
                frequencies['withoutFrequency' if mhz is None else 'withTx' if row[0] == 'TX' else 'receiveOnly'] += 1
                consume(row, region, lat, lon, mhz)
    report = dict(file=member.filename, extractDate=date(*member.date_time[:3]).isoformat(),
                  csvSha256=digest, **stats, excludedByReason=dict(excluded),
                  mappedRows=sum(totals.values()), regions=dict(totals),
                  withTx=frequencies['withTx'], receiveOnly=frequencies['receiveOnly'],
                  withoutFrequency=frequencies['withoutFrequency'])
    if not report['mappedRows'] or report['sourceRows'] != report['mappedRows'] + sum(excluded.values()):
        raise ValueError(f'{kind}: source total does not reconcile')
    return report
