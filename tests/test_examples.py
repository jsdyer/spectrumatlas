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

    def test_count_coordinates_once_per_structure(self):
        def row(lat,key):
            return [lat,-123]+[0]*11+[key]
        d={'index':['T','R'],'rows':[row(49,0),row(49,0),row(49,1),row(49.01,1),row(50,1)]}
        self.assertEqual(counts(d,49,-123),(4,2,{'T':1,'R':2}))
