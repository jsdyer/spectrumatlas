import json
import unittest
from scripts.accounting import check_totals
from scripts.editions import BASE, baseline, difference, groups, verify


def sample(when, source):
    index = {'': 0}
    rows = []
    for key, mhz in source:
        fields = ['Somewhere', 'A provider', '101-2', key] + [''] * 10
        rows.append([44.65, -63.58, mhz, None] + [index.setdefault(k, len(index)) for k in fields])
    return dict(source=dict(province='NS', kind='terrestrial', extractDate=when, count=len(rows),
                            csvSha256=when), index=list(index), rows=rows)


class Editions(unittest.TestCase):
    def test_same_id_different_sectors_preserve_old_values_and_duplicates(self):
        a = sample('2026-09-01', [('B', 700), ('A', 3500), ('A', 3500), ('G', 800), ('G', 825), ('D', 1245)])
        b = sample('2026-12-01', [('G', 825), ('G', 800), ('B', 750), ('A', 3500), ('N', 3515)])
        result = difference(a,b)
        self.assertEqual(result['totals'],dict(added=1, changed=2, absent=1, unchanged=1))
        self.assertEqual(result['pairs'], [[0,1,[2]], [1,3,[3]], [3,4,[]], [4,4,[4]]])
        self.assertEqual([row[2] for row in result['rows']], [700,3500,3500,1245])
        self.assertEqual([result['index'][r[7]] for r in result['rows']], ['B','A','A','D'])

    def test_licence_is_part_of_key(self):
        a = sample('2026-09-01', [('A', 700)])
        b = sample('2026-12-01', [('A', 700)])
        b['index'][b['rows'][0][6]]='102-3'
        self.assertEqual(difference(a,b)['totals'], dict(added=1, changed=0, absent=1, unchanged=0))

    def test_reject_ambiguous_inputs(self):
        a = sample('2026-09-01', [('A', 700)])
        b = sample('2026-12-01', [('A', 750)])
        with self.assertRaises(ValueError):
            difference(b,a)
        with self.assertRaises(ValueError):
            difference(a,a)
        b['source']['province']='BC'
        with self.assertRaises(ValueError):
            difference(a,b)
        with self.assertRaises(ValueError):
            groups(sample('2026-12-01', [('', 750)]))
        with self.assertRaises(ValueError):
            verify(a, 'NS', dict(csvSha256='wrong'))

    def test_archived_region_matches_reviewed_report(self):
        report = json.loads((BASE / 'source.json').read_text())['report']
        check_totals('terrestrial',report)
        self.assertEqual(set(report['regions']),set(json.loads((BASE / 'regions.json').read_text())))
        data = baseline('NS',report)
        self.assertEqual(len(data['rows']), report['regions']['NS'])
        self.assertTrue(all(len(row)==18 for row in data['rows']))
