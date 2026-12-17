import io
from scripts.build import site_rows
import unittest
from scripts.examples import counts
from scripts.build import compact, SITE_FIELDS


class Examples(unittest.TestCase):
    def test_site_fields_and_no_contact(self):
        fields={key:i for i,key in enumerate(SITE_FIELDS)}
        values=dict(province_code='BC',latitude='49.2',longitude='-123',technology='LTE',
                    site_type='O',structure_type='R',structure_height='42',station_type='FX',tx_ant_height='40',
                    tx_ant_omni_indicator='D',tx_ant_azimuth='0')
        province,row=compact([values.get(k,'') for k in SITE_FIELDS]+['private contact'],'terrestrial',fields)
        self.assertEqual(province,'BC')
        self.assertEqual(row[12:],('O','R','42','LTE','40','D0'))
        self.assertNotIn('private contact',row)

    def test_neighbouring_terrestrial_coordinates_remain_distinct(self):
        fields = {key: i for i, key in enumerate(SITE_FIELDS)}
        positions = set()
        for latitude in ['49.1111111', '49.1111112']:
            values = dict(province_code='BC', latitude=latitude, longitude='-123.1111117',
                          tx_frequency='3500')
            _, row = compact([values.get(k, '') for k in SITE_FIELDS], 'terrestrial', fields)
            self.assertEqual(row[:3], (float(latitude), -123.1111117, 3500))
            positions.add(row[:2])
        self.assertEqual(len(positions), 2)

    def test_count_coordinates_once_per_structure(self):
        def row(lat,key):
            return [lat,-123]+[0]*11+[key]
        d={'index':['T','R'],'rows':[row(49,0),row(49,0),row(49,1),row(49.01,1),row(50,1)]}
        self.assertEqual(counts(d,49,-123),(4,2,{'T':1,'R':2}))


class SiteRowsTests(unittest.TestCase):
    def setUp(self):
        self.header = ['column' + str(i) for i in range(61)]
        self.header[12] = 'location'
        self.header[17:20] = ['province_code', 'latitude', 'longitude']
        self.header[23:26] = ['date_last_changed', 'record_id', 'tx_frequency']
        self.header[41:45] = ['tx_ant_model_no', 'rx_ant_model_no',
                              'tx_ant_manufacturer', 'rx_ant_manufacturer']
        self.fields = [''] * 61
        self.fields[12] = 'Street, Town'
        self.fields[17:20] = ['BC', '49.1', '-122.8']
        self.fields[23:26] = ['2026-12-01', 'F999', '3500.000']

    def read(self, fields, expected):
        line = '"' + '","'.join(fields) + '"\r\n'
        stats = {}
        rows = list(site_rows(io.StringIO(line), self.header, ['BC'], stats))
        self.assertEqual(stats.get('recovered_width', 0), expected)
        self.assertEqual(len(rows), 1)
        return rows[0]

    def test_recover_only_reviewed_text_fields(self):
        for indexes, inner in [([12], '"Street, Town, BC'),
                               ([12], '"Street, Town"'),
                               ([41, 42], '"Type 1, model 2"'),
                               ([43, 44], '"Manufacturer, Ltd."')]:
            fields = self.fields.copy()
            for index in indexes:
                fields[index] = inner
            row = self.read(fields, 1)
            self.assertEqual(len(row), 61)
            self.assertEqual(row[17:26], self.fields[17:26])
            self.assertEqual(row[indexes[0]], inner.strip('"'))

    def test_preserve_valid_csv_including_escaped_quotes_and_newlines(self):
        self.fields[12] = 'North ""West"",\nTown'
        row = self.read(self.fields, 0)
        self.assertEqual(row[12], 'North "West",\nTown')
        self.assertEqual(row[25], '3500.000')

    def test_reject_shifted_columns_and_unknown_quoting(self):
        for index, value in [(17,'OTHER'), (18,'nan'), (19,'-240'), (25,'inf'),
                             (23,'unknown'), (24,''), (1,'"Type, wrong"')]:
            fields = self.fields.copy()
            fields[12] = '"Street, Town"'
            fields[index] = value
            with self.subTest(index=index):
                self.assertNotEqual(len(self.read(fields, 0)), 61)
        self.assertNotEqual(len(self.read(self.fields + ['extra'], 0)), 61)

    def test_duplicate_columns_cannot_identify_an_assignment(self):
        with self.assertRaises(ValueError):
            list(site_rows(io.StringIO(''), ['location', 'location'], ['BC'], {}))
