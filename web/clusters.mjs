import {field, recordAt} from './transfers.mjs';
const diameter = count => count === 1 ? 12 : count < 10 ? 30 : count < 100 ? 34 :
  count < 1000 ? 40 : count < 10000 ? 48 : 56;

// Average projected positions by coordinate, irrespective of how many filings
// share that coordinate. Retain the full geographic extent for zooming.
function combine(group, other) {
  const weight = other.count / (group.count + other.count);
  group.x += (other.x - group.x) * weight;
  group.y += (other.y - group.y) * weight;
  group.count += other.count;
  group.south = Math.min(group.south, other.south);
  group.north = Math.max(group.north, other.north);
  group.west = Math.min(group.west, other.west);
  group.east = Math.max(group.east, other.east);
}

export function groupLocations({positions, rows, bounds, project, zoom}) {
  const {south, north, west, east} = bounds;
  const visible = [];
  for (const ids of positions) {
    const lat = field(rows,ids[0],0), lng = field(rows,ids[0],1);
    if (lat >= south && lat <= north && lng >= west && lng <= east) visible.push(ids);
  }
  if (visible.length <= 24 || zoom >= 16) {
    return visible.map(ids => ({count: 1, ids}));
  }

  // World pixels keep bin boundaries fixed while the user pans. Only occupied
  // cells in the viewport participate in the marker collision pass below.
  const step = visible.length > 120 ? 56 : 38;
  const cells = new Map();
  for (const ids of visible) {
    const lat = field(rows,ids[0],0), lng = field(rows,ids[0],1);
    const {x, y} = project([lat, lng]);
    const key = Math.floor(x / step) + ',' + Math.floor(y / step);
    const point = {x, y, count: 1, ids, south: lat, north: lat, west: lng, east: lng};
    if (cells.has(key)) combine(cells.get(key), point);
    else cells.set(key, point);
  }
  const markers = [];
  for (const group of cells.values()) {
    // Coordinates on opposite sides of a cell edge can be almost identical.
    // Check again after a merge because both the centre and size may change.
    let i = 0;
    while (i < markers.length) {
      const other = markers[i];
      const gap = (diameter(group.count) + diameter(other.count)) / 2 + 4;
      if ((group.x - other.x) ** 2 + (group.y - other.y) ** 2 < gap ** 2) {
        combine(group, other);
        markers.splice(i, 1);
        i = 0;
      } else i++;
    }
    markers.push(group);
  }
  return markers;
}

function caption(text) {
  const node = document.createElement('span');
  node.textContent = text;
  return node;
}

export function drawLocations({L, map, points, positions, rows, number, label, company, summary,
  picking, pickAt, show, get}) {
  points.clearLayers();
  const view = map.getBounds();
  const bounds = {south: view.getSouth(), north: view.getNorth(), west: view.getWest(), east: view.getEast()};
  const groups = groupLocations({
    positions, rows, bounds, zoom: map.getZoom(), project: coord => map.project(coord),
  });
  let visible = 0;
  for (const group of groups) {
    visible += group.count;
    if (group.count === 1) {
      const {ids} = group, id = ids[0], row = recordAt(rows,id);
      const point = L.circleMarker([row[0], row[1]], {
        color: '#005a58', weight: 2, fillColor: '#8df0cd', fillOpacity: 1, radius: 5,
        bubblingMouseEvents: false,
      });
      point.on('click', event => {
        if (picking()) pickAt(event.latlng);
        else { show(id); get('detail').focus(); }
      });
      point.bindTooltip(caption([label(row), company(row), summary(row),
        ids.length === 1 ? '1 matching record' : 'First of ' + number(ids.length) + ' matching records'
      ].join(' · '))).addTo(points);
      continue;
    }
    const size = diameter(group.count);
    const count = number(group.count);
    const centre = map.unproject([group.x, group.y]);
    const icon = L.divIcon({className: 'site-cluster', html: caption(count), iconSize: [size, size]});
    const marker = L.marker(centre, {icon, bubblingMouseEvents: false, autoPanOnFocus: false, riseOnHover: true});
    const text = 'Zoom to ' + count + ' locations';
    marker.bindTooltip(caption(text), {direction: 'top', offset: [0, -size / 2]}).addTo(points);
    marker.getElement().setAttribute('aria-label', text);
    const activate = () => {
      if (picking()) return pickAt(centre);
      map.fitBounds([[group.south, group.west], [group.north, group.east]], {
        padding: [30, 30], maxZoom: 17, animate: false,
      });
    };
    marker.on('click', activate);
    marker.on('keydown', ({originalEvent}) => {
      if (originalEvent.key !== 'Enter' && originalEvent.key !== ' ') return;
      originalEvent.preventDefault();
      map.getContainer().focus({preventScroll: true});
      activate();
    });
  }
  const countText = number(visible) + (visible === 1 ? ' location in view' : ' locations in view');
  get('map-count').textContent = countText + (visible > groups.length ? ' · Select a number to zoom' : '');
}
