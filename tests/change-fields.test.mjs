import test from 'node:test';
import assert from 'node:assert/strict';
import {indexChanges,findChanges} from '../web/change-fields.mjs';

const row=(tx,place,owner,record,height)=>[44,-63,tx,null,place,owner,3,record,0,0,0,0,0,0,height,0,height,0];
const earlier={
  index:['','Montréal','Old owner','1001','Q1234','8','Q4567'],
  rows:[row(3500,1,2,4,5),row(3550,1,2,4,5),row(3560,1,2,6,5)],
};
const later={
  index:['','Q1234','8','1001','New owner','Québec','9'],
  rows:[row(3550,5,4,1,2),row(3500,5,4,1,2),row(3500,5,4,1,6)],
};
const changed={kind:'changed',start:0,end:2,ids:[0,1],moved:false};
const absent={kind:'absent',start:2,end:3,ids:[]};
const added={kind:'added',start:3,end:3,ids:[2]};
const all=[changed,absent,added];

test('field counts match values across dictionaries, independent of row order',()=>{
  const groups=indexChanges(all,earlier,later);
  assert.deepEqual([...groups],[['Licensee',[changed]],['Place',[changed]]]);
  const more={...changed,ids:[0,1,2],moved:true};
  indexChanges([more],earlier,later,groups);
  assert.deepEqual(groups.get('Licensee'),[changed,more]);
  for (const key of ['Support height','TX antenna height','Coordinates','Row count'])
    assert.deepEqual(groups.get(key),[more]);
  assert.equal(groups.has('TX centre'),false);
});

test('a change in repeated rows cannot inflate per-field counts',()=>{
  const extra={...changed,ids:[0,1,1]};
  assert.deepEqual([...indexChanges([extra],earlier,earlier)],[['Row count',[extra]]]);
  const repeats={...changed,end:3,ids:[0,0,1]};
  const file={...earlier,rows:[earlier.rows[0],earlier.rows[1],earlier.rows[1]]};
  assert.deepEqual([...indexChanges([repeats],file,file)],[['Combinations or repeats',[repeats]]]);
});

test('lookup searches a single row in either edition, preserving order and scope',()=>{
  const find=query=>findChanges(all,earlier,later,query);
  assert.deepEqual(find('montreal Q1234'),[changed]);
  assert.deepEqual(find('OLD q4567'),[absent]);
  assert.deepEqual(find('quebec 1001  '),[changed,added]);
  assert.deepEqual(find('Montréal new'),[]);
  assert.equal(find('   '),all);
});
