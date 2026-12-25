import {explorerURL} from './search.mjs?v=columns1';

// The public frequency is a bookmark inside a range. It never narrows the
// Atlas TX predicate. Never copy arbitrary URL fields or entered coordinates.
export function tunedMHz(params,range) {
  const text=params.get('mhz');
  if(!range || params.getAll('mhz').length!==1 || !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text))return null;
  const n=Number(text);
  return Number.isFinite(n) && n>=range.minimum && n<range.maximum ? n : null;
}

export function returnURL(source,mhz,city,km) {
  const url=new URL(explorerURL(source.province,mhz));
  url.searchParams.set('kind',source.kind);
  if (city) {
    url.searchParams.set('city',city);
    url.searchParams.set('km',km);
  }
  url.hash='lookup';
  return url.href;
}
