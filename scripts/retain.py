"""Reproduce the reviewed baseline from the archived official ZIP, offline."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile

from build import prepare
from editions import BASE, keep_regions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('output', type=Path, help='New directory for comparing rebuilt regional hashes')
    args = parser.parse_args()
    info = json.loads((BASE / 'source.json').read_text())
    with args.archive.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != info['archiveSha256']:
            raise ValueError('Unexpected historical archive')
    with tempfile.TemporaryDirectory() as folder:
        _, report = prepare('terrestrial', args.archive, Path(folder), info['report'], None)
        if report != info['report']:
            raise ValueError('Check historical report before retaining')
        args.output.mkdir()
        keep_regions(Path(folder), args.output, report)
        if (BASE / 'regions.json').read_bytes() != (args.output / 'regions.json').read_bytes():
            raise ValueError('Regional data changed. Review the importer and the baseline together.')


if __name__ == '__main__':
    main()
