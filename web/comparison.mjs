import {changedFields, expandGroup, matchingDescriptions, selectChanges, terrestrialLink, verifyEdition} from './history.mjs?v=filings';
import {fields,findChanges,indexChanges} from './change-fields.mjs';
import {describe,structures,settings,technologies} from './search.mjs?v=bands';

const labels = {added:'Newly listed', changed:'Changed', absent:'Now absent', coordinates:'Coordinates differ'};
const columns = ['latitude','longitude','tx_mhz','rx_mhz','place','licensee','licence','record_id','class_or_technology',
  'station_type','status','last_changed','setting','structure','structure_height_m','technology','tx_height_m','tx_direction'];
const count = n => n.toLocaleString('en-CA');
const unique = (rows,format) => [...new Set(rows.map(format))];

export function comparison({get, make, csv, frequency, kilometres, locate, resetMap}) {
  const panel = get('changes');
  let context, data, pending, selected, subset, currentPage, filter;
  const jump = get('changes-jump');
  const lookup=get('change-find'), picker=get('change-field'), clear=get('change-clear');
  const inspect=get('change-pairs');
  inspect.onclick=()=>{
    lookup.value=picker.value='';
    choose(filter==='pairs'?'':'pairs');
  };
  let searchTimer, indexTimer, rendered;
  const byField=new Map(), normalized=new Map();
  lookup.oninput=()=>{
    clearTimeout(searchTimer);
    searchTimer=setTimeout(()=>choose(filter),160);
  };
  picker.onchange=()=>choose(picker.value ? 'changed' : '');
  clear.onclick=()=>{
    lookup.value=picker.value='';
    choose('');
    lookup.focus();
  };
  jump.onclick = () => { panel.open=true; };
  panel.ontoggle = () => panel.open ? refresh() : resetMap();
  get('change-retry').onclick = () => refresh();
  get('change-prev').onclick = () => page(currentPage-1);
  get('change-next').onclick = () => page(currentPage+1);

  function reset() {
    clearTimeout(indexTimer);
    clearTimeout(searchTimer);
    byField.clear();
    normalized.clear();
    context = data = pending = selected = subset = rendered = undefined;
    panel.hidden = jump.hidden = get('change-body').hidden = get('change-retry').hidden = true;
    get('change-list').replaceChildren();
    resetMap();
  }

  function update(next) {
    resetMap();
    clearTimeout(searchTimer);
    clearTimeout(indexTimer);
    if (next.source.kind!=='terrestrial' || !next.archive) return;
    context=next;
    panel.hidden = jump.hidden = false;
    const size = next.archive.regions[next.source.province].bytes;
    get('change-editions').textContent = next.archive.extractDate+' → '+next.source.extractDate;
    if (size) get('change-editions').append(make('span',' · '+(size/1e6).toLocaleString('en-CA',{maximumFractionDigits:1})+' MB uncompressed'));
    if (panel.open) refresh();
  }

  async function refresh() {
    if (!context || !panel.open || rendered===context) return;
    const {source, archive, signal} = context;
    const status = get('change-status');
    get('change-body').hidden = get('change-retry').hidden = true;
    if (!context.options) {
      status.textContent = 'Correct the frequency range to compare these editions.';
      return;
    }
    if (!data) {
      status.textContent='Checking both ISED editions for '+source.province+'…';
      if (pending) return;
      const path = 'changes-'+source.province.toLowerCase()+'.json';
      const check = archive.regions[source.province];
      pending = true;
      try {
        const response = await fetch('./'+path+'?v='+check.sha256,{signal,referrerPolicy:'no-referrer'});
        if (!response.ok) throw Error('Missing file');
        const bytes = await response.arrayBuffer();
        const hash = await crypto.subtle.digest('SHA-256',bytes);
        if (Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==check.sha256)
          throw Error('Mismatched file');
        if (signal.aborted) return;
        const payload=JSON.parse(new TextDecoder().decode(bytes));
        verifyEdition(payload,source,archive);
        data=payload;
      } catch {
        if (signal.aborted) return;
        status.textContent='The comparison file could not be verified. The current map is still available.';
        get('change-retry').hidden=false;
        pending=false;
        return;
      }
      pending=false;
      // Filters may have changed while this regional file was in flight.
      return refresh();
    }
    status.textContent='';
    get('change-body').hidden=false;
    selected=selectChanges(data,context);
    const {added,absent}=selected.counts;
    const overlap=get('change-overlap');
    overlap.hidden=!(added && absent);
    if (!overlap.hidden) {
      selected.pairs=matchingDescriptions(selected.items,data,context);
      const pairs=selected.pairs?.size/2;
      inspect.hidden=!pairs;
      const description=get('change-description');
      if (!selected.pairs) description.textContent='Narrow the map filters to check for matching descriptions across different IDs (up to 20,000 newly listed and now absent rows combined).';
      else if (!pairs) description.textContent='No unique pairs match across the two lists when we set aside the ID and last change date.';
      else {
        description.replaceChildren(make('strong',count(pairs)+(pairs===1?' pair matches':' pairs match')+' under different IDs. '),
          'Each pair includes one newly listed and one now absent group. Every field in this comparison agrees except the ID and possibly the last change date. This alone cannot establish that the same equipment was involved.');
      }
    }
    rendered=context;
    const {range,scope,share} = context;
    get('change-title').textContent = count(selected.items.length)+' filing '+(selected.items.length===1?'group differs':'groups differ');
    get('change-scope').textContent = scope;
    const band = get('change-band');
    band.hidden=!range;
    if (range) {
      band.href=terrestrialLink(source.province,range.minimum);
      band.textContent='Explore '+frequency(range.minimum)+' in '+source.province+' →';
    }
    const link=get('change-share');
    link.hidden=!share;
    if (share) link.href=share.split('#')[0]+'#changes';
    const filters=get('change-filters');
    filters.replaceChildren();
    for (const [key,title] of Object.entries(labels)) {
      const button=make('button',undefined,'delta-'+key);
      button.type='button';
      button.dataset.state=key;
      button.disabled=!selected.counts[key];
      const total=key==='coordinates' ? selected.counts.changed : selected.items.length;
      const proportion=total ? selected.counts[key]/total : 0;
      const percent=proportion>0 && proportion<.001 ? '<0.1%' :
        proportion.toLocaleString('en-CA',{style:'percent',maximumFractionDigits:1});
      const meter=make('span',undefined,'change-meter');
      meter.style.setProperty('--amount',proportion*100+'%');
      button.append(make('span',title),make('b',count(selected.counts[key])),
        make('small',percent+(key==='coordinates'?' of Changed':' of differences')),meter);
      button.setAttribute('aria-controls','change-list');
      button.onclick=()=>{
        picker.value='';
        choose(filter===key?'':key);
      };
      filters.append(button);
    }
    lookup.value='';
    get('change-tools').hidden=!selected.items.length;
    prepareFields();
    choose('');
  }

  // Build the optional field index in small batches so even a province-wide
  // comparison can open, filter by type and page through results immediately.
  function prepareFields() {
    byField.clear();
    picker.disabled=true;
    picker.replaceChildren(make('option',selected.counts.changed?'Counting fields…':'No changed groups'));
    picker.options[0].value='';
    if (!selected.counts.changed) return;
    const changed=selected.items.filter(item=>item.kind==='changed');
    let cursor=0;
    function batch() {
      indexChanges(changed.slice(cursor,cursor+1000),data,context,byField);
      cursor+=1000;
      if (cursor<changed.length) {
        indexTimer=setTimeout(batch,0);
        return;
      }
      picker.options[0].textContent='Any field';
      for (const [label,items] of [...byField].sort((a,b)=>b[1].length-a[1].length)) {
        const option=make('option',label+' ('+count(items.length)+')');
        option.value=label;
        picker.append(option);
      }
      picker.disabled=false;
    }
    indexTimer=setTimeout(batch,0);
  }

  function choose(key) {
    clearTimeout(searchTimer);
    filter=key;
    inspect.setAttribute('aria-pressed',String(key==='pairs'));
    inspect.textContent=key==='pairs'?'Show all differences':'Inspect matching groups';
    const matches=key==='pairs' ? [...selected.pairs.keys()] : byField.get(picker.value) || (key ? selected.items.filter(item=>
      key==='coordinates' ? item.moved : item.kind===key) : selected.items);
    subset=findChanges(matches,data,context,lookup.value,normalized);
    clear.disabled=!(lookup.value || filter);
    for (const b of get('change-filters').children) b.setAttribute('aria-pressed', String(b.dataset.state===key));
    page(0,false);
  }

  function page(n,focus=true) {
    currentPage=n;
    const pageSize=filter==='pairs'?6:5;
    const start=n*pageSize, end=Math.min(start+pageSize,subset.length);
    const position=get('change-page');
    position.textContent = subset.length
      ? [filter==='pairs'?'Matching groups':labels[filter] || 'All differences',picker.value,count(start+1)+'–'+count(end)+' of '+count(subset.length),
        context.nearby && 'nearest first'].filter(Boolean).join(' · ')
      : selected.items.length ? 'No groups match this list. Reset the list or try another search.'
        : 'No differences match the map filters. Try another area or a wider frequency range.';
    get('change-nav').hidden=subset.length<=pageSize;
    get('change-progress').textContent='Page '+count(n+1)+' of '+count(Math.ceil(subset.length/pageSize));
    get('change-next').disabled=end>=subset.length;
    get('change-prev').disabled=n===0;
    get('change-list').replaceChildren(...subset.slice(start,end).map((item,i)=>card(item,i===0)));
    if (focus) {
      position.focus({preventScroll:true});
      position.scrollIntoView({block:'start'});
    }
  }

  function card(item,open) {
    const sides=expandGroup(item,data,context);
    const [before,after]=sides;
    const row=after[0] || before[0];
    const changed=changedFields(before,after);
    const host=make('details',undefined,'change-entry');
    host.open=open;
    const lead=make('summary');
    const heading=make('span',undefined,'change-heading');
    heading.append(make('strong',row[4] || row[5] || 'Unnamed filing'),
      make('span',[row[4] && row[5], 'Licence '+row[6], 'Record '+row[7]].filter(Boolean).join(' · ')));
    lead.append(make('span',labels[item.kind],'badge delta-'+item.kind),heading,
      make('span',[context.nearby && kilometres(item.distance),...changed].filter(Boolean).join(' · '),'change-fields'));
    host.append(lead);
    if (selected.pairs?.has(item)) host.append(make('p','Record '+selected.pairs.get(item)+' in the other edition matches all displayed fields apart from the ID and last change date.','muted'));
    if (item.moved) host.append(make('p','Coordinates differ. This can reflect a correction, rounding or a reused ID. The record alone cannot establish a move.','coordinate-note'));
    const dates=[data.previous.extractDate,data.source.extractDate];
    const table=make('table');
    table.setAttribute('aria-label','Filing values for record '+row[7]);
    const header=table.createTHead().insertRow();
    for (const title of ['Filing',...dates]) {
      const th=make('th',title);
      th.scope='col';
      header.append(th);
    }
    const body=table.createTBody();
    const format=(key,value)=>{
      if (value==='' || value==null) return '—';
      if (key===3) return frequency(value);
      if (key===12) return describe(settings,value);
      if (key===13) return describe(structures,value);
      if (key===15) return describe(technologies,value);
      if (key===14 || key===16) return value+' m';
      if (key===17) {
        if (value==='N') return 'Non-directional';
        if (value==='D') return 'Directional';
        if (/^D\d+(?:\.\d+)?$/.test(value) && Number(value.slice(1))<=360) return value.slice(1)+'° from true north';
      }
      return value;
    };
    const brief=[];
    const details=[];
    for (const [key,label] of fields) {
      const pair=sides.map(rows=>unique(rows,r=>key==='rows' ? count(rows.length) :
        key==='coordinates' ? r[0]+', '+r[1] : r[key]));
      if (pair.every(values=>values.every(v=>v==='' || v==null))) continue;
      const tr=make('tr');
      const different=item.kind==='changed' &&
        (pair[0].length!==pair[1].length || pair[0].some(v=>!pair[1].includes(v)));
      if (different) tr.className='value-diff';
      const title=make('th',label);
      title.scope='row';
      tr.append(title);
      for (const values of pair) {
        const td=tr.insertCell();
        if (!values.length) td.textContent=key==='rows'?'Absent':'—';
        for (const v of values) {
          if (key===2 && Number.isFinite(v)) {
            const link=make('a',frequency(v)+' ↗');
            link.referrerPolicy='no-referrer';
            link.href=terrestrialLink(context.source.province,v);
            link.title='Compare this transmit frequency in Spectrum Explorer';
            td.append(link);
          } else td.append(make('span',format(key,v)));
        }
      }
      if (different || (item.kind!=='changed' && ['rows',2,3,15,13,'coordinates'].includes(key))) brief.push(tr);
      else details.push(tr);
    }
    body.append(...brief,...details);
    const actions=make('div',undefined,'actions change-actions');
    const map=make('button','Locate on map','primary');
    map.type='button';
    map.onclick=()=>locate(sides,dates,row[7],lead);
    const save=make('button','Download this group (CSV)');
    save.type='button';
    save.onclick=()=>{
      const records=[['extract_date','province',...columns,'filing_group_status','record_id_note']];
      sides.forEach((side,i)=>side.forEach(r=>records.push([dates[i],context.source.province,...r,
        labels[item.kind],'The licensee may change the Site Record ID during a correction.'])));
      const blob=new Blob([records.map(r=>r.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
      const a=make('a');
      a.download='spectrum-'+context.source.province+'-'+dates.join('-to-')+'.csv';
      a.href=URL.createObjectURL(blob);
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    actions.append(map);
    if (brief.length && details.length) {
      const toggle=make('button');
      toggle.type='button';
      function showAll(expanded) {
        for (const tr of details) tr.hidden=!expanded;
        toggle.setAttribute('aria-expanded',String(expanded));
        toggle.textContent=expanded ? (item.kind==='changed'?'Changed fields only':'Show key fields') : 'Show all fields';
      }
      toggle.onclick=()=>showAll(details[0].hidden);
      showAll(false);
      actions.append(toggle);
    }
    actions.append(save);
    if (item.kind==='changed' && (!brief.length || changed.includes('Repeated row counts')))
      host.append(make('p','Row combinations or repeats differ. Download the group to compare individual rows.','coordinate-note'));
    host.append(actions,table,make('p','The table shows distinct values. TX links open Spectrum Explorer. The CSV includes every row from both editions.','muted'));
    return host;
  }
  return {reset,update};
}
