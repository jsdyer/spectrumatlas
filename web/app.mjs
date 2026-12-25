import {field, hasWidth, readRegion, recordAt, transfer} from './transfers.mjs';
import {rowPredicate} from './history.mjs?v=columns1';
import {comparison} from './comparison.mjs?v=columns1';
import {tunedMHz,returnURL} from './companion.mjs?v=columns1';
import {drawLocations} from './clusters.mjs?v=columns1';
import {distancesFrom, filterRecords, normalize, parseNearby, linkedBand, txRange, provider, structures, settings, technologies, describe, positionGroups, positionCounts, allocationAt, explorerURL} from './search.mjs?v=columns1';

const get = name => document.getElementById(name);
const make = (tag, text, css = '') => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (css) element.className = css;
  return element;
};
const number = value => value.toLocaleString('en-CA');
const kilometres = value => `${value.toLocaleString('en-CA', {maximumFractionDigits: 2})} km`;
const perPage = 20;
const regionalView = {
  AB: [[54.5, -114.8], 5],
  BC: [[53.5, -124.2], 5],
  MB: [[54.5, -98.5], 5],
  NB: [[46.6, -66.6], 7],
  NL: [[53, -59], 5],
  NS: [[45, -63.5], 7],
  NT: [[65, -119], 4],
  NU: [[68, -92], 3],
  ON: [[50, -84], 5],
  PE: [[46.35, -63.3], 8],
  QC: [[52, -71], 5],
  SK: [[54, -106], 5],
  YT: [[64, -135], 5],
};
const cities = {
  ab: ['AB', 53.55, -113.49],
  mb: ['MB', 49.9, -97.14],
  nb: ['NB', 45.96, -66.64],
  nl: ['NL', 47.56, -52.71],
  nt: ['NT', 62.45, -114.37],
  nu: ['NU', 63.75, -68.52],
  on: ['ON', 43.65, -79.38],
  pe: ['PE', 46.24, -63.13],
  qc: ['QC', 45.5, -73.57],
  sk: ['SK', 50.45, -104.62],
  yt: ['YT', 60.72, -135.05],
  vancouver: ['BC', 49.2827, -123.1207], langley: ['BC', 49.1044, -122.6600],
  victoria: ['BC', 48.4284, -123.3656], kelowna: ['BC', 49.8880, -119.4960],
  halifax: ['NS', 44.6488, -63.5752], sydney: ['NS', 46.1368, -60.1942],
  yarmouth: ['NS', 43.8375, -66.1176],
};
const map = L.map('map', {preferCanvas: true}).setView(...regionalView.BC);
const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
}).addTo(map);
const points = L.layerGroup().addTo(map);
const selectedPoint = L.layerGroup().addTo(map);
const radiusOverlay = L.layerGroup().addTo(map);
let manifest;
let active;
let index = [];
let normalizedIndex;
let rows = [];
let matches = [];
let groups = new Map(), positions = [], providers = new Map(), owners = [];
const initial = new URLSearchParams(location.search);
const facets = ['provider','holder','tech','structure','setting','status'];
let requested = Object.fromEntries(facets.map(key => [key, initial.get(key) || '']));
const keyOf = row => row[0]+','+row[1];
const value = (row,i) => index[row[i]] || '';
const sourceNames = {terrestrial:'Terrestrial spectrum sites',fixed:'Fixed radio',broadcast:'Broadcasting',landmobile:'Land mobile',aero:'Aeronautical',maritime:'Maritime',satellite:'Satellite earth stations'};
const fixedFile = () => active.kind !== 'terrestrial';
const shape = row => describe(structures,value(row,13));
const technology = row => describe(technologies,value(row,15));
const direction = row => {
  const code=value(row,17);
  if(!row[2] || !code)return '';
  if(code==='N')return 'Non-directional';
  if(code==='D')return 'Directional';
  const angle=Number(code.slice(1));
  if(!code.startsWith('D') || !Number.isFinite(angle) || angle<0 || angle>360)return 'Direction unavailable';
  return ['N','NE','E','SE','S','SW','W','NW'][Math.round(angle/45)%8]+' · '+angle+'° from true north';
};
const company = row => providers.get(row[5]);
const summary = row => fixedFile() ? sourceNames[active.kind]+' · '+(value(row,10)||'Status unavailable') :
  [technology(row),shape(row),value(row,12) && describe(settings,value(row,12))].filter(Boolean).join(' · ');
let page = 0;
let selection;
let controller;
let searchTimeout;
let nearby;
let distances;
let firstView=true, verified=false;
let picking = false;
let mapQueued = false;

const label = row => (active?.kind==='broadcast' && [index[row[9]],index[row[4]]].filter(Boolean).join(' · ')) || index[row[4]] || `${row[0].toFixed(4)}, ${row[1].toFixed(4)}`;
const frequency = value => value === null ? '' : value < 2 ? `${(value*1000).toLocaleString('en-CA',{maximumFractionDigits:3})} kHz` : `${value.toLocaleString('en-CA', {maximumFractionDigits: 6})} MHz`;
const bands = row => [row[2] === null ? '' : 'TX ' + frequency(row[2]), row[3] === null ? '' : 'RX ' + frequency(row[3])].filter(Boolean).join(' · ') || 'Frequency not supplied';
const csv = value => {
  const text = String(value ?? '');
  return '"' + (/^[\t\r\n]|^\s*[=+@-]/.test(text) && typeof value !== 'number' ? "'" + text : text).replace(/"/g, '""') + '"';
};

// Keep the two filed coordinates visible above numbered location groups.
const changesPane=map.createPane('filings');
changesPane.style.zIndex=610;
changesPane.style.pointerEvents='none';
const filedPositions=L.layerGroup().addTo(map);
function resetMap() {
  filedPositions.clearLayers();
  get('position-key').hidden=true;
}
function locate(sides, dates, id, origin) {
  resetMap();
  setPicking(false);
  const points = [];
  const key = get('position-key');
  key.replaceChildren(make('strong','Record '+id+' · '));
  key.hidden=false;
  const colours=['#b54325','#00665e'];
  sides.forEach((entries,i)=>{
    if (!entries.length) return;
    const coords = new Map(entries.map(row=>[keyOf(row),row.slice(0,2)]));
    for (const pt of coords.values()) {
      points.push(pt);
      L.circleMarker(pt,{pane:'filings',radius:i===0?17:11, color:colours[i], weight:4,
        fillOpacity:0, dashArray:i===0?'4 3':null, interactive:false}).addTo(filedPositions);
    }
    key.append(make('span',(i===0?'Dashed ring ':'Solid ring ')+dates[i]+' · '));
  });
  const back=make('a','Back to differences ↓');
  back.href='#changes';
  back.onclick=event=>{
    if(!origin?.isConnected) return;
    event.preventDefault();
    origin.focus({preventScroll:true});
    origin.scrollIntoView({block:'start'});
  };
  const clear=make('button','Clear rings');
  clear.onclick=resetMap;
  key.append(back,clear);
  map.fitBounds(L.latLngBounds(points), {maxZoom:15, padding:[30,30],animate:false});
  get('map-label').focus();
  get('map-label').scrollIntoView();
}
const historyPanel=comparison({get,make,csv,frequency,kilometres,locate,resetMap});

function renderMap() {
  drawLocations({L,map,points,positions,rows,number,label,company,summary,picking:()=>picking,pickAt,show,get});
}

function mapSummary(){
  const n=positions.length;
  get('location-total').textContent=active ? number(n)+(n===1?' location':' locations')+' · '+
    (nearby ? kilometres(nearby.radius)+' around '+(nearby.label || 'your point') : get('province').selectedOptions[0].textContent) : '';
  get('fit-results').disabled=!n;
  get('empty-view').hidden=n>0;
  get('compare-link').hidden=!n;
  for(const button of document.querySelectorAll('[data-city]')){
    button.setAttribute('aria-pressed',String(button.dataset.city===get('nearby-city').value));
  }
}

function updateCompanion(range) {
  const exact=tunedMHz(initial,range);
  const row=recordAt(rows,selection);
  const mhz=exact ?? range?.minimum ?? row?.[2] ?? row?.[3];
  const city=nearby?.label && get('nearby-city').value;
  const companion=get('companion');
  const supported=Number.isFinite(mhz) && mhz>=0 && mhz<300000;
  companion.href=supported ? returnURL(active,mhz,city,nearby?.radius) :
    'https://coolcode.ca/spectrum-explorer/?province='+active.province;
  companion.title=supported?'Look up '+frequency(mhz)+' in Spectrum Explorer':'Open Spectrum Explorer';
  get('map-band').hidden=!range;
  if(!range)return;
  const link=get('return-band');
  link.href=companion.href;
  link.textContent=(exact!==null?'Return to '+frequency(exact):'Explore this band')+' ↗';
  get('map-range').textContent='Mapping all TX centres from '+frequency(range.minimum)+' to below '+frequency(range.maximum)+'.';
}

function queueMap() {
  if (mapQueued) return;
  mapQueued = true;
  requestAnimationFrame(() => {
    mapQueued = false;
    renderMap();
  });
}

// Fetch the public table once. The request contains no record or search terms.
// The links still work if the neighbouring tool's data is unavailable.
let allocations;
function frequencyGuide(province,tx,rx) {
  const panel=make('section',undefined,'frequency-guide');
  panel.append(make('h3','Where do these frequencies fit?'));
  const channels=tx===rx ? [['Sends and listens',tx]] : [['Sends (TX)',tx],['Listens (RX)',rx]];
  for(const [name,mhz] of channels) {
    if(!Number.isFinite(mhz) || mhz<=0)continue;
    const part=make('div',undefined,'channel');
    const link=make('a','Compare '+frequency(mhz)+' in '+province+' and across Canada →');
    link.href=explorerURL(province,mhz);
    link.referrerPolicy='no-referrer';
    const info=make('div');
    part.append(make('strong',name+' · '+frequency(mhz)),info,link);
    panel.append(part);
    allocations ??= fetch('/spectrum-explorer/data/bands.json',{credentials:'omit',referrerPolicy:'no-referrer'})
      .then(r=>r.ok?r.json():null).catch(()=>null);
    allocations.then(data=>{
      if(!part.isConnected)return;
      const band=Array.isArray(data)?allocationAt(data,mhz):null;
      if(!band) {
        info.textContent='Band details unavailable here. Try Spectrum Explorer below.';
        return;
      }
      const scale=make('div',undefined,'frequency-scale');
      scale.setAttribute('aria-hidden','true');
      scale.style.setProperty('--position',(100*band.position)+'%');
      info.append(scale,make('span','Canadian band · '+band.label),make('p',band.services,'meta'));
    });
  }
  if(panel.children.length===1)return null;
  panel.append(make('p','The marker shows the reported frequency within each band. The service names come from Canada’s allocation table. Spectrum Explorer counts the selected source’s mapped transmit records across the whole band. Its edition and filters can differ from this map.','muted'));
  return panel;
}

function renderDetail() {
  selectedPoint.clearLayers();
  const detail = get('detail');
  const record = recordAt(rows,selection);
  if (!record) {
    detail.replaceChildren(make('p', 'Select a result to inspect its frequencies and coordinates.', 'muted'));
    return;
  }
  const [lat, lng, tx, rx, , owner, licence, recordId, category, secondary, status, date] = record;
  const fixed = fixedFile();
  const fields = [
    ['Licence holder as filed', index[owner]], ['Licence or authorization number', index[licence]],
    ...(fixed ? [] : [['Radio technology',technology(record)],['Installation',describe(settings,value(record,12))],
      ['Supporting structure',shape(record)],['Reported structure height',value(record,12)==='O' && Number(value(record,14))>0 ? value(record,14)+' m above ground' : '']]), ['Source record ID', index[recordId]],
    ['Coordinates', `${lat}, ${lng}`], ['Distance from search centre', distances ? kilometres(distances[selection]) : ''],
    ['Transmit antenna height',tx && value(record,16) ? value(record,16)+' m relative to ground' : ''],
    ['Transmit antenna direction',direction(record)],
    ['Sends on (TX)', frequency(tx)], ['Listens on (RX)', frequency(rx)],
    [fixed ? 'ITU station class' : 'ISED category and technology', index[category]],
    [fixed ? 'Call sign' : 'Reported station type', index[secondary]==='FX' && !fixed ? 'Fixed station (FX)' : index[secondary]],
    ['Authorization status', index[status]], [fixed ? 'In-service date' : 'Configuration date on file', index[date]],
  ];
  const list = make('dl');
  for (const [key, value] of fields) if (value) list.append(make('dt', key), make('dd', value));
  const source = make('a', 'Official ISED source');
  source.href = manifest.source;
  detail.replaceChildren(make('h2', label(record)), make('p', `${active.province} · ${sourceNames[active.kind]}`, 'meta'), list, source);
  detail.prepend(make('p',company(record)+' · '+summary(record),'eyebrow'));
  const ids=groups.get(keyOf(record)), offset=ids.indexOf(selection);
  const nav=make('div',undefined,'record-nav');
  const picker=make('select');picker.setAttribute('aria-label','Matching record at these coordinates');
  // Keep the control small even at a busy location. Adjacent pages remain reachable.
  const start=Math.floor(offset/40)*40;
  let ordinal=start;
  for(const id of ids.slice(start,start+40)){
    const r=recordAt(rows,id);
    picker.add(new Option([(++ordinal)+'. '+company(r),direction(r),bands(r),summary(r),'#'+value(r,7)].filter(Boolean).join(' · '),String(id)));
  }
  picker.value=String(selection);
  const move=(id,focus)=>{show(id);get('detail').querySelector(focus).focus({preventScroll:true});};
  picker.onchange=()=>move(Number(picker.value),'select');
  const controls=make('div',undefined,'actions');
  for(const [delta,name] of [[-1,'Previous record'],[1,'Next record']]){
    const b=make('button',name);b.disabled=ids[offset+delta]===undefined;
    b.onclick=()=>move(ids[offset+delta],ids[offset+2*delta]===undefined?'select':delta<0?'button:first-child':'button:last-child');
    controls.append(b);
  }
  nav.append(make('strong','Record '+number(offset+1)+' of '+number(ids.length)+' matching at these coordinates'));
  if(ids.length>1)nav.append(make('p','Rows can describe different frequencies or antenna directions. Some have identical displayed fields.','meta'),picker,controls);
  const notes=make('p',fixed?'This file identifies a radio authorization. It does not give a tower type.':
    'The licensee reported this equipment. The structure may belong to someone else. Outdoor height includes any supporting building.', 'muted');
  const back=make('a','Back to matching locations ↑');back.href='#results-label';
  const toMap=make('a','Back to map ↑');toMap.href='#map-label';
  detail.insertBefore(nav,list);
  const guide=frequencyGuide(active.province,tx,rx);
  if(guide)detail.insertBefore(guide,list);
  detail.append(notes,back,toMap);
  L.circleMarker([lat, lng], {color: '#fffef4', weight: 3, fillColor: '#cb461d', fillOpacity: 1, radius: 8, interactive: false}).addTo(selectedPoint);
}

function show(id, centre = false) {
  selection = id;
  if (id!==undefined && !bandMode) updateCompanion(null);
  if (id!==undefined) page=Math.floor(positions.indexOf(groups.get(keyOf(recordAt(rows,id))))/perPage);
  renderDetail();
  if (centre) map.setView(recordAt(rows,id).slice(0, 2), Math.max(map.getZoom(), 10));
  renderList();
  if (id!==undefined && centre) get('detail').focus();
}

function renderList() {
  const list = get('results');
  list.replaceChildren();
  for (const ids of positions.slice(page * perPage, (page + 1) * perPage)) {
    const id = ids[0];
    const row = recordAt(rows,id);
    const button = make('button', label(row), 'result');
    button.type = 'button';
    button.setAttribute('aria-current', String(ids.includes(selection)));
    const names=[...new Set(ids.map(i=>company(recordAt(rows,i))))];
    button.append(make('strong', names.slice(0,3).join(' · ')+(names.length>3?' +'+(names.length-3):'')),
      make('span', [distances && kilometres(distances[id]),summary(row),bands(row)].filter(Boolean).join(' · ')),
      make('span',ids.length>1?'First of '+number(ids.length)+' records here · Explore all →':'Inspect record →'));
    button.addEventListener('click', () => show(id, true));
    const element = make('li');
    element.append(button);
    list.append(element);
  }
  const pages = Math.ceil(positions.length / perPage);
  get('count').textContent = number(matches.length);
  get('page').textContent = pages ? `Page ${number(page + 1)} / ${number(pages)}` : 'No matches';
  get('previous').disabled = page === 0;
  get('next').disabled = page + 1 >= pages;
  get('export').disabled = !matches.length;
}

function updateResultHeading() {
  const province = get('province').selectedOptions[0].textContent;
  get('results-label').textContent = nearby
    ? `Locations within ${kilometres(nearby.radius)} of ${nearby.label || 'the selected point'}`
    : province + ' locations';
}

let bandMode=false;
function updateLink(range) {
  const url=new URL(location.pathname,location.origin);
  const q=url.searchParams;
  if (bandMode && range) {
    q.set('province',active.province);
    q.set('lowKHz',get('minimum').value);
    q.set('highKHz',get('maximum').value);
    if(active.kind!=='terrestrial')q.set('kind',active.kind);
    const exact=tunedMHz(initial,range);
    if(exact!==null)q.set('mhz',exact);
  } else {
    q.set('region',active.province);
    q.set('kind',active.kind);
    for(const key of ['minimum','maximum'])if(get(key).value)q.set(key,get(key).value);
  }
  for(const key of facets)if(get(key).value)q.set(key,get(key).value);
  if(nearby && nearby.label){
    q.set('city',get('nearby-city').value);q.set('km',nearby.radius);
  }
  const local=Boolean(get('query').value || (nearby && !nearby.label));
  get('private-note').hidden=!local;
  get('share').hidden=local || (bandMode && !range);
  get('share').href=url.href+'#compare';
  url.hash=location.hash;
  if(url.href!==location.href)history.replaceState(null,'',url);
}

function options(key, title, entries, selected=''){
  const input=get(key);
  input.replaceChildren(new Option(title,''));
  for(const [v,label] of entries)input.add(new Option(label,v));
  const match=[...input.options].find(o=>o.value===selected) ??
    [...input.options].find(o=>normalize(o.value)===normalize(selected));
  if(selected && !match)input.add(new Option(selected+' (unavailable here)',selected));
  input.value=match?.value ?? selected;
}
const sorted=items=>[...new Set(items)].sort((a,b)=>a.localeCompare(b));
function holders(selected=''){
  const group=get('provider').value;
  options('holder','All licensees',sorted(owners.filter(i=>!group || providers.get(i)===group).map(i=>index[i]).filter(Boolean)).map(v=>[v,v]),selected);
}
function setupFilters(){
  const fixed=fixedFile();
  providers=new Map();
  const values=[new Set(),new Set(),new Set()];
  for(let i=0;i<rows.length;i++){
    const owner=field(rows,i,5);
    if(!providers.has(owner))providers.set(owner,provider(index[owner]));
    values[0].add(index[field(rows,i,fixed?10:15)]||'?');
    if(!fixed){values[1].add(index[field(rows,i,13)]||'?');values[2].add(index[field(rows,i,12)]||'?');}
  }
  owners=[...providers.keys()];
  const saved=requested;requested={};
  options('provider','All providers',sorted(providers.values()).map(v=>[v,v]),saved.provider);
  holders(saved.holder);
  const entries=(set,labels)=>sorted(set).map(v=>[v,v==='?'?'Unreported':describe(labels,v)]);
  options('status','Any status',fixed?entries(values[0],{}):[],fixed?saved.status:'');
  options('tech','All',fixed?[]:[['mobile','Mobile systems including older networks'],['5G','5G · both types'],...entries(values[0],technologies)],fixed?'':saved.tech);
  options('structure','All',entries(values[1],structures),fixed?'':saved.structure);
  options('setting','All',entries(values[2],settings),fixed?'':saved.setting);
  for(const k of ['tech','setting','structure','status'])get(k+'-field').hidden=k==='status'?!fixed:fixed;
  get('scope').textContent=fixed?'These are '+sourceNames[active.kind].toLowerCase()+' authorization records. Different source files may overlap; records are not unique transmitters. Switch to spectrum sites for structure and mobile technology filters.':
    'Choose mobile systems for cell equipment, or 5G for newer radios. Provider names group related filings. The exact licensee is the name on the licence. A licence number identifies the authorization.';
}

function chart(target,counts,key,labels){
  const host=get(target);host.replaceChildren();
  for(const [code,count] of counts.slice(0,8)){
    const selected=get(key).value===code;
    const b=make('button',undefined,'bar');
    b.type='button';b.setAttribute('aria-pressed',String(selected));
    b.append(make('span',(selected?'✓ ':'')+(code==='?'?'Unreported':describe(labels,code))),make('b',number(count)));
    b.style.setProperty('--fill',100*count/groups.size+'%');
    b.onclick=()=>{
      get(key).value=selected?'':code;
      if(key==='provider')holders();
      filter();
      (host.querySelector('[aria-pressed=true]') || host.querySelector('button') || get(key)).focus({preventScroll:true});
    };
    host.append(b);
  }
  if(counts.length>8)host.append(make('p','Showing the eight most common. Use the filter above for all '+number(counts.length)+'.','meta'));
}
function compare(){
  const fixed=fixedFile();
  get('compare').hidden=false;
  get('summary-area').textContent=[get('province').selectedOptions[0].textContent,nearby && kilometres(nearby.radius)+' around '+(nearby.label||'the chosen point'),sourceNames[active.kind],active.extractDate].filter(Boolean).join(' · ');
  get('summary-title').tabIndex=-1;
  get('summary-title').textContent=number(groups.size)+' mapped '+(groups.size===1?'location':'locations')+' · '+number(matches.length)+' radio '+(matches.length===1?'record':'records');
  const applied=get('applied');applied.replaceChildren();
  for(const k of [...facets,'query']){
    const input=get(k);
    if(!input.value)continue;
    const chip=make('button',(input.selectedOptions?.[0]?.textContent || input.value)+' ×');
    chip.title='Remove this filter';
    chip.onclick=()=>{input.value='';if(k==='provider')holders();filter();get('summary-title').focus();};
    applied.append(chip);
  }
  get('summary-note').textContent=groups.size?'Each bar counts distinct coordinates in your results. Several antennas, frequencies or licence holders can appear at one point.':'Try another provider, a wider radius or fewer filters.';
  get('type-heading').textContent=fixed?'Locations by authorization status':'Locations by supporting structure';
  chart('providers',positionCounts(groups,id=>providers.get(field(rows,id,5))),'provider',{});
  chart('types',positionCounts(groups,id=>index[field(rows,id,fixed?10:13)]||'?'),fixed?'status':'structure',fixed?{}:structures);
}

function configureBand(band) {
  bandMode=Boolean(band);
  get('band-note').hidden=!bandMode;
  get('invalid-band').hidden=band!==null;
  get('low-label').textContent=bandMode?'TX from (kHz, included)':'Minimum frequency (MHz)';
  get('high-label').textContent=bandMode?'TX below (kHz, excluded)':'Maximum frequency (MHz)';
  for(const id of ['minimum','maximum']) {
    get(id).type=bandMode?'text':'number';
    get(id).inputMode='decimal';
    get(id).placeholder=bandMode?'Required':id==='minimum'?'No minimum':'No maximum';
    get(id).value=bandMode?(id==='minimum'?band.low:band.high):'';
  }
  if(bandMode) {
    get('province').value=band.province;
    get('kind').value=Object.hasOwn(sourceNames,initial.get('kind'))?initial.get('kind'):'terrestrial';
  }
}

function filter() {
  updateResultHeading();
  if (!active || !verified) return;
  page = 0;
  const terms = [...new Set(normalize(get('query').value.trim()).split(/\s+/).filter(Boolean))];
  const min = get('minimum').value === '' ? -Infinity : Number(get('minimum').value);
  const max = get('maximum').value === '' ? Infinity : Number(get('maximum').value);
  const range=bandMode?txRange(get('minimum').value,get('maximum').value):null;
  const explanation=get('band-explorer');
  explanation.hidden=!range;
  if(range) {
    const url=new URL(explorerURL(active.province,range.minimum));
    if(active.kind!=='terrestrial')url.searchParams.set('kind',active.kind);
    explanation.href=url.href;
    explanation.textContent='Explore the allocation at the lower edge ('+frequency(range.minimum)+') in Spectrum Explorer →';
  }
  if(bandMode) {
    get('band-summary').textContent=range
      ? active.province+' · '+sourceNames[active.kind]+' · '+get('minimum').value+' ≤ TX < '+get('maximum').value+' kHz · ISED extract '+active.extractDate
      : 'Enter two non-negative decimal kHz values with the upper edge above the lower edge.';
  }
  const chosen=Object.fromEntries(facets.map(k=>[k,get(k).value]));
  let options;
  if(bandMode && !range) {
    matches=[];
    get('message').textContent='Correct the TX band or clear it to search all frequencies.';
  } else if (max < min) {
    matches = [];
    get('message').textContent = 'Maximum frequency must be at least the minimum.';
  } else {
    if (terms.length) normalizedIndex ??= index.map(normalize);
    if (nearby) distances ??= distancesFrom(rows, nearby);
    options = {terms, minimum:min, maximum:max, ...range, radius:nearby?.radius};
    const accepts=Object.values(chosen).some(Boolean) ? rowPredicate(chosen,index,providers) : undefined;
    if(terms.length)for(const i of owners)normalizedIndex[i]=normalize(index[i]+' '+providers.get(i));
    matches = filterRecords(rows, normalizedIndex, {...options, accepts, distances});
    get('message').textContent = `${number(matches.length)} of ${number(rows.length)} records in this extract${nearby ? ' · nearest first' : ''}`;
  }
  groups=positionGroups(rows,matches);
  positions=[...groups.values()];
  selection=matches[0];
  updateLink(range);
  updateCompanion(range);
  mapSummary();
  compare();
  const area = nearby ? kilometres(nearby.radius)+' around '+(nearby.label || 'the chosen point') : 'Entire region';
  const bounds = range ? frequency(range.minimum)+' ≤ TX < '+frequency(range.maximum) :
    [Number.isFinite(min) && 'From '+frequency(min),Number.isFinite(max) && 'To '+frequency(max)].filter(Boolean).join(' ');
  const filters = [...facets,'query'].filter(k=>get(k).value).map(k=>get(k).selectedOptions?.[0]?.textContent || get(k).value);
  historyPanel.update({source:active,archive:manifest.changes,signal:controller.signal,rows,index,nearby,chosen,options,
    range,matches,distances,share:get('share').hidden?null:get('share').href,
    scope:[active.province,area,bounds,...filters].filter(Boolean).join(' · ')});
  renderDetail();
  renderList();
  queueMap();
}

function showImport(kind) {
  const report = manifest.imports?.[kind];
  get('import-details').hidden = !report;
  if (!report) return;
  const fixed = kind !== 'terrestrial';
  const excluded = report.excludedByReason;
  const label = sourceNames[kind];
  get('import-totals').textContent =
    label + ' · Across Canada, ' + number(report.mappedRows) + ' of ' + number(report.sourceRows)
    + ' records in the ' + report.extractDate + ' file have a place on the map. '
    + number(report.withTx) + ' include a transmit frequency and ' + number(report.receiveOnly)
    + ' list only a receive frequency. '
    + (report.withoutFrequency ? number(report.withoutFrequency) + ' have no listed frequency.' : '');
  get('import-exclusions').textContent = fixed
    ? 'Excluded from the map: ' + (Object.entries(excluded).map(([reason,n])=>number(n)+' '+({US:'coded US',IP:'coded IP',CW:'coded CW',missingProvince:'without province',multipleProvinces:'multiple provinces',missingCoordinates:'missing coordinates',outsideMapCoordinates:'outside map bounds'}[reason]||reason)).join('; ')||'none') + '. ' + number(report.recoveredRows) + ' reviewed source repairs.'
    : number(excluded.noStationDetails || 0) + ' records lacked station details. The mapped total includes '
      + number(report.recoveredRows) + ' records recovered by checking misplaced quotation marks in the original file.';
}

function matchesManifest(payload, shard) {
  return Array.isArray(payload.index) && hasWidth(payload.rows, shard.kind === 'terrestrial' ? 18 : 12)
    && payload.rows.length === shard.count && shard.csvSha256
    && ['kind', 'province', 'count', 'extractDate', 'csvSha256'].every(k => payload.source?.[k] === shard[k]);
}

async function load() {
  controller?.abort();
  historyPanel.reset();
  const attempt = new AbortController();
  controller = attempt;
  clearTimeout(searchTimeout);
  const province = get('province').value;
  const kind = get('kind').value;
  // A city can cross an extract boundary. Keep explicit filters visible even
  // when the next province has no matching holder or technology.
  if(active && active.kind===kind && !get('provider').disabled)
    requested=Object.fromEntries(facets.map(key=>[key,get(key).value]));
  else if(active && active.kind!==kind)requested={};
  active = manifest.shards.find(shard => shard.kind === kind && shard.province === province);
  if (!active) return;
  verified=false;
  rows = [];
  index = [];
  normalizedIndex = undefined;
  distances = undefined;
  matches = [];
  page = 0;
  positions=[];groups.clear();
  get('fit-results').disabled=true;
  get('empty-view').hidden=true;
  get('location-total').textContent='';
  get('map-band').hidden=true;
  get('companion').href='https://coolcode.ca/spectrum-explorer/?province='+province;
  get('companion').title='Open Spectrum Explorer';
  get('reset').disabled=true;
  get('compare').hidden=true;
  get('share').hidden=true;
  for(const k of facets)get(k).disabled=true;
  show(undefined);
  if (!nearby) map.setView(...regionalView[province]);
  queueMap();
  updateResultHeading();
  showImport(kind);
  get('scope').textContent='';
  get('source-date').textContent = `ISED · extract archive ${active.extractDate} · built ${manifest.built}`;
  if(bandMode) {
    get('band-explorer').hidden=true;
    get('band-summary').textContent='Loading the linked TX band for '+province+'…';

  }
  const size = transfer(active)?.bytes;
  const download = size ? ' · '+number(Math.ceil(size/1000))+' kB compressed' : '';
  get('message').textContent = `Loading ${number(active.count)} records for ${province}${download}…`;
  try {
    const payload = await readRegion(active.file, active, attempt.signal);
    if (attempt !== controller) return;
    if (!matchesManifest(payload, active)) {
      get('message').textContent = 'The regional file does not match this edition. Reload to check for an update.';
      get('count').textContent = '—';
      get('page').textContent = 'File unavailable';
      if (bandMode) get('band-summary').textContent = 'No verified records to compare.';
      return;
    }
    rows = payload.rows;
    index = payload.index;
    setupFilters();
    verified=true;
    get('reset').disabled=false;
    for(const k of facets)get(k).disabled=false;
    filter();
    if(firstView && location.hash==='#changes' && kind==='terrestrial')get('changes').open=true;
    if(firstView && ['#changes','#compare','#results-label','#map-label','#detail'].includes(location.hash)){
      const target=get(location.hash.slice(1));
      (target.hidden ? get('message') : target).scrollIntoView();
    }
    firstView=false;
  } catch {
    if (attempt === controller) get('message').textContent = 'Could not load the extract. Change the selection or reload to retry.';
  }
}

function setPicking(value) {
  picking = value;
  get('pick-centre').setAttribute('aria-pressed', String(value));
  get('pick-centre').textContent = value ? 'Cancel map pick' : 'Pick search centre';
  get('map-instruction').hidden = !value;
  get('map').classList.toggle('picking', value);
}

function applyNearby() {
  const status = get('nearby-status');
  let next;
  try {
    next = parseNearby(get('nearby-coordinates').value, get('nearby-radius').valueAsNumber);
  } catch (error) {
    status.textContent = error.message;
    status.classList.add('invalid');
    return;
  }
  clearTimeout(searchTimeout);
  setPicking(false);
  if (next.lat !== nearby?.lat || next.lng !== nearby?.lng) distances = undefined;
  const cityOption = get('nearby-city').selectedOptions[0];
  if (cityOption?.value) next.label = cityOption.textContent;
  nearby = next;
  get('nearby-clear').disabled = false;
  if (!nearby.label) get('advanced').open=true;
  status.classList.remove('invalid');
  status.textContent = `Within ${kilometres(nearby.radius)} of ${nearby.lat}, ${nearby.lng} in the selected extract.`;
  const centre = [nearby.lat, nearby.lng];
  radiusOverlay.clearLayers();
  if (Math.abs(nearby.lat) < 85) {
    const circle = L.circle(centre, {
      radius: nearby.radius * 1000, color: '#ab431e', weight: 2, dashArray: '5 5', fillOpacity: .07, interactive: false,
    }).addTo(radiusOverlay);
    L.circleMarker(centre, {radius: 5, color: '#ab431e', fillOpacity: 1, interactive: false}).addTo(radiusOverlay);
    map.fitBounds(circle.getBounds(), {padding: [20, 20], maxZoom: 14, animate: false});
  }
  const province = cities[get('nearby-city').value]?.[0];
  if (province && province !== get('province').value) {
    get('province').value = province;
    load();
  } else {
    filter();
  }
}

function pickAt(point) {
  const {lat, lng} = map.wrapLatLng(point);
  get('nearby-city').value = '';
  get('nearby-coordinates').value = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  setPicking(false);
  applyNearby();
}

function clearNearby() {
  nearby = undefined;
  distances = undefined;
  radiusOverlay.clearLayers();
  setPicking(false);
  get('nearby-coordinates').value = '';
  get('nearby-city').value = '';
  get('nearby-clear').disabled = true;
  const status = get('nearby-status');
  status.classList.remove('invalid');
  status.textContent = 'Enter coordinates, choose a city or pick a centre on the map.';
}

// Leaflet must update its geographical bounds after a panel changes size.
new ResizeObserver(()=>map.invalidateSize({pan:false})).observe(get('map'));
map.on('moveend', queueMap);
get('fit-results').onclick=()=>{
  if(!positions.length)return;
  const bounds=L.latLngBounds(positions.map(ids=>recordAt(rows,ids[0]).slice(0,2)));
  map.fitBounds(bounds,{padding:[28,28],maxZoom:16,animate:false});
};
get('empty-clear').onclick=()=>get('reset').click();
get('drop-band').onclick=()=>{
  configureBand(undefined);
  filter();
  get('map-label').focus();
};
for(const button of document.querySelectorAll('[data-city]')){
  button.onclick=()=>{
    get('nearby-city').value=button.dataset.city;
    get('nearby-city').dispatchEvent(new Event('change'));
  };
}
map.on('click', event => {
  if (picking) pickAt(event.latlng);
});
get('pick-centre').addEventListener('click', () => setPicking(!picking));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && picking) setPicking(false);
});
get('nearby-form').addEventListener('submit', event => {
  event.preventDefault();
  applyNearby();
});
get('nearby-coordinates').addEventListener('input', () => { get('nearby-city').value = ''; });
get('nearby-city').addEventListener('change', event => {
  const city = cities[event.target.value];
  if (!city) {
    clearNearby();
    map.setView(...regionalView[get('province').value]);
    filter();return;
  }
  const [, lat, lng] = city;
  get('nearby-coordinates').value = `${lat}, ${lng}`;
  applyNearby();
});
get('nearby-radius').addEventListener('change',()=>{
  if(!nearby)return;
  if(!get('nearby-radius').checkValidity() || !get('nearby-radius').value){
    get('nearby-radius').value=nearby.radius;
    return;
  }
  applyNearby();
});
get('nearby-clear').addEventListener('click', () => {
  clearTimeout(searchTimeout);
  clearNearby();
  filter();
});
get('basemap').addEventListener('change', event => {
  if (event.target.checked) tiles.addTo(map);
  else map.removeLayer(tiles);
});
for(const key of facets)get(key).addEventListener('change',()=>{
  if(key==='provider')holders();
  filter();
});
get('province').addEventListener('change', event => {
  clearNearby();
  load();
});
get('kind').addEventListener('change', () => {
  load();
});
get('clear-band').addEventListener('click',()=>{
  configureBand(undefined);
  filter();
  get('minimum').focus();
});
for (const field of ['query', 'minimum', 'maximum']) get(field).addEventListener('input', () => {
  clearTimeout(searchTimeout);
  get("export").disabled = true;
  searchTimeout = setTimeout(filter, 200);
});
get('reset').addEventListener('click', () => {
  clearTimeout(searchTimeout);
  configureBand(undefined);
  for (const field of ['query', 'minimum', 'maximum']) get(field).value = '';
  clearNearby();
  get('nearby-radius').value = '25';
  for(const k of facets)get(k).value='';
  holders();
  map.setView(...regionalView[active.province]);
  filter();
});
get('previous').addEventListener('click', () => { page--; renderList(); });
get('next').addEventListener('click', () => { page++; renderList(); });
get('export').addEventListener('click', () => {
  const header = ['province','extract','latitude','longitude','transmit_mhz','receive_mhz','location','licensee',
    'licence','record_id','class_or_technology','call_sign_or_station_type','authorization_status','source_record_date','extract_date'];
  if(!fixedFile())header.push('site_type','structure_type','reported_structure_height_m','technology','tx_antenna_height_m','tx_direction_code_and_degrees');
  header.push('provider_display_group');
  if (nearby) header.push('distance_km', 'search_centre_latitude', 'search_centre_longitude', 'search_radius_km');
  const selectedRows = matches.slice(0, 10000).map(id => {
    const row = recordAt(rows,id);
    const fields = [active.province, active.kind, ...row.slice(0, 4), ...row.slice(4,12).map(i => index[i]), active.extractDate, ...row.slice(12).map(i=>index[i]), company(row)];
    if (nearby) fields.push(Number(distances[id].toFixed(3)), nearby.lat, nearby.lng, nearby.radius);
    return fields;
  });
  const data = [header, ...selectedRows].map(row => row.map(csv).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([data], {type: 'text/csv;charset=utf-8'}));
  const anchor = make('a');
  anchor.href = url;
  anchor.download = `spectrum-atlas-${active.kind}-${active.province.toLowerCase()}.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

try {
  const response = await fetch('./manifest.json');
  if (!response.ok) throw Error('Manifest not available');
  manifest = await response.json();
  const provinces=manifest.shards.filter(s=>s.kind==='terrestrial').map(s=>s.province);
  const band=linkedBand(new URLSearchParams(location.search),provinces);
  if(band!==undefined) configureBand(band);
  if(band===null)get('kind').value='fixed';
  if(band===undefined){
    if(provinces.includes(initial.get('region')))get('province').value=initial.get('region');
    if(Object.hasOwn(sourceNames,initial.get('kind')))get('kind').value=initial.get('kind');
    for(const k of ['minimum','maximum'])get(k).value=initial.get(k)||'';
  }
  get('advanced').open=band!==undefined || Boolean(get('minimum').value || get('maximum').value);
  const city=Object.hasOwn(cities,initial.get('city'))?cities[initial.get('city')]:null;
  if(city && (!band || band.province===city[0])){
    get('province').value=city[0];
    get('nearby-city').value=initial.get('city');
    get('nearby-coordinates').value=city[1]+', '+city[2];
    const km=Number(initial.get('km'));
    get('nearby-radius').value=km>=0.1 && km<=1000 ? km : 25;
    applyNearby();
  }
  get('controls').disabled = false;
  get('refinements').disabled = false;
  get('pick-centre').disabled = false;
  await load();
} catch {
  get('message').textContent = 'The extract manifest is unavailable. Reload or follow the official source below.';
}
