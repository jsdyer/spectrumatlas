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
  return Float64Array.from(rows, row => {
    const rowLat = row[0] * radians;
    const sinLat = Math.sin((rowLat - centreLat) / 2);
    const sinLng = Math.sin((row[1] * radians - centreLng) / 2);
    const h = sinLat * sinLat + centreCos * Math.cos(rowLat) * sinLng * sinLng;
    return 2 * earthRadiusKm * Math.asin(Math.sqrt(Math.min(1, h)));
  });
}

export function filterRecords(rows, fields, {terms, minimum, maximum, radius, distances, txOnly=false}) {
  const boundedFrequency = Number.isFinite(minimum) || Number.isFinite(maximum);
  const matches = [];
  for (let i = 0; i < rows.length; i++) {
    if (distances && distances[i] > radius) continue;
    const row = rows[i];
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
