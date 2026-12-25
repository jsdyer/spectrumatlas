import {field, hasWidth, recordAt} from './transfers.mjs';
import {distancesFrom, filterRecords, normalize, provider, techMatches, explorerURL} from './search.mjs?v=columns1';

export function terrestrialLink(province, mhz) {
  const url = new URL(explorerURL(province, mhz));
  url.searchParams.set('kind', 'terrestrial');
  return url.href;
}

// Run the same row-level predicates on each edition before merging their hits.
export function rowPredicate(chosen, index, providers) {
  return r => (!chosen.provider || providers.get(r[5]) === chosen.provider)
    && (!chosen.holder || index[r[5]] === chosen.holder)
    && (!chosen.structure || (index[r[13]] || '?') === chosen.structure)
    && (!chosen.setting || (index[r[12]] || '?') === chosen.setting)
    && (!chosen.status || (index[r[10]] || '?') === chosen.status)
    && techMatches(index[r[15]], chosen.tech);
}

export function verifyEdition(data, source, archive) {
  const check = archive.regions[source.province];
  if (!['kind','province','count','csvSha256','extractDate'].every(k => data.source[k] === source[k])
      || source.kind !== 'terrestrial' || data.previous.kind !== source.kind
      || data.previous.province !== source.province || archive.extractDate >= source.extractDate
      || data.previous.extractDate !== archive.extractDate || data.previous.csvSha256 !== archive.csvSha256
      || data.pairs.length !== check.added + check.absent + check.changed
      || !['added','absent','changed','unchanged'].every(k => data.totals[k] === check[k])
      || !hasWidth(data.rows,18)) throw Error('Wrong edition');
  let cursor = 0;
  const seen = new Uint8Array(source.count);
  for (const [a,b,ids] of data.pairs) {
    if (cursor !== a || !Number.isInteger(b) || b < a || b > data.rows.length || (a === b && !ids.length))
      throw Error('Incomplete comparison');
    for (const n of ids) {
      if (!Number.isInteger(n) || n < 0 || n >= source.count || seen[n]) throw Error('Invalid row reference');
      seen[n] = 1;
    }
    cursor = b;
  }
  if (cursor !== data.rows.length) throw Error('Unexpected earlier rows');
}

function changedPosition(old, start, end, later, ids) {
  const points = new Set();
  for (let k=start;k<end;k++) points.add(field(old,k,0)+','+field(old,k,1));
  const recent = new Set(ids.map(n => field(later,n,0)+','+field(later,n,1)));
  return points.size !== recent.size || [...points].some(p => !recent.has(p));
}

export function selectChanges(data, {rows, matches, distances, nearby, options, chosen}) {
  const names = new Map();
  for (let i=0;i<data.rows.length;i++) {
    const owner=field(data.rows,i,5);
    if (!names.has(owner)) names.set(owner,provider(data.index[owner]));
  }
  const fields = options.terms.length ? data.index.map(normalize) : [];
  if (options.terms.length) for (const [id, name] of names) fields[id] = normalize(data.index[id]+' '+name);
  const then = nearby ? distancesFrom(data.rows,nearby) : undefined;
  const before = new Set(filterRecords(data.rows, fields, {
    ...options, distances:then, accepts:rowPredicate(chosen,data.index,names),
  }));
  const now = new Set(matches);
  const items = [];
  const counts = {added:0, changed:0, absent:0, coordinates:0};
  for (const [start,end,ids] of data.pairs) {
    let distance = Infinity;
    for (let k=start;k<end;k++) if (before.has(k)) distance = Math.min(distance,then?.[k] ?? 0);
    for (const n of ids) if (now.has(n)) distance = Math.min(distance,distances?.[n] ?? 0);
    if (!Number.isFinite(distance)) continue;
    const kind = start === end ? 'added' : ids.length ? 'changed' : 'absent';
    const moved = kind === 'changed' && changedPosition(data.rows, start, end, rows, ids);
    items.push({start,end,ids,kind,moved,distance});
    counts[kind]++;
    if (moved) counts.coordinates++;
  }
  if (nearby) items.sort((a,b) => a.distance - b.distance);
  return {items,counts};
}

export function expandGroup(item, data, current) {
  const expand = (row,index) => [...row.slice(0,4), ...row.slice(4).map(i=>index[i])];
  return [
    data.rows.slice(item.start,item.end).map(r => expand(r,data.index)),
    item.ids.map(id => expand(recordAt(current.rows,id),current.index)),
  ];
}

// A secondary check within the map selection. Never conflate identical
// descriptions with a persistent installation or alter the primary counts.
export function matchingDescriptions(items, data, current) {
  let rows=0;
  for (const item of items) {
    if (item.kind!=='changed') rows+=item.end-item.start+item.ids.length;
  }
  // Skip the entire check instead of sampling and creating false uniqueness.
  if (rows>20000) return null;
  const earlier=new Map(), later=new Map();
  for (const item of items) {
    if (item.kind==='changed') continue;
    const [before,after]=expandGroup(item,data,current);
    const group=before.length ? before : after;
    const index=before.length ? earlier : later;
    const id=group[0][7];
    if (!group[0][6] || !id) continue;
    // Keep licence, exact coordinates, duplicate rows and field combinations.
    // Omit only Site Record ID (7) and last change date (11).
    const key=group.map(row=>JSON.stringify(row.filter((_,i)=>i!==7 && i!==11))).sort().join('\n');
    index.set(key,index.has(key) ? null : {item,id});
  }
  const pairs=new Map();
  for (const [key,old] of earlier) {
    const recent=later.get(key);
    if (!old || !recent || old.id===recent.id) continue;
    pairs.set(old.item,recent.id);
    pairs.set(recent.item,old.id);
  }
  return pairs;
}

// Comparing row sets separately from repeated counts makes duplicates visible.
export function changedFields(before, after) {
  if (!before.length || !after.length) return [];
  const keys = rows => new Set(rows.map(row=>JSON.stringify(row)));
  const left=keys(before), right=keys(after);
  if (left.size===right.size && [...left].every(k=>right.has(k))) return ['Repeated row counts'];
  const fields = [
    ['Coordinates',[0,1]], ['TX',[2]], ['RX',[3]], ['Place',[4]], ['Licensee',[5]],
    ['Service',[8,9]], ['Date',[11]], ['Setting',[12]], ['Support',[13]], ['Height',[14]],
    ['Technology',[15]], ['Antenna height',[16]], ['Direction',[17]],
  ];
  const changed = [];
  for (const [name,cols] of fields) {
    const values = rows => [...keys(rows.map(row=>cols.map(k=>row[k])))].sort();
    if (JSON.stringify(values(before))!==JSON.stringify(values(after))) changed.push(name);
  }
  if (!changed.length) changed.push('Field combinations');
  if (before.length !== after.length) changed.push('Row count');
  return changed;
}
