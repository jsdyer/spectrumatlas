import {field} from './transfers.mjs';
import {normalize} from './search.mjs?v=columns1';

// Use the same names and order in the field picker and the detail table.
// Coordinates are a single pair, so independent latitude/longitude sets
// would miss some differences. selectChanges has already compared the pairs.
export const fields = new Map([
  ['rows','Row count'], [5,'Licensee'], [4,'Place'], ['coordinates','Coordinates'],
  [2,'TX centre'], [3,'RX centre'], [8,'Service'], [9,'Station'], [10,'Status'],
  [15,'Technology'], [12,'Setting'], [13,'Support'], [14,'Support height'],
  [16,'TX antenna height'], [17,'Direction'], [11,'Last change date'],
]);

// Read only one column at a time. Expanding both editions for the entire
// province is expensive and dictionary IDs are local to each file.
function differs({start,end,ids}, earlier, later, key) {
  const read = (file,i) => {
    const raw=field(file.rows,i,key);
    return key<4 ? raw : file.index[raw];
  };
  const first=read(earlier,start);
  let distinct;
  for (let i=start+1;i<end;i++) {
    const value=read(earlier,i);
    if (value!==first) (distinct ??= new Set([first])).add(value);
  }
  if (!distinct) {
    for (const i of ids) if (read(later,i)!==first) return true;
    return false;
  }
  const recent=new Set();
  for (const i of ids) {
    const value=read(later,i);
    if (!distinct.has(value)) return true;
    recent.add(value);
  }
  return recent.size!==distinct.size;
}

export function indexChanges(items, earlier, later, groups=new Map()) {
  function add(label,item) {
    if (!groups.has(label)) groups.set(label,[]);
    groups.get(label).push(item);
  }
  for (const item of items) {
    if (item.kind!=='changed') continue;
    let any=false;
    for (const [key,label] of fields) {
      const changed=key==='rows' ? item.end-item.start!==item.ids.length :
        key==='coordinates' ? item.moved : differs(item,earlier,later,key);
      if (!changed) continue;
      add(label,item);
      any=true;
    }
    if (!any) add('Combinations or repeats',item);
  }
  return groups;
}

// Keep lookups local to this comparison. Search values on the same row of
// either file, including places or licensees that have since been replaced.
export function findChanges(items, earlier, later, query, normalized=new Map()) {
  const terms=normalize(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return items;
  function matches(file,i) {
    return terms.every(term=>{
      for (let key=4;key<=7;key++) {
        const text=file.index[field(file.rows,i,key)];
        if (!normalized.has(text)) normalized.set(text,normalize(text));
        if (normalized.get(text).includes(term)) return true;
      }
      return false;
    });
  }
  return items.filter(({start,end,ids})=>{
    for (let i=start;i<end;i++) if (matches(earlier,i)) return true;
    for (const i of ids) if (matches(later,i)) return true;
    return false;
  });
}
