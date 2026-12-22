import assert from 'node:assert/strict';
import test from 'node:test';
import {groupLocations} from '../web/clusters.mjs';
import {positionGroups} from '../web/search.mjs';

function group(rows, zoom = 7) {
  const positions = [...positionGroups(rows, rows.map((_, id) => id)).values()];
  return groupLocations({
    rows, positions, zoom, bounds: {south: 40, north: 50, west: -70, east: -60},
    project: ([lat, lng]) => ({x: (lng + 70) * 100, y: (50 - lat) * 100}),
  });
}

test('counts every distinct coordinate in view past 600, preserving an isolated point', () => {
  const dense = Array.from({length: 1200}, (_, i) => [49.8, -69.9 + i / 10000]);
  const rows = [...dense, ...dense, [41, -61], [41, -61], [39.9, -60.5]];
  const markers = group(rows);
  assert.equal(markers.length, 2);
  const [city, isolated] = markers;
  assert.equal(city.count, 1200);
  assert.equal(city.west, -69.9);
  assert.equal(city.east, dense.at(-1)[1]);
  assert.equal(city.south, 49.8);
  assert.equal(city.north, 49.8);
  assert.ok(Math.abs(city.x - 15.995) < 1e-8);
  assert.equal(isolated.count, 1);
  assert.deepEqual(isolated.ids, [2400, 2401]);
});

test('retains boundaries and all records per coordinate in sparse views', () => {
  assert.deepEqual(group([]), []);
  assert.deepEqual(group([[40, -70], [40, -70], [50, -60], [50, -60.01],
    [50.01, -60], [39.99, -70], [44, -70.01], [44, -59.99]]),
  [{count: 1, ids: [0, 1]}, {count: 1, ids: [2]}, {count: 1, ids: [3]}]);
});

test('resolves crowded coordinates individually at high zoom', () => {
  const rows = Array.from({length: 60}, (_, i) => [44, -63 + i / 100000]);
  assert.equal(group(rows).length, 1);
  assert.deepEqual(group(rows, 16), rows.map((_, id) => ({count: 1, ids: [id]})));
});

test('coalesces adjacent grid cells when their markers would collide', () => {
  const west = Array.from({length: 30}, (_, i) => [48 - i / 10000, -69.63]);
  const east = Array.from({length: 30}, (_, i) => [48 + i / 10000, -69.61]);
  const markers = group([...west, ...east, [45, -67]]);
  assert.deepEqual(markers.map(m => m.count), [60, 1]);
  assert.equal(markers[0].south, west.at(-1)[0]);
  assert.equal(markers[0].north, east.at(-1)[0]);
  assert.ok(Math.abs(markers[0].x - 38) < 1e-8);
});
