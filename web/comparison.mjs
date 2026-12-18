import {changedFields, expandGroup, selectChanges, terrestrialLink, verifyEdition} from './history.mjs';
import {describe,structures,settings} from './search.mjs?v=bands';

const labels = {added:'Newly listed', changed:'Changed', absent:'Now absent', coordinates:'Coordinates differ'};
const columns = ['latitude','longitude','tx_mhz','rx_mhz','place','licensee','licence','record_id','class_or_technology',
  'station_type','status','last_changed','setting','structure','structure_height_m','technology','tx_height_m','tx_direction'];
const pageSize = 5;
const count = n => n.toLocaleString('en-CA');
const unique = (rows,format) => [...new Set(rows.map(format))];

export function comparison({get, make, csv, frequency, kilometres, locate, resetMap}) {
  const panel = get('changes');
  let context, data, pending, selected, subset, currentPage, filter;
  const jump = get('changes-jump');
  jump.onclick = () => { panel.open=true; };
  panel.ontoggle = () => panel.open ? refresh() : resetMap();
  get('change-retry').onclick = () => refresh();
  get('change-prev').onclick = () => page(currentPage-1);
  get('change-next').onclick = () => page(currentPage+1);

  function reset() {
    context = data = pending = selected = subset = undefined;
    panel.hidden = jump.hidden = get('change-body').hidden = get('change-retry').hidden = true;
    get('change-list').replaceChildren();
    resetMap();
  }

  function update(next) {
    resetMap();
    if (next.source.kind!=='terrestrial' || !next.archive) return;
    context=next;
    panel.hidden = jump.hidden = false;
    const size = next.archive.regions[next.source.province].bytes;
    get('change-editions').textContent = next.archive.extractDate+' → '+next.source.extractDate+
      (size ? ' · '+(size/1e6).toLocaleString('en-CA',{maximumFractionDigits:1})+' MB uncompressed' : '');
    if (panel.open) refresh();
  }

  async function refresh() {
    if (!context || !panel.open) return;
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
    const {nearby,range,scope,share} = context;
    get('change-title').textContent = count(selected.items.length)+' licence and record ID '+(selected.items.length===1?'group differs':'groups differ');
    get('change-scope').textContent = scope;
    const band = get('change-band');
    band.hidden=!range;
    if (range) {
      band.href=terrestrialLink(source.province,range.minimum);
      band.textContent='Explore the allocation at '+frequency(range.minimum)+' in '+source.province+' →';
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
      button.append(make('b',count(selected.counts[key])),make('span',title));
      if(key==='coordinates')button.append(make('small','Within Changed'));
      button.onclick=()=>choose(filter===key?'':key);
      filters.append(button);
    }
    choose('');
  }

  function choose(key) {
    filter=key;
    subset=key ? selected.items.filter(item=>key==='coordinates' ? item.moved : item.kind===key) : selected.items;
    for (const b of get('change-filters').children) b.setAttribute('aria-pressed', String(b.dataset.state===key));
    page(0,false);
  }

  function page(n,focus=true) {
    currentPage=n;
    const start=n*pageSize, end=Math.min(start+pageSize,subset.length);
    const position=get('change-page');
    position.textContent = subset.length
      ? (labels[filter] || 'All differences')+' · '+count(start+1)+'–'+count(end)+' of '+count(subset.length)+
        (context.nearby?' · nearest first':'')+(filter?' · select the same count to reset':' · choose a count to filter')
      : 'No differences match. Try another location or clear a filter.';
    get('change-nav').hidden=subset.length<=pageSize;
    get('change-next').disabled=end>=subset.length;
    get('change-prev').disabled=n===0;
    get('change-list').replaceChildren(...subset.slice(start,end).map((item,i)=>card(item,i===0)));
    if (focus) position.focus();
  }

  function card(item,open) {
    const sides=expandGroup(item,data,context);
    const [before,after]=sides;
    const row=after[0] || before[0];
    const changed=changedFields(before,after);
    const host=make('details',undefined,'change-entry');
    host.open=open;
    const lead=make('summary');
    lead.append(make('span',labels[item.kind],'badge delta-'+item.kind),
      make('strong',row[4] || row[5] || 'Unnamed filing'),
      make('span',[context.nearby && kilometres(item.distance),...changed].filter(Boolean).join(' · '),'meta'));
    host.append(lead,make('p','Licence '+row[6]+' · Record '+row[7],'meta'));
    if (item.moved) host.append(make('p','Coordinates differ. This can reflect a correction, rounding or a reused ID. The record alone cannot establish a move.','coordinate-note'));
    const dates=[data.previous.extractDate,data.source.extractDate];
    const table=make('table');
    const header=table.createTHead().insertRow();
    for (const title of ['Filing',...dates]) header.append(make('th',title));
    const body=table.createTBody();
    const compare=(label,format,tx=false)=>{
      const pair=sides.map(rows=>unique(rows,format));
      const tr=body.insertRow();
      if (before.length && after.length && JSON.stringify(pair[0].slice().sort())!==JSON.stringify(pair[1].slice().sort())) tr.className='value-diff';
      const key=make('th',label);
      key.scope='row';
      tr.append(key);
      for (const values of pair) {
        const td=tr.insertCell();
        if (!values.length) td.textContent=label==='Rows'?'Absent':'—';
        for (const v of values) {
          if (tx && Number.isFinite(v)) {
            const link=make('a',frequency(v)+' ↗');
            link.referrerPolicy='no-referrer';
            link.href=terrestrialLink(context.source.province,v);
            link.title='Compare this transmit frequency in Spectrum Explorer';
            td.append(link);
          } else td.append(make('span',v || '—'));
        }
      }
    };
    compare('Rows',(_,i,rows)=>count(rows.length));
    compare('Licensee',r=>r[5]);
    compare('Place',r=>r[4]);
    compare('Coordinates',r=>r[0]+', '+r[1]);
    compare('TX centre',r=>r[2],true);
    compare('RX centre',r=>frequency(r[3]));
    compare('Service',r=>r[8]);
    compare('Station',r=>r[9]);
    compare('Setting',r=>describe(settings,r[12]));
    compare('Support',r=>describe(structures,r[13]));
    compare('Height',r=>r[14] && r[14]+' m');
    compare('TX antenna',r=>r[16] && r[16]+' m');
    compare('Direction',r=>r[17]);
    compare('Last change',r=>r[11]);
    const actions=make('div',undefined,'actions');
    const map=make('button','Locate on map');
    map.type='button';
    map.onclick=()=>locate(sides,dates,row[7]);
    const save=make('button','Download this group (CSV)');
    save.type='button';
    save.onclick=()=>{
      const records=[['extract_date','province',...columns]];
      sides.forEach((side,i)=>side.forEach(r=>records.push([dates[i],context.source.province,...r])));
      const blob=new Blob([records.map(r=>r.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
      const a=make('a');
      a.download='spectrum-'+context.source.province+'-'+dates.join('-to-')+'.csv';
      a.href=URL.createObjectURL(blob);
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    actions.append(map,save);
    host.append(table,make('p','Columns show distinct values in each file. TX links open the provincial allocation in Spectrum Explorer. Use the CSV for exact row combinations and repeats.','muted'),actions);
    return host;
  }
  return {reset,update};
}
