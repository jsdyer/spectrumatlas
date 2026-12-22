"""Publish three source-linked readings of the same coordinates used by the map."""
from html import escape
import json
from math import asin, cos, radians, sin, sqrt

BASE = 'https://coolcode.ca/spectrumatlas/'
GUIDE = 'https://ised-isde.canada.ca/site/spectrum-management-system/en/spectrum-management-system-data/text-format-spectrum-licence-site-data-upload'
CITIES = [
    ('langley','BC','Langley',49.1044,-122.6600,'langley',
     'How many dots around Langley are actually towers?',
     'A row can describe one frequency at a location that appears many times. Start with all the coordinates, then choose the purpose-built tower bar. Compare it with poles and rooftops. The circle crosses municipal boundaries and includes parts of both Langleys.',
     'structure=T','Show purpose-built towers'),
    ('halifax','NS','Halifax',44.6488,-63.5752,'halifax',
     'Where does radio equipment go around Halifax?',
     'Compare poles with buildings and towers. Choose Bell, open a location and check the name on the licence. Use the record selector to compare frequencies at that point. A licence holder can rent space on someone else’s structure.',
     'provider=Bell','Inspect Bell filings'),
    ('montreal','QC','Montréal',45.5,-73.57,'qc',
     'Can a building in Montréal be a cell site?',
     'Yes. A carrier can put equipment on a roof or an outside wall. ISED groups both under one code. Choose Vidéotron, then filter the technology to 5G to see which records carry a 5G label. The absence of a labelled record cannot rule out reception.',
     'provider=Vid%C3%A9otron&structure=R','Inspect Vidéotron building records'),
]
TYPES = {'T':'Purpose-built tower','R':'Building exterior or rooftop','P':'Street or utility pole',
         'S':'Water tower or silo','F':'Street furniture','M':'Transportable','O':'Other structure'}


def within(lat, lng, point):
    a, b = point
    h = sin(radians(a-lat)/2)**2 + cos(radians(lat))*cos(radians(a))*sin(radians(b-lng)/2)**2
    return 2*6371.0088*asin(sqrt(min(1,h))) <= 25


def counts(data,lat,lng):
    positions = set()
    by_type = {}
    records = 0
    for row in data['rows']:
        point = tuple(row[:2])
        if not within(lat,lng,point):
            continue
        positions.add(point)
        by_type.setdefault(data['index'][row[13]],set()).add(point)
        records += 1
    return records, len(positions), {k:len(v) for k,v in by_type.items()}


def publish(root,shards,source):
    urls=[BASE]
    for slug,area,name,lat,lng,city,title,story,query,action in CITIES:
        shard=next(x for x in shards if x['kind']=='terrestrial' and x['province']==area)
        records,locations,groups=counts(json.loads((root/shard['file']).read_text()),lat,lng)
        if not locations:
            raise ValueError(f'No locations for {name}')
        url=BASE+'examples/'+slug+'/'
        urls.append(url)
        folder=root/'examples'/slug
        folder.mkdir(parents=True,exist_ok=True)
        bars=''.join(f'<li><span>{escape(TYPES.get(k,k or "Unreported"))}</span><b>{n:,}</b>'
                     f'<meter min="0" max="{locations}" value="{n}" aria-label="Share of coordinates"></meter></li>'
                     for k,n in sorted(groups.items(),key=lambda v:-v[1]))
        more=' '.join(f'<a href="../{item[0]}/">{item[2]}</a>' for item in CITIES if item[0]!=slug)
        (folder/'index.html').write_text(f'''<!doctype html><html lang="en-CA"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · Spectrum Atlas</title><meta name="description" content="{escape(story)}">
<meta name="theme-color" content="#fbf1de">
  <link rel="icon" href="../../spectrum.svg" type="image/svg+xml">
<link rel="canonical" href="{url}"><link rel="stylesheet" href="../../style.css?v=signals">
<link rel="stylesheet" href="../../signal.css"><link rel="stylesheet" href="../../atlas.css">
<script defer src="/assets/tool-metrics.js" referrerpolicy="no-referrer"></script></head>
<body data-no-coolcode-discovery data-tool="spectrumatlas" class="city-story"><header><nav aria-label="Site"><a class="brand" href="../../"><img src="../../spectrum.svg" width="44" height="44" alt="">Spectrum Atlas</a><a href="https://coolcode.ca/spectrum-explorer/?province={area}">Spectrum Explorer</a><a href="/">CoolCode.ca</a></nav></header><main class="story">
<p class="eyebrow" data-coolcode-data-date>{name} · ISED archive {shard["extractDate"]}</p><h1>{title}</h1>
<p>{story}</p><a class="open-local" href="../../?city={city}#map-label">Map {name} →</a><section class="summary panel"><h2>{locations:,} coordinates · {records:,} radio records</h2>
<p>All licence holders and technologies within 25 km of the {name} preset in {area}. Each bar counts coordinates where at least one record lists that structure.</p>
<ul>{bars}</ul><p>One point can have several structure codes. Separate coordinates may also refer to one building. These counts describe filings and cannot establish tower ownership, operation or signal strength.</p>
<div class="actions"><a href="../../?city={city}#compare">Explore all locations</a><a href="../../?city={city}&amp;{query}#compare">{action}</a></div></section>
<p>The centre is {lat}, {lng}. The map groups matching latitude and longitude as filed. Only terrestrial records with usable coordinates in this province enter the count.</p>
<p><a href="{source}">ISED extracts</a> · <a href="{GUIDE}">Site and structure definitions</a></p>
<nav aria-label="Other city examples">{more}</nav></main></body></html>''',encoding='utf-8')
    (root/'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
        ''.join(f'<url><loc>{u}</loc></url>\n' for u in urls)+'</urlset>\n')
