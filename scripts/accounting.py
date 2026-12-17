"""Reconcile the two ISED files and compare editions before replacing any map."""
from datetime import date
from http.client import HTTPException
import json
from pathlib import Path
from urllib.request import Request, urlopen


REVIEWED = Path(__file__).with_name('reviewed-extracts.json')
LIVE = 'https://coolcode.ca/spectrumatlas/manifest.json'


def latest_imports():
    """The public manifest supplements, but cannot replace, the reviewed floor."""
    request = Request(LIVE, headers={'User-Agent': 'CoolCode Spectrum Atlas import check'})
    try:
        with urlopen(request, timeout=15) as response:
            if response.url != LIVE:
                raise ValueError('unexpected manifest redirect')
            previous = json.loads(response.read(100000))['imports']
        for kind in ('fixed', 'terrestrial'):
            report = previous[kind]
            date.fromisoformat(report['extractDate'])
            check_totals(kind, report)
        return previous
    except (OSError, HTTPException, ValueError, KeyError, TypeError, AttributeError):
        print('::warning::Previous Atlas import totals unavailable. Using reviewed reference.')
        return {}


def check_totals(kind, report):
    if report['sourceRows'] != report['mappedRows'] + sum(report['excludedByReason'].values()):
        raise ValueError(f'{kind}: source rows do not reconcile')
    if report['mappedRows'] != sum(report['regions'].values()):
        raise ValueError(f'{kind}: regional counts do not reconcile')
    if report['mappedRows'] != report['withTx'] + report['receiveOnly'] + report['withoutFrequency']:
        raise ValueError(f'{kind}: frequency counts do not reconcile')
    if not 0 <= report['recoveredRows'] <= report['withTx']:
        raise ValueError(f'{kind}: repaired records must be a subset of mapped TX records')


def compare(kind, report, reviewed, previous):
    """A changed same-day file needs a deliberate review, including corrected reissues."""
    check_totals(kind, report)
    edition = date.fromisoformat(report['extractDate'])
    if edition > date.today():
        raise ValueError(f'{kind}: future extract date')
    references = [reviewed]
    # A reviewed correction supersedes the published manifest for that edition.
    if previous and date.fromisoformat(previous['extractDate']) > date.fromisoformat(reviewed['extractDate']):
        references.append(previous)
    for ref in references:
        old = date.fromisoformat(ref['extractDate'])
        if edition < old:
            raise ValueError(f'{kind}: older extract than {old}')
        if edition == old:
            if report['csvSha256'] != ref['csvSha256']:
                raise ValueError(f'{kind}: source changed for the same edition {old}')
            for key in ('sourceRows', 'mappedRows', 'withTx', 'regions', 'excludedByReason'):
                if report[key] != ref[key]:
                    raise ValueError(f'{kind}: {key} changed for identical source {old}')
            continue
        for label in ('sourceRows', 'mappedRows', 'withTx'):
            if report[label] < .90 * ref[label]:
                raise ValueError(f'{kind}: {label} dropped over 10% since {old}')
        for region, prior in ref['regions'].items():
            if report['regions'][region] < .90 * prior:
                raise ValueError(f'{kind}: {region} count dropped over 10% since {old}')


def verify_output(output, files, report):
    """Reopen the actual JSON one province at a time before publishing it."""
    regions = {}
    with_tx = 0
    receive_only = 0
    for info in files:
        path = output / info['file']
        with path.open(encoding='utf-8') as f:
            data = json.load(f)
        rows = data['rows']
        if (data['source'] != info or info['csvSha256'] != report['csvSha256']
                or info['count'] != len(rows) or info['province'] in regions):
            raise ValueError(f'{path.name}: regional output and source do not match')
        regions[info['province']] = len(rows)
        width = 12 if info['kind'] == 'fixed' else 18
        for row in rows:
            if len(row) != width:
                raise ValueError(f'{path.name}: wrong field count')
            if row[2] is not None:
                with_tx += 1
            elif row[3] is not None:
                receive_only += 1
        del data, rows
    if (regions != report['regions'] or with_tx != report['withTx']
            or receive_only != report['receiveOnly']):
        raise ValueError('Regional output does not reconcile with the import')
