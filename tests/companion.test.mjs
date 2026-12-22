import test from 'node:test';
import assert from 'node:assert/strict';
import {tunedMHz,returnURL} from '../web/companion.mjs';

test('only a single exact frequency inside this TX allocation is remembered',()=>{
  const read=query=>tunedMHz(new URLSearchParams(query),{minimum:3500,maximum:3650});
  assert.equal(read('mhz=3550'),3550);
  assert.equal(read('mhz=3500'),3500);
  for (const query of ['','mhz=3650','mhz=3499.99','mhz=3550&mhz=3500','mhz=0xdb0','mhz=Infinity','mhz=3550MHz'])
    assert.equal(read(query),null);
  assert.equal(tunedMHz(new URLSearchParams('mhz=3550'),null),null);
});
test('companion link selects the same source and city',()=>{
  assert.equal(returnURL({province:'NS',kind:'terrestrial'},3550,'halifax',15),
    'https://coolcode.ca/spectrum-explorer/?mhz=3550&province=NS&kind=terrestrial&city=halifax&km=15#lookup');
});
