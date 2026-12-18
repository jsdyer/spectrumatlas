"""Compare ISED terrestrial editions without treating record IDs as individual antennas."""
from collections import Counter, defaultdict
import hashlib
import json
import lzma
from pathlib import Path

BASE = Path(__file__).resolve().parents[1] / 'retained'


def keep_regions(source, target, report):
    """Store validated, contact-free Atlas shards. Hash the uncompressed JSON."""
    checks = {}
    for province in report['regions']:
        payload = (source / f'terrestrial-{province.lower()}.json').read_bytes()
        checks[province] = hashlib.sha256(payload).hexdigest()
        (target / f'{province}.json.xz').write_bytes(lzma.compress(payload, preset=3))
    (target / 'regions.json').write_text(json.dumps(checks, indent=2, sort_keys=True) + '\n')


def baseline(province, reference):
    digest = json.loads((BASE / 'regions.json').read_text())[province]
    raw = lzma.decompress((BASE / f'{province}.json.xz').read_bytes())
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError(f'{province}: damaged historical region')
    data = json.loads(raw)
    verify(data, province, reference)
    return data


def verify(data, province, report):
    info = data['source']
    if (info['province'] != province or info['kind'] != 'terrestrial'
            or info['csvSha256'] != report['csvSha256'] or info['extractDate'] != report['extractDate']
            or len(data['rows']) != info['count'] or info['count'] != report['regions'][province]):
        raise ValueError(f'{province}: mismatched comparison edition')


def groups(data):
    index = data['index']
    result = defaultdict(list)
    for n, row in enumerate(data['rows']):
        key = (index[row[6]], index[row[7]])
        if not all(key):
            raise ValueError('Missing licence or record ID in terrestrial comparison')
        result[key].append(n)
    return result


def signature(data, ids):
    # Retain duplicate counts, but ignore ordering and dictionary positions.
    index = data['index']
    return Counter((*row[:4], *map(index.__getitem__, row[4:]))
                   for row in (data['rows'][i] for i in ids))


def difference(old, new):
    if (old['source']['province'] != new['source']['province']
            or old['source']['extractDate'] >= new['source']['extractDate']):
        raise ValueError('Need two ordered editions of the same region')
    earlier = groups(old)
    later = groups(new)
    totals = dict(added=0, changed=0, absent=0, unchanged=0)
    labels = {'': 0}
    saved = []
    pairs = []

    def retain(ids, other):
        # Each group references consecutive old rows and current map row numbers.
        start = len(saved)
        for n in ids:
            row = old['rows'][n]
            saved.append([*row[:4], *(labels.setdefault(old['index'][v], len(labels)) for v in row[4:])])
        pairs.append([start, len(saved), other])

    for key, ids in earlier.items():
        other = later.pop(key, [])
        if other and signature(old, ids) == signature(new, other):
            totals['unchanged'] += 1
            continue
        totals['changed' if other else 'absent'] += 1
        retain(ids, other)
    totals['added'] = len(later)
    for ids in later.values():
        retain([], ids)
    if (len(earlier) != totals['absent'] + totals['changed'] + totals['unchanged']
            or len(pairs) != totals['added'] + totals['changed'] + totals['absent']
            or len(old['rows']) - len(saved) != len(new['rows']) - sum(len(p[2]) for p in pairs)):
        raise ValueError('Failed to reconcile edition differences')
    return dict(previous=old['source'], source=new['source'], totals=totals,
                index=list(labels), rows=saved, pairs=pairs)


def publish_changes(output, current):
    reference = json.loads((BASE / 'source.json').read_text())['report']
    if set(current['regions']) != set(reference['regions']):
        raise ValueError('Edition coverage mismatch')
    files = {}
    for province in current['regions']:
        old = baseline(province, reference)
        data = json.loads((output / f'terrestrial-{province.lower()}.json').read_bytes())
        verify(data, province, current)
        result = difference(old, data)
        digest = hashlib.sha256()
        path = output / f'changes-{province.lower()}.json'
        with path.open('wb') as stream:
            payload = json.dumps(result, ensure_ascii=False, separators=(',', ':')).encode()
            digest.update(payload)
            stream.write(payload)
        files[province] = dict(sha256=digest.hexdigest(), bytes=len(payload), **result['totals'])
        print('ISED comparison', province, result['totals'])
        del old, data, result, payload
    return dict(extractDate=reference['extractDate'], csvSha256=reference['csvSha256'], regions=files)
