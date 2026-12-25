import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {field, hasWidth, recordAt, transfer, unpack} from '../web/transfers.mjs';

function sample(raw) {
  const bytes = gzipSync(raw);
  const check = {bytes:bytes.length, sha256:createHash('sha256').update(bytes).digest('hex')};
  return {bytes, check};
}
test('the original JSON path remains available and unknown compact versions are ignored',()=>{
  assert.equal(transfer({}),undefined);
  assert.equal(transfer({packed:{format:'future'}}),undefined);
  assert.equal(hasWidth([[1,2],[3]],2),false);
});
test('reject damaged, truncated, out of range or trailing references', async()=>{
  const header = JSON.stringify({length:1,columns:Array.from({length:12},()=>[1])})+'\n';
  const build = refs => sample(Buffer.concat([Buffer.from(header), Buffer.from(refs)]));
  const zeros = Array(12).fill(0);
  for(const refs of [zeros.slice(1),[...zeros,0],[1,...zeros.slice(1)],[...zeros.slice(1),128]]){
    const {bytes,check}=build(refs);
    await assert.rejects(unpack(new Response(bytes),check));
  }
  const {bytes,check}=build(zeros);
  bytes[10]^=1;
  await assert.rejects(unpack(new Response(bytes),check),/Mismatched/);
});

// Run in CI against the actual published edition. Read only one region at a
// time, and compare each value without creating another million-row copy.
const dist = new URL('../dist/', import.meta.url);
const manifest = new URL('manifest.json', dist);
test('every packed record, null, label and edition group equals its public JSON counterpart',
     {skip:!existsSync(manifest)}, async()=>{
  const {shards,changes} = JSON.parse(readFileSync(manifest));
  const files = [...shards, ...Object.entries(changes.regions).map(([region,entry])=>
    ({...entry,file:'changes-'+region.toLowerCase()+'.json'}))];
  for(const name of ['terrestrial-on.json','terrestrial-bc.json']) {
    const info=files.find(r=>r.file===name);
    assert.ok(transfer(info),name);
    assert.ok(info.packed.bytes<=(name==='terrestrial-on.json'?5_000_000:1_500_000),name);
  }
  for (const {file,packed} of files) {
    if (!packed) continue;
    const {rows,...expected} = JSON.parse(readFileSync(new URL(file,dist)));
    const {rows:actual,...metadata} = await unpack(new Response(readFileSync(new URL(packed.file,dist))),packed);
    assert.deepEqual(metadata,expected,file);
    assert.equal(actual.length,rows.length,file);
    assert.ok(hasWidth(actual,expected.source.kind==='terrestrial'?18:12),file);
    assert.equal(recordAt(actual,undefined),undefined);
    assert.deepEqual(actual.slice(0,Math.min(5,rows.length)),rows.slice(0,5),file);
    for(let i=0;i<rows.length;i++) {
      const row=rows[i];
      for(let k=0;k<row.length;k++) {
        if(!Object.is(field(actual,i,k),row[k])) assert.fail(file+' record '+i+' field '+k);
      }
    }
  }
});
