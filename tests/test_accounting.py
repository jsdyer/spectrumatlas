import csv
import hashlib
import io
import json
import tempfile
import unittest
import zipfile
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from scripts.accounting import REVIEWED, compare, latest_imports, verify_output
from scripts.build import FIXED_FIELDS, PROVINCES, compact, fixed_rows, prepare
from scripts.site_rows import SITE_HEADER, site_rows


def fixed(region='NL'):
    cells = [''] * 61
    for key, value in {'function': 'TX', 'frequency': '5950', 'record': '10', 'province': region,
                       'latitude': '46.6', 'longitude': '-48.65' if region == 'NL' else '-72.1',
                       'authorization': '001-9', 'class': 'FX', 'date': '2024-03-18'}.items():
        cells[FIXED_FIELDS[key]] = value
    return cells


def encoded(rows):
    text = io.StringIO()
    csv.writer(text).writerows(rows)
    return text.getvalue()


class Imports(unittest.TestCase):
    def test_fixed_offshore_and_accounting(self):
        # Exercise the real ZIP path including nonregional stations and a missing frequency.
        rows = [fixed(k) for k in PROVINCES] + [fixed(''), fixed('US'), fixed('IP')]
        rows[0][31] = 'a' * 101000
        rows[1][1] = '0'
        rows[2][0] = 'RX'
        raw = encoded(rows).encode()
        with tempfile.TemporaryDirectory() as td, redirect_stdout(io.StringIO()):
            root = Path(td)
            with zipfile.ZipFile(root / 'test.zip', 'w') as z:
                z.writestr(zipfile.ZipInfo('TAFL_LTAF_Fixe.csv', (2024, 4, 1, 0, 0, 0)), raw)
            ref = dict(extractDate='2024-03-01', regions={k: 1 for k in PROVINCES},
                       sourceRows=16, mappedRows=13, withTx=11)
            files, report = prepare('fixed', root / 'test.zip', root, ref, None)
            self.assertEqual(report['sourceRows'], 16)
            self.assertEqual(report['mappedRows'], 13)
            self.assertEqual(report['withTx'], 11)
            self.assertEqual(report['receiveOnly'], 1)
            self.assertEqual(report['withoutFrequency'], 1)
            self.assertEqual(report['excludedByReason'], {'IP': 1, 'US': 1, 'missingProvince': 1})
            self.assertEqual(report['csvSha256'], hashlib.sha256(raw).hexdigest())
            for info in files:
                data = json.loads((root / info['file']).read_text())
                self.assertEqual(data['source'], info)
                self.assertEqual(len(data['rows']), info['count'])
            nl = json.loads((root / 'fixed-nl.json').read_text())
            self.assertEqual(nl['rows'][0][:4], [46.6, -48.65, 5950, None])
            nl['rows'].pop()
            (root / 'fixed-nl.json').write_text(json.dumps(nl))
            with self.assertRaisesRegex(ValueError, 'regional output'):
                verify_output(root, files, report)

    def test_unexplained_changes_stop_even_after_a_good_first_row(self):
        for field, value in [('function', 'XX'), ('latitude', '-81'), ('longitude', '-1'),
                             ('frequency', 'NaN'), ('province', 'XX'), ('date', '??'),
                             ('authorization', 'radio'), ('record', '-99')]:
            row = fixed()
            row[FIXED_FIELDS[field]] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                for record in fixed_rows(io.StringIO(encoded([fixed(), row])), {}):
                    compact(record, 'fixed', {})
        with self.assertRaises(ValueError):
            list(fixed_rows(io.StringIO(encoded([fixed(), fixed()[:-1]])), {}))

    def test_reordered_header_or_partial_station(self):
        header = SITE_HEADER.copy()
        header[25], header[26] = header[26], header[25]
        with self.assertRaisesRegex(ValueError, 'schema'):
            list(site_rows(io.StringIO(''), header, PROVINCES, {}))
        row = [''] * 61
        row[13] = '#N/A'
        stats = {}
        self.assertEqual(list(site_rows(io.StringIO(encoded([row])), SITE_HEADER, PROVINCES, stats)), [row])
        self.assertEqual(stats['source_rows'], 1)
        row[25] = '10'
        with self.assertRaises(ValueError):
            list(site_rows(io.StringIO(encoded([row])), SITE_HEADER, PROVINCES, {}))

    def test_no_live_manifest_uses_reviewed_reference(self):
        with patch('scripts.accounting.urlopen', side_effect=OSError()), redirect_stdout(io.StringIO()):
            self.assertEqual(latest_imports(), {})
        for ref in json.loads(REVIEWED.read_text()).values():
            self.assertEqual(set(ref['regions']), set(PROVINCES))
            self.assertEqual(sum(ref['regions'].values()), ref['mappedRows'])
            self.assertEqual(ref['sourceRows'], ref['mappedRows'] + sum(ref['excludedByReason'].values()))
            self.assertRegex(ref['csvSha256'], r'^[0-9a-f]{64}$')


class CrossEdition(unittest.TestCase):
    def setUp(self):
        self.snapshot = dict(extractDate='2023-12-01', sourceRows=101, mappedRows=100,
                             excludedByReason={'missingProvince': 1}, withTx=80, receiveOnly=20,
                             withoutFrequency=0, recoveredRows=1, regions={'NL': 10, 'MB': 90},
                             csvSha256='a' * 64)

    def test_reissued_data_or_unaccounted_row(self):
        ref = self.snapshot
        for changed in [dict(csvSha256='b' * 64), dict(sourceRows=100), dict(mappedRows=99),
                        dict(withTx=79), dict(regions={'NL': 9, 'MB': 91}), dict(recoveredRows=102)]:
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                compare('test', {**ref, **changed}, ref, None)
        reviewed = dict(ref, csvSha256='b' * 64)
        compare('test', reviewed, reviewed, ref)

    def test_regional_drop_despite_steady_total_and_rollback(self):
        current = dict(self.snapshot, extractDate='2024-01-01')
        future = dict(current, extractDate='2024-02-01', regions={'NL': 8, 'MB': 92})
        with self.assertRaisesRegex(ValueError, 'NL'):
            compare('test', future, self.snapshot, current)
        with self.assertRaisesRegex(ValueError, 'older'):
            compare('test', self.snapshot, self.snapshot, current)
        compare('test', current, self.snapshot, {})

    def test_check_last_release_even_when_newer_than_reviewed_floor(self):
        recent = dict(self.snapshot, extractDate='2024-01-01', regions={'NL': 13, 'MB': 87})
        future = dict(self.snapshot, extractDate='2024-02-01')
        with self.assertRaisesRegex(ValueError, 'NL'):
            compare('test', future, self.snapshot, recent)
