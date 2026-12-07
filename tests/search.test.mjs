import assert from 'node:assert/strict';
import test from 'node:test';
import {distancesFrom, filterRecords, normalize, parseNearby} from '../web/search.mjs';

test('parses a decimal pair and rejects missing or out-of-range values', () => {
  assert.deepEqual(parseNearby(' 49.2827, −123.1207 ', 25), {lat: 49.2827, lng: -123.1207, radius: 25});
  assert.deepEqual(parseNearby('+44.65 -63.58', 0.1), {lat: 44.65, lng: -63.58, radius: 0.1});
  for (const invalid of ['', '49,', '91,-123', '49,-195', '0x32,-123', '1e2,2', '49,-123,25']) {
    assert.throws(() => parseNearby(invalid, 25), /latitude and longitude/);
  }
  for (const invalid of [NaN, Infinity, 0, 1000.1]) assert.throws(() => parseNearby('49,-123', invalid), /radius/);
});

test('computes distance across a one-degree arc and the antimeridian', () => {
  const [same, oneDegree, acrossDateline] = distancesFrom([[0, 179.5], [1, 179.5], [0, -179.5]], {lat: 0, lng: 179.5});
  assert.equal(same, 0);
  assert.ok(Math.abs(oneDegree - 111.195) < 0.01);
  assert.ok(Math.abs(acrossDateline - oneDegree) < 0.01);
});

test('composes radius, text and frequency filters and preserves distinct colocated records', () => {
  const index = ['', 'Halifax Radio', 'Réseau Operator', 'Other Site'].map(normalize);
  const rows = [
    [44.7, -63.6, 450, null, 1, 2],
    [44.65, -63.6, null, 455, 1, 2],
    [44.65, -63.6, 456, null, 1, 2],
    [44.65, -63.6, 900, null, 1, 2],
    [44.65, -63.6, 455, null, 3, 2],
    [45.2, -63.6, 455, null, 1, 2],
  ];
  const distances = distancesFrom(rows, {lat: 44.65, lng: -63.6});
  const filters = {terms: ['halifax', 'reseau'], minimum: 450, maximum: 460};
  assert.deepEqual(filterRecords(rows, index, {...filters, radius: 10, distances}), [1, 2, 0]);
  assert.deepEqual(filterRecords(rows, index, {...filters, radius: 3, distances}), [1, 2]);
  assert.deepEqual(filterRecords(rows, index, filters), [0, 1, 2, 5]);
  assert.deepEqual(filterRecords(rows, undefined, {terms: [], minimum: -Infinity, maximum: Infinity}), [0, 1, 2, 3, 4, 5]);
});

import {linkedBand,txRange} from '../web/search.mjs';

test('linked bands require a known region and two distinct ordered decimal edges',()=>{
  const parse=s=>linkedBand(new URLSearchParams(s),['BC']);
  assert.equal(parse('unrelated=1'),undefined);
  assert.deepEqual(parse('province=bc&lowKHz=0&highKHz=.125'),{province:'BC',low:'0',high:'.125'});
  for(const query of ['province=ZZ&lowKHz=0&highKHz=2','province=BC&lowKHz=1','province=BC&lowKHz=&highKHz=2',
    'province=BC&lowKHz=1&highKHz=1','province=BC&lowKHz=2&highKHz=1','province=BC&lowKHz=-1&highKHz=2',
    'province=BC&lowKHz=0&highKHz=1e3','province=BC&lowKHz=0&highKHz=1&highKHz=2']) assert.equal(parse(query),null);
});

test('TX centres include the lower decimal edge and exclude the upper edge and RX-only matches',()=>{
  const rows=[[0,0,3.500125,null],[0,0,3.65,3.6],[0,0,null,3.6],[0,0,3.649999,null]];
  const options=txRange('3500.125','3650');
  assert.deepEqual(filterRecords(rows,[],{terms:[],...options}),[0,3]);
  assert.deepEqual(filterRecords(rows,[],{terms:[],...options,txOnly:false}),[0,1,2,3]);
  assert.deepEqual(filterRecords(rows,[],{terms:[],...txRange('0','4000')}),[0,1,3]);
});

import {provider, techMatches, positionGroups, positionCounts, describe, structures} from '../web/search.mjs';

test('display groups keep similarly named strangers and separately filed brands apart',()=>{
  assert.equal(provider('Vidéotron Itée'),'Vidéotron');
  assert.equal(provider('Videotron Ltd. dba Freedom Mobile'),'Vidéotron');
  assert.equal(provider('Bell Mobility Inc.'),'Bell');
  assert.equal(provider('Bell Island Harbour'),'Bell Island Harbour');
  assert.equal(provider('FIDO SOLUTIONS INC.'),'Fido');
  assert.equal(provider('Bragg Communications Inc.'),'Eastlink (Bragg)');
  assert.equal(provider('Telus – Regulatory Affairs'),'TELUS');
});

test('only known mobile technology labels qualify, independently of structure',()=>{
  for(const code of ['5GNR','5GDSS'])assert.ok(techMatches(code,'5G') && techMatches(code,'mobile'));
  for(const code of ['Other','Wi-Fi','','LTE'])assert.equal(techMatches(code,'5G'),false);
  assert.ok(techMatches('LTE','mobile'));
  assert.equal(techMatches('Wi-Fi','mobile'),false);
  assert.equal(describe(structures,'T'),'Purpose-built tower');
  assert.equal(describe(structures,''),'Unreported');
  assert.equal(describe(structures,'unknown'),'unknown');
});

test('collocated matches count once per coordinate and category while preserving every record',()=>{
  const rows=[[49,-123,50],[49,-123,51],[49,-123,55],[49.1,-123,51]];
  const ids=filterRecords(rows,[],{terms:[],accepts:r=>r[2]<55});
  assert.deepEqual(ids,[0,1,3]);
  const groups=positionGroups(rows,[0,1,2,3]);
  assert.deepEqual([...groups.values()],[[0,1,2],[3]]);
  assert.deepEqual(positionCounts(groups,i=>['A','A','B','B'][i]),[['B',2],['A',1]]);
});

import {allocationAt,explorerURL} from '../web/search.mjs';
test('Allocation boundaries preserve decimal precision and never substitute a neighbouring band',()=>{
  const table=[{low:4000,high:4063,label:'left',services:'A'},{low:4063,high:4100,label:'right',services:'B'}];
  assert.equal(allocationAt(table,4.062999).label,'left');
  assert.deepEqual(allocationAt(table,4.063),{label:'right',services:'B',position:0});
  assert.equal(allocationAt(table,4.1),null);
  assert.equal(allocationAt(table,null),null);
  assert.equal(allocationAt([null,{}],4.02),null);
  assert.equal(explorerURL('NS',4.063),'https://coolcode.ca/spectrum-explorer/?mhz=4.063&province=NS#sites');
});
