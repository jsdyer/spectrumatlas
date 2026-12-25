// Large regional extracts use one lookup table per column. Keep their compact
// indices in typed arrays and materialize individual rows only while in use.
class RegionRows {
  constructor(columns, length, data) {
    this.length = length;
    this.width = columns.length;
    let offset = 0;
    this.columns = columns.map(values => {
      if (!Array.isArray(values) || values.length > length) throw Error('Invalid column');
      const Type = values.length <= 256 ? Uint8Array : values.length <= 65536 ? Uint16Array : Uint32Array;
      const ids = new Type(length);
      let previous = 0;
      for (let i = 0; i < length; ++i) {
        let n = 0, shift = 0, byte;
        do {
          if (offset >= data.length || shift > 28) throw Error('Invalid record reference');
          byte = data[offset++];
          n += (byte & 127) * 2 ** shift;
          shift += 7;
        } while (byte & 128);
        previous += n % 2 ? -(n+1)/2 : n/2;
        if (previous < 0 || previous >= values.length) throw Error('Unknown column value');
        ids[i] = previous;
      }
      return {values, ids};
    });
    if (offset !== data.length) throw Error('Unexpected regional data');
  }
  field(i, k) {
    const {values, ids} = this.columns[k];
    return values[ids[i]];
  }
  at(i) {
    if (i === undefined || i < 0 || i >= this.length) return;
    const row = new Array(this.width);
    for (let k = 0; k < this.width; ++k) row[k] = this.field(i, k);
    return row;
  }
  slice(start, end) {
    const group = [];
    for (let i = start; i < end; ++i) group.push(this.at(i));
    return group;
  }
}

// The original public JSON remains available for older browsers and direct use.
export const recordAt = (rows, i) => rows instanceof RegionRows ? rows.at(i) : rows[i];
export const field = (rows, i, k) => rows instanceof RegionRows ? rows.field(i, k) : rows[i][k];
export const hasWidth = (rows, width) => rows instanceof RegionRows ? rows.width === width :
  Array.isArray(rows) && rows.every(row => Array.isArray(row) && row.length === width);

async function checked(response, hash) {
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, n=>n.toString(16).padStart(2,'0')).join('') !== hash)
    throw Error('Mismatched regional file');
  return bytes;
}

export async function unpack(response, packed) {
  const bytes = await checked(response, packed.sha256);
  if (bytes.byteLength !== packed.bytes) throw Error('Incorrect regional size');
  const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  const boundary = raw.indexOf(10);
  if (boundary < 0) throw Error('Missing regional metadata');
  const {columns, length, groups, ...payload} = JSON.parse(new TextDecoder().decode(raw.subarray(0, boundary)));
  if (!Array.isArray(columns) || ![12,18].includes(columns.length) ||
      !Number.isSafeInteger(length) || length < 0 || length * columns.length > raw.length - boundary - 1)
    throw Error('Invalid regional dimensions');
  payload.rows = new RegionRows(columns, length, raw.subarray(boundary + 1));
  if (groups) {
    const [before, after, moves] = groups;
    let cursor = 0, offset = 0, current = 0;
    if (before.length !== after.length) throw Error('Mismatched groups');
    payload.pairs = before.map((count, i) => {
      const start = cursor, ids = [];
      cursor += count;
      if (!Number.isInteger(after[i]) || after[i] < 0 || offset + after[i] > moves.length)
        throw Error('Invalid comparison group');
      for (let j = 0; j < after[i]; j++) ids.push(current += moves[offset++]);
      return [start, cursor, ids];
    });
    if (cursor !== length || offset !== moves.length) throw Error('Incomplete comparison groups');
  }
  return payload;
}

export function transfer(info) {
  return globalThis.crypto?.subtle && typeof DecompressionStream === 'function' &&
    info.packed?.format === 'columns-v1' ? info.packed : undefined;
}

export async function readRegion(path, info, signal) {
  const packed = transfer(info);
  const version = packed?.sha256 || info.sha256 || info.csvSha256;
  const response = await fetch('./' + (packed?.file || path) + '?v=' + version, {signal, referrerPolicy:'no-referrer'});
  if (!response.ok) throw Error('Missing regional file');
  if (packed) return unpack(response, packed);
  if (info.sha256) return JSON.parse(new TextDecoder().decode(await checked(response, info.sha256)));
  return response.json();
}
