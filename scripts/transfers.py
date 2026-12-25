"""Build smaller, lossless browser copies without changing published JSON links."""
from hashlib import sha256
import gzip
import json


# Leave small responses to the normal HTTP compressor. Reassess these budgets
# with the next source review if the size of an edition changes materially.
MIN_BYTES = 200_000
TRANSFER_BUDGET = 5_000_000
DEFAULT_BUDGET = 1_500_000


def pack(data):
    """Keep the original row order. Comparison groups point to row positions."""
    rows = data['rows']
    width = 18 if data['source']['kind'] == 'terrestrial' else 12
    header = {k: v for k, v in data.items() if k != 'rows'}
    header.update(length=len(rows), columns=[])
    if 'pairs' in header:
        # Previous rows are contiguous within each comparison group. Current
        # rows retain their original order and can move in either direction.
        pairs = header.pop('pairs')
        before, after, moves = [], [], []
        previous = cursor = 0
        for start, end, ids in pairs:
            if start != cursor or start > end:
                raise ValueError('Invalid comparison group')
            before.append(end - start)
            after.append(len(ids))
            cursor = end
            for row_id in ids:
                moves.append(row_id - previous)
                previous = row_id
        if cursor != len(rows):
            raise ValueError('Incomplete comparison groups')
        header['groups'] = [before, after, moves]
    references = bytearray()
    for number in range(width):
        values = {}
        previous = 0
        for row in rows:
            # Each column has a local table. Similar records tend to share
            # the last value or use the next one, so store signed differences.
            value = row[number]
            current = values.setdefault(value, len(values))
            difference = current - previous
            previous = current
            # Zigzag variable-length integer. 0, -1, +1, -2 encode as 0,1,2,3.
            n = 2 * difference if difference >= 0 else -2 * difference - 1
            while n >= 128:
                references.append((n & 127) | 128)
                n >>= 7
            references.append(n)
        header['columns'].append(list(values))
    # JSON strings always escape embedded line breaks.
    encoded = json.dumps(header, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode()
    return gzip.compress(encoded + b'\n' + references, compresslevel=6, mtime=0)


def publish_transfer(output, filename):
    path = output / filename
    if path.stat().st_size < MIN_BYTES:
        return
    # Compare like with like. Ordinary Pages JSON can already use HTTP gzip.
    raw = path.read_bytes()
    standard = len(gzip.compress(raw, compresslevel=6, mtime=0))
    compressed = pack(json.loads(raw))
    use = len(compressed) < standard * 0.95
    size = len(compressed) if use else standard
    print(f'{filename}: {len(raw):,} JSON bytes, {standard:,} gzip bytes, {size:,} browser bytes')
    budget = DEFAULT_BUDGET if filename == 'terrestrial-bc.json' else TRANSFER_BUDGET
    if size > budget:
        raise ValueError(f'{filename}: {size:,} bytes exceeds the {budget:,} byte transfer budget')
    if use:
        target = path.with_suffix('.columns.gz')
        target.write_bytes(compressed)
        return dict(format='columns-v1', file=target.name, bytes=size, sha256=sha256(compressed).hexdigest())


def publish_transfers(output, shards, changes):
    for shard in shards:
        packed = publish_transfer(output, shard['file'])
        if packed:
            shard['packed'] = packed
    for region, entry in changes['regions'].items():
        packed = publish_transfer(output, f'changes-{region.lower()}.json')
        if packed:
            entry['packed'] = packed
