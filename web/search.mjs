import {field, recordAt} from './transfers.mjs';
const radians = Math.PI / 180;
const earthRadiusKm = 6371.0088;
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

export const normalize = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

export function parseNearby(text, radius) {
  const pair = text.trim().replaceAll('−', '-').split(/\s*,\s*|\s+/);
  const [lat, lng] = pair.map(Number);
  if (pair.length !== 2 || !pair.every(value => decimal.test(value)) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw Error('Enter decimal latitude and longitude, such as 49.2827, -123.1207.');
  }
  if (!Number.isFinite(radius) || radius < 0.1 || radius > 1000) {
    throw Error('Enter a radius between 0.1 and 1,000 kilometres.');
  }
  return {lat, lng, radius};
}

export function distancesFrom(rows, {lat, lng}) {
  const centreLat = lat * radians;
  const centreLng = lng * radians;
  const centreCos = Math.cos(centreLat);
  const result = new Float64Array(rows.length);
  for (let i=0; i<rows.length; i++) {
    const rowLat = field(rows,i,0) * radians;
    const sinLat = Math.sin((rowLat - centreLat) / 2);
    const sinLng = Math.sin((field(rows,i,1) * radians - centreLng) / 2);
    const h = sinLat * sinLat + centreCos * Math.cos(rowLat) * sinLng * sinLng;
    result[i] = 2 * earthRadiusKm * Math.asin(Math.sqrt(Math.min(1, h)));
  }
  return result;
}

export function filterRecords(rows, fields, {terms, minimum, maximum, radius, distances, txOnly=false, accepts}) {
  const boundedFrequency = Number.isFinite(minimum) || Number.isFinite(maximum);
  const matches = [];
  for (let i = 0; i < rows.length; i++) {
    if (distances && distances[i] > radius) continue;
    if (!accepts && !txOnly && !boundedFrequency && !terms.length) {matches.push(i); continue;}
    const row = recordAt(rows,i);
    if (accepts && !accepts(row)) continue;
    const tx = row[2], rx = row[3];
    if (txOnly && !(Number.isFinite(tx) && tx>=minimum && tx<maximum)) continue;
    if (!txOnly && boundedFrequency && !((tx !== null && tx >= minimum && tx <= maximum)
      || (rx !== null && rx >= minimum && rx <= maximum))) continue;
    if (terms.length && !terms.every(term => {
      for (let field = 4; field < row.length; field++) {
        if (fields[row[field]].includes(term)) return true;
      }
      return false;
    })) continue;
    matches.push(i);
  }
  if (distances) matches.sort((a, b) => distances[a] - distances[b] || a - b);
  return matches;
}

// Parse the decimal directly at MHz scale to avoid rounding twice at a band edge.
export function txRange(low, high) {
  const convert = text => /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && text.length<=40
    ? Number(text+'e-3') : NaN;
  const minimum=convert(low), maximum=convert(high);
  return Number.isFinite(minimum) && Number.isFinite(maximum) && maximum>minimum
    ? {minimum,maximum,txOnly:true} : null;
}

export function linkedBand(params, provinces) {
  const keys=['province','lowKHz','highKHz'];
  if (!keys.some(k=>params.has(k))) return undefined;
  if (keys.some(k=>params.getAll(k).length!==1)) return null;
  const province=params.get('province').toUpperCase();
  const low=params.get('lowKHz'), high=params.get('highKHz');
  return provinces.includes(province) && txRange(low,high) ? {province,low,high} : null;
}

// Short labels group spelling variants and named divisions. Always retain the filed name.
export function provider(name) {
  const n = normalize(name).trim();
  for (const [pattern, label] of [
    [/^bell (mobility|canada|mts)\b/, 'Bell'],
    [/^telus\b/, 'TELUS'],
    [/^rogers communications\b/, 'Rogers'],
    [/^videotron\b/, 'Vidéotron'],
    [/^(sasktel\b|saskatchewan telecommunications$)/, 'SaskTel'],
    [/^fido solutions\b/, 'Fido'],
    [/^xplore (inc\.|spectrum\b)/, 'Xplore'],
    [/^bragg communications inc\./, 'Eastlink (Bragg)'],
    [/^tbaytel\b/, 'Tbaytel'],
  ]) if (pattern.test(n)) return label;
  return name || 'Name unavailable';
}

export const structures = {
  T:'Purpose-built tower', R:'Building exterior or rooftop', P:'Street or utility pole',
  S:'Water tower or silo', F:'Street furniture', M:'Transportable', O:'Other structure',
};
export const settings = {O:'Outdoor', I:'Indoor', U:'Underground'};
export const technologies = {
  LTE:'4G · LTE', '5GNR':'5G · New Radio', '5GDSS':'5G · Dynamic spectrum sharing',
  GSM:'GSM', HSPA:'HSPA', CDMA:'CDMA',
};
export const describe = (values, code) => Object.hasOwn(values, code) ? values[code] : code || 'Unreported';
export function techMatches(code, wanted) {
  if (!wanted) return true;
  if (wanted === 'mobile') return Object.hasOwn(technologies, code);
  if (wanted === '5G') return code === '5GNR' || code === '5GDSS';
  return (code || '?') === wanted;
}

export function positionGroups(rows, matches) {
  const groups = new Map();
  for (const id of matches) {
    const key = field(rows,id,0) + ',' + field(rows,id,1);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  }
  return groups;
}

// Count each value once per coordinate. A position can have several values.
export function positionCounts(groups, value) {
  const counts = new Map();
  for (const ids of groups.values()) {
    const seen = new Set();
    for (const id of ids) seen.add(value(id));
    for (const key of seen) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]));
}

// Compare in MHz. Moving the decimal before conversion keeps a shared edge
// such as 4.063 MHz in the band starting at 4063 kHz.
export function allocationAt(bands,mhz) {
  if(!Number.isFinite(mhz) || mhz<0)return null;
  for(const band of bands) {
    if(!band || !Number.isFinite(band.low) || !Number.isFinite(band.high)
       || typeof band.services!=='string' || typeof band.label!=='string')continue;
    const low=Number(band.low+'e-3'),high=Number(band.high+'e-3');
    if(mhz>=low && mhz<high)return {label:band.label,services:band.services,position:(mhz-low)/(high-low)};
  }
  return null;
}

export function explorerURL(province,mhz) {
  const params=new URLSearchParams({mhz,province});
  return 'https://coolcode.ca/spectrum-explorer/?'+params+'#sites';
}
