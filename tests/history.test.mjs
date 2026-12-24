import test from 'node:test';
import assert from 'node:assert/strict';
import {changedFields,expandGroup,matchingDescriptions,selectChanges,terrestrialLink,verifyEdition} from '../web/history.mjs';
import {parseNearby,txRange} from '../web/search.mjs';

const source={kind:'terrestrial',province:'NS',count:2,extractDate:'2026-12-01',csvSha256:'current'};
const previous={...source,extractDate:'2026-09-01',csvSha256:'old'};
const totals={added:1,changed:1,absent:1,unchanged:0};
const archive={...previous,regions:{NS:totals}};
const index=['','Bell Mobility Inc.','101-2','J1234','T','LTE','J2345','J4567'];
const row=(lat,mhz,id)=>[lat,-63.58,mhz,null,0,1,2,id,5,0,0,0,0,4,0,5,0,0];
const data={source,previous,index,rows:[row(44.65,3500,3),row(44.66,3650,6)],
  totals,pairs:[[0,1,[0]],[1,2,[]],[2,2,[1]]]};
const current={index,rows:[row(45,3600,3),row(44.66,3515,7)]};
test('compare before filtering, include a move outside the radius and omit upper-edge TX',()=>{
  const nearby=parseNearby('44.65, -63.58',5);
  const options={terms:['bell'],radius:5,...txRange('3500000','3650000')};
  const result=selectChanges(data,{...current,nearby,options,chosen:{provider:'Bell',structure:'T',tech:'LTE'},
    matches:[1],distances:[50,1.11]});
  assert.deepEqual(result.counts,{added:1,changed:1,absent:0,coordinates:1});
  assert.equal(result.items[0].distance,0);
  const sides=expandGroup(result.items[0],data,current);
  assert.equal(sides[0][0][2],3500);
  assert.equal(sides[1][0][2],3600);
  assert.deepEqual(changedFields(...sides),['Coordinates','TX']);
});
test('a disappeared ID can match only the earlier name and frequency',()=>{
  const options={terms:['j2345'],minimum:3650,maximum:3650};
  const result=selectChanges(data,{...current,options,chosen:{holder:'Bell Mobility Inc.'},matches:[]});
  assert.deepEqual(result.counts,{added:0,changed:0,absent:1,coordinates:0});
  assert.equal(expandGroup(result.items[0],data,current)[0][0][7],'J2345');
  assert.equal(selectChanges(data,{...current,options,chosen:{tech:'5G'},matches:[]}).items.length,0);
});
test('duplicate count changes do not become equipment changes',()=>{
  const r=row(44.66,3515,7);
  assert.deepEqual(changedFields([r,r],[r]),['Repeated row counts']);
});
test('description pairs ignore only IDs, date and row order while keeping both groups',()=>{
  const absent={kind:'absent',start:0,end:2,ids:[]};
  const added={kind:'added',start:2,end:2,ids:[0,1]};
  const earlier={index,rows:[row(44,3500,3),row(44,3550,3)]};
  const later={index:[...index,'Bell Mobility Inc.','2026-11-29'],rows:[row(44,3550,7),row(44,3500,7)]};
  for (const r of later.rows) { r[5]=8; r[11]=9; }
  const check=(items=[added,absent])=>matchingDescriptions(items,earlier,later);
  assert.deepEqual([...check()],[[absent,'J4567'],[added,'J1234']]);
  assert.equal(check([added,absent,{...added}]).size,0);
  assert.equal(check([added,absent,{...absent}]).size,0);
  assert.equal(check([absent,{...added,ids:[0,1,0]}]).size,0);
  assert.equal(check([{...absent,end:20001},added]),null);
  for (const [field,value] of [[0,44.01],[6,3],[6,0],[7,0],[7,3]]) {
    const original=later.rows[0][field];
    for (const r of later.rows) r[field]=value;
    assert.equal(check().size,0);
    for (const r of later.rows) r[field]=original;
  }
});
test('compare identifiers, dates, coverage, row references and digest identifiers',()=>{
  verifyEdition(data,source,archive);
  for (const payload of [
    {...data,previous:{...previous,extractDate:source.extractDate}},
    {...data,source:{...source,csvSha256:'stale'}},
    {...data,previous:{...previous,province:'BC'}},
    {...data,pairs:[[0,2,[0]],[1,2,[]],[2,2,[1]]]},
    {...data,pairs:[[0,1,[0]],[1,2,[]],[2,2,[0]]]},
    {...data,pairs:[[0,1,[0]],[1,2,[]],[2,2,[2]]]},
  ]) assert.throws(()=>verifyEdition(payload,source,archive));
});
test('keep province and exact frequency on the terrestrial chart without search coordinates',()=>{
  assert.equal(terrestrialLink('NS',3500),'https://coolcode.ca/spectrum-explorer/?mhz=3500&province=NS&kind=terrestrial#sites');
});
