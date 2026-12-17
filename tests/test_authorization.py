import csv
from decimal import Decimal
import io
from pathlib import Path
import sys
import tempfile
import unittest
from zipfile import ZipFile, ZipInfo
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from authorization_data import read_archive, FILES

class AuthorizationTests(unittest.TestCase):
    def test_tx_rx_missing_coordinates_and_zero_frequency_accounted_for(self):
        row=['']*61
        row[0],row[1],row[2],row[39],row[40],row[41]='TX','0.6','123','NS','44.6','-63.6'
        rows=[row.copy() for _ in range(5)]
        rows[1][0]='RX'
        rows[2][1]='0'
        rows[3][40]=''
        rows[4][39]=''
        stream=io.StringIO()
        csv.writer(stream).writerows(rows)
        with tempfile.TemporaryDirectory() as tmp:
            archive=Path(tmp)/'broadcast.zip'
            with ZipFile(archive,'w') as z:z.writestr(ZipInfo(FILES['broadcast'][:-4]+'.csv',(2024,1,1,0,0,0)),stream.getvalue())
            seen=[]
            report=read_archive(archive,'broadcast',lambda *r:seen.append(r))
            self.assertEqual((report['sourceRows'],report['mappedRows'],report['withTx'],report['receiveOnly'],report['withoutFrequency']),(5,3,1,1,1))
            self.assertEqual(report['excludedByReason'],{'missingCoordinates':1,'missingProvince':1})
            self.assertEqual(seen[0][-1],Decimal('0.6'))
            self.assertEqual(seen[2][-1],None)
