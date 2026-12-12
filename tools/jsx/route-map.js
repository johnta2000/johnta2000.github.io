/* A local SVG route map. No map keys, tiles, or visitor data leave this module. */
(function (root) {
  'use strict';
  function groupRoutes(fares, catalog = []) {
    const routes = new Map();
    for (const fare of fares) {
      const key = `${fare.origin}-${fare.destination}`;
      let route = routes.get(key);
      if (!route) {
        route = { key, origin: fare.origin, destination: fare.destination, originCity: fare.originCity, destinationCity: fare.destinationCity, fares: [], cheapest: fare };
        routes.set(key, route);
      }
      route.fares.push(fare);
      if (fare.priceUsd < route.cheapest.priceUsd || (fare.priceUsd === route.cheapest.priceUsd && fare.departDate < route.cheapest.departDate)) route.cheapest = fare;
    }
    for (const item of catalog) {
      const key = `${item.origin}-${item.destination}`;
      if (!routes.has(key)) routes.set(key, { ...item, key, fares: [], cheapest: null });
      else Object.assign(routes.get(key), item);
    }
    return [...routes.values()].sort((a, b) => routePrice(a) - routePrice(b) || a.originCity.localeCompare(b.originCity) || a.destinationCity.localeCompare(b.destinationCity));
  }
  const colors = ['#237965', '#a66a12', '#bc542e', '#99516f'];
  const routePrice = route => route.cheapest?.priceUsd ?? Infinity;
  const routeColor = route => route.cheapest ? colors[band(routePrice(route))] : route.serviceStart ? '#2469a5' : '#9aa4ad';
  const band = price => price < 200 ? 0 : price < 300 ? 1 : price < 500 ? 2 : 3;
  const mercator = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
  function project(lon, lat) { return [40 + (lon + 127) / 62 * 920, 32 + (mercator(50) - mercator(lat)) / (mercator(50) - mercator(21)) * 510]; }
  function create({ geography, onChooseRoute, onViewportChange, makeBookingLink, makeRouteReferralOffer }) {
    const $ = id => document.getElementById(id);
    const svg = $('flight-map');
    const ns = 'http://www.w3.org/2000/svg';
    const money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
    const fmt = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', weekday: 'short' });
    const createSvg = (tag, attrs = {}) => { const node = document.createElementNS(ns, tag); for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value); return node; };
    const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
    let routes = [], focus = '', destination = '', selected = '', box = { x: 0, y: 0, w: 1000, h: 600 };
    let cities = new Map(), lastSignature = null, drag = null;
    let filtered = false, matches = new Map(), catalogQuery = {};
    const serviceDate = route => new Date(route.serviceStart + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const serviceLabel = route => `${route.serviceStart > new Date().toLocaleDateString('en-CA') ? 'Starts' : 'Service from'} ${serviceDate(route)}`;
    function isAnnouncedMatch(route) {
      if (!route.serviceStart || matches.has(route.key)) return false;
      if (catalogQuery.origin && route.origin !== catalogQuery.origin || catalogQuery.destination && route.destination !== catalogQuery.destination) return false;
      if (catalogQuery.budget || catalogQuery.minPrice || catalogQuery.weekend) return false;
      if (catalogQuery.before && route.serviceStart > catalogQuery.before || catalogQuery.after && catalogQuery.before && catalogQuery.after > catalogQuery.before) return false;
      const words = (catalogQuery.search || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      return words.every(word => `${route.originCity} ${route.origin} ${route.destinationCity} ${route.destination} Hanscom`.toLowerCase().includes(word));
    }
    const displayRoute = route => matches.has(route.key) ? { ...route, ...matches.get(route.key) } : { ...route, fares: [], cheapest: null };
    const isMatch = route => matches.has(route.key);
    const title = createSvg('title'); title.textContent = 'JSX route map: select an airport or route to explore sampled fares.'; svg.append(title);
    const land = createSvg('g', { 'aria-hidden': 'true' });
    const lines = createSvg('g', { class: 'map-lines' });
    const points = createSvg('g', { class: 'map-points' });
    const labels = createSvg('g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    svg.append(land, lines, points, labels);
    function pathFor(geometry) {
      const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
      return polygons.map(poly => poly.map(ring => ring.map(([lon, lat], i) => `${i ? 'L' : 'M'}${project(lon, lat).map(n => n.toFixed(2)).join(',')}`).join('') + 'Z').join('')).join('');
    }
    geography.countries.forEach(country => land.append(createSvg('path', { d: pathFor(country.geometry), class: 'map-land' })));
    geography.states.forEach(state => land.append(createSvg('path', { d: pathFor(state), class: 'map-state' })));
    [['UNITED STATES', -101, 44], ['MEXICO', -103, 24.3]].forEach(([name, lon, lat]) => { const [x, y] = project(lon, lat); const text = createSvg('text', { x, y, class: 'map-country-label', 'text-anchor': 'middle' }); text.textContent = name; land.append(text); });
    function visibleRoutes() { return routes.filter(route => matches.has(route.key) || isAnnouncedMatch(route)).map(displayRoute).sort((a, b) => Number(!!b.serviceStart && !b.cheapest) - Number(!!a.serviceStart && !a.cheapest) || routePrice(a) - routePrice(b) || (a.serviceStart || '').localeCompare(b.serviceStart || '')); }
    function coordinate(code) { const port = geography.airports[code]; return port && project(port.lon, port.lat); }
    // The map and fare table share the same filter values. Airport dots, labels
    // and pickers all follow the same departure -> destination sequence.
    const from = $('map-from'), to = $('map-to');
    const fromPicker = SearchableSelect.enhance(from, {focusSearchOnOpen:false}), toPicker = SearchableSelect.enhance(to, {focusSearchOnOpen:false});
    for (const field of [from, to]) {
      $(field.id + '-panel').querySelector('input').placeholder = 'City or airport code';
    }
    const connected = (a, b) => routes.some(r => r.origin === a && r.destination === b);
    function chooseAirports(origin, arrival) {
      window.SiteAnalytics?.capture(origin && arrival ? 'jsx_map_route_selected' : 'jsx_map_airport_selected', { placement: 'route_map' });
      onChooseRoute(origin, arrival);
    }
    function chooseAirport(code) {
      if (focus && !destination && connected(focus, code)) return chooseAirports(focus, code);
      if (!focus && destination && connected(code, destination)) return chooseAirports(code, destination);
      chooseAirports(code, '');
    }
    function syncAirports() {
      const airports = [...cities].sort((a,b) => a[1].localeCompare(b[1]));
      for (const [field, picker, value] of [[from, fromPicker, focus], [to, toPicker, destination]]) {
        const options = airports.filter(([code]) => field === from || !focus || code === value || connected(focus, code));
        field.replaceChildren(new Option('Any airport', ''), ...options.map(([code, city]) => new Option(code + ' · ' + city, code)));
        field.value = value;
        picker.sync();
        // Narrow triggers put the code beside the field name, leaving the city its own line.
        const label = field.parentNode.querySelector('label'), trigger = $(field.id + '-trigger');
        if (value) {
          label.dataset.code = value;
          trigger.dataset.city = cities.get(value);
        } else {
          delete label.dataset.code;
          delete trigger.dataset.city;
        }
      }
      $('map-swap').disabled = (!focus && !destination) || !!(focus && destination && !connected(destination, focus));
    }
    function chooseNearby(codes) {
      // Use the regular searchable picker for overlapping points. Restore its
      // full set of airports on dismissal, including Escape and outside taps.
      const field = focus && !destination ? to : from;
      const trigger = $(field.id + '-trigger');
      field.replaceChildren(...codes.map(code => {
        const fare = [...matches.values()].find(r => (field === to ? r.destination : r.origin) === code);
        const suffix = fare ? ' · ' + money(routePrice(fare)) : '';
        return new Option(code + ' · ' + cities.get(code) + suffix, code);
      }));
      field.selectedIndex = -1;
      trigger.click();
      const observer = new MutationObserver(() => {
        if (trigger.getAttribute('aria-expanded') !== 'false') return;
        observer.disconnect();
        if (trigger.isConnected) syncAirports();
      });
      observer.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
    }
    from.addEventListener('change', () => chooseAirports(from.value, !from.value || connected(from.value, destination) ? destination : ''));
    to.addEventListener('change', () => chooseAirports(focus, to.value));
    $('map-swap').addEventListener('click', () => chooseAirports(destination, focus));
    $('map-back').addEventListener('click', () => {
      chooseAirports(focus, '');
      $('map-to-trigger').focus({preventScroll:true});
    });

    const minWidth = 100;
    const clamp = (n, lower, upper) => Math.max(lower, Math.min(upper, n));
    function setBox(next) {
      const w = clamp(Math.round(next.w), minWidth, 1000), h = w * 3 / 5;
      const scaleChanged = w !== box.w;
      box = { x: clamp(Math.round(next.x), 0, 1000 - w), y: clamp(Math.round(next.y), 0, 600 - h), w, h };
      svg.setAttribute('viewBox', [box.x, box.y, w, h].join(' '));
      if (!scaleChanged && drag) return;
      svg.classList.toggle('is-zoomed', w < 1000);
      $('map-hint').textContent = selected ? (w < 1000 ? 'Drag to move the map.' : 'Zoom in to explore the route.') :
        focus ? 'Pick a destination from ' + focus + '.' :
        destination ? 'Pick a flight to ' + destination + '.' : 'Tap a number for nearby airports.';
      $('map-zoom-out').disabled = w >= 1000;
      $('map-zoom-in').disabled = w <= minWidth;
    }
    function fitSelection(viewport) {
      const saved = viewport?.split(',').map(Number);
      if (saved?.length === 3 && saved.every(Number.isFinite) && saved[2] >= minWidth && saved[2] <= 1000) {
        return setBox({ x:saved[0], y:saved[1], w:saved[2] });
      }
      const selectedCodes = [focus, destination].filter(Boolean);
      if (!selectedCodes.length) return setBox({x:0, y:0, w:1000});
      const endpoints = selectedCodes.length === 2 ? selectedCodes :
        routes.filter(r => focus ? r.origin === focus : r.destination === destination).flatMap(r => [r.origin, r.destination]);
      const coords = endpoints.map(coordinate).filter(Boolean);
      if (!coords.length) return setBox({x:0, y:0, w:1000});
      const xs = coords.map(p => p[0]), ys = coords.map(p => p[1]);
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
      const w = Math.min(1000, Math.max(selected ? 215 : 340, (right-left)*1.45, (bottom-top)*2.55));
      setBox({x:(left+right-w)/2, y:(top+bottom-w*.6)/2, w});
    }
    function commitView() {
      drawGraph();
      lastSignature = null;
      onViewportChange([box.x, box.y, box.w].join(','));
    }
    function zoom(factor, anchor) {
      const w = clamp(box.w * factor, minWidth, 1000);
      const [x, y] = anchor || [0.5, 0.5];
      setBox({ x: box.x + x * (box.w - w), y: box.y + y * (box.w - w)*.6, w });
      commitView();
    }
    function graphButton(node, label, callback) {
      node.setAttribute('role', 'button'); node.setAttribute('tabindex', '0'); node.setAttribute('aria-label', label);
      node.addEventListener('click', callback);
      node.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault(); callback();
        if (document.activeElement?.closest('.search-select-panel')) return;
        const replacement = [...svg.querySelectorAll('[role=button]')].find(item => item.getAttribute('aria-label') === label);
        (replacement || $(selected ? 'map-back' : 'map-to-trigger')).focus({ preventScroll: true });
      });
      const tip = createSvg('title'); tip.textContent = label; node.append(tip);
    }
    function drawGraph() {
      lines.replaceChildren(); points.replaceChildren(); labels.replaceChildren();
      const visible = routes.map(displayRoute);
      const highlighting = filtered || !!focus || !!destination;
      const relevant = route => isMatch(route) || isAnnouncedMatch(route);
      const corridorPriority = r => Number(r.key === selected)*16 + Number(isMatch(r))*8 + Number(r.origin === focus)*4 + Number(r.destination === destination)*2 + Number(isAnnouncedMatch(r));
      const corridors = new Map(), ports = new Map();
      for (const route of visible) {
        const key = [route.origin, route.destination].sort().join('-');
        const old = corridors.get(key);
        if (!old || corridorPriority(route) > corridorPriority(old) || (corridorPriority(route) === corridorPriority(old) && routePrice(route) < routePrice(old))) corridors.set(key, route);
        // With no departure selected, a price badge advertises an outbound fare.
        // Once a departure is chosen, each destination shows its own fare.
        for (const code of [route.origin, route.destination]) {
          const current = ports.get(code);
          const priority = r => Number(focus ? r.origin === focus : r.origin === code)*8 + Number(r.key === selected)*4 + Number(isMatch(r))*2 + Number(isAnnouncedMatch(r));
          if (!current || priority(route) > priority(current) || (priority(route) === priority(current) && routePrice(route) < routePrice(current))) ports.set(code, route);
        }
      }
      const scale = box.w / (svg.clientWidth || 700);
      const compact = svg.clientWidth && svg.clientWidth < 520;
      // Paint background paths first so a faint crossing never steals a click.
      for (const route of [...corridors.values()].sort((a,b) => corridorPriority(a)-corridorPriority(b))) {
        const a = coordinate(route.origin), b = coordinate(route.destination); if (!a || !b) continue;
        const dx = b[0] - a[0], dy = b[1] - a[1], direction = route.origin < route.destination ? 1 : -1;
        const bend = Math.min(.14, 55 / (Math.hypot(dx, dy) || 1)) * direction;
        const d = `M${a.join(',')}Q${(a[0] + b[0]) / 2 - dy * bend},${(a[1] + b[1]) / 2 + dx * bend} ${b.join(',')}`;
        const active = route.key === selected;
        const lit = highlighting && relevant(route);
        const muted = !active && ((highlighting && !lit) || selected);
        const group = createSvg('g', { class: `map-connection${active ? ' is-selected' : ''}${lit ? ' is-matching' : ''}${muted ? ' is-muted' : ''}`, 'data-route': route.key });
        group.append(createSvg('path', { d, class: 'map-route-hit', 'vector-effect': 'non-scaling-stroke' }), createSvg('path', { d, class: 'map-route-line', stroke: routeColor(route), 'stroke-dasharray': route.cheapest ? 'none' : route.serviceStart ? '8 4' : '4 4', 'vector-effect': 'non-scaling-stroke' }));
        graphButton(group, `${route.originCity} (${route.origin}) → ${route.destinationCity} (${route.destination}), ${route.cheapest ? `from ${money(routePrice(route))}` : route.serviceStart ? serviceLabel(route) : 'no fares match the current filters'}. Explore route.`, () => selectRoute(route.key));
        if (muted) group.setAttribute('tabindex','-1');
        lines.append(group);
      }

      // Cluster in screen pixels, preserving the real coordinates for all paths.
      // Selected endpoints always get their own marker, even in crowded cities.
      const markers = [];
      for (const [code, route] of ports) {
        const p = coordinate(code);
        if (!p) continue;
        const x = (p[0] - box.x)/scale, y = (p[1] - box.y)/scale;
        const pinned = code === focus || code === destination;
        const available = !selected && (focus ? connected(focus, code) : !destination || connected(code, destination));
        const matching = relevant(route) && (focus ? route.origin === focus : route.origin === code);
        const inView = x >= 0 && x <= box.w / scale && y >= 0 && y <= box.h / scale;
        if (!inView || (!pinned && !available)) continue;
        markers.push({ code, route, x, y, pinned, matching });
      }
      markers.sort((a,b) => b.pinned-a.pinned || b.matching-a.matching || routePrice(a.route)-routePrice(b.route) || a.code.localeCompare(b.code));
      const clusters = [];
      for (const marker of markers) {
        const near = !marker.pinned && clusters.find(c => !c.pinned && Math.hypot(c.x-marker.x,c.y-marker.y) < (compact ? 20 : 23));
        if (near) near.codes.push(marker.code);
        else clusters.push({...marker, codes:[marker.code]});
      }
      const rects = clusters.map(({x,y,codes}) => {
        const r = codes.length > 1 ? 11 : 7;
        return {x:x-r,y:y-r,w:2*r,h:2*r};
      });
      const width = box.w/scale, height = box.h/scale;
      const px = x => box.x + x*scale, py = y => box.y + y*scale;
      for (const {code, route, x, y, codes, pinned, matching} of clusters) {
        const group = createSvg('g', { class: 'map-airport', 'data-code': code, 'data-codes': codes.join(' '), 'aria-pressed': String(pinned) });
        points.append(group);
        const multiple = codes.length > 1;
        const price = matching && route.cheapest && !pinned ? money(routePrice(route)) : '';
        const description = multiple ? 'Choose an airport near ' + cities.get(code) + ': ' + codes.join(', ') :
          cities.get(code) + ' (' + code + ')' + (price ? ', from ' + price : '');
        const color = pinned ? '#342019' : matching ? routeColor(route) : '#9aa4ad';
        const center = {cx:px(x),cy:py(y)};
        group.classList.toggle('is-selected', pinned);
        group.append(createSvg('circle',{...center,r:16*scale,class:'map-airport-hit'}));
        group.append(createSvg('circle',{...center,r:(multiple ? 10.5 : pinned ? 7 : 5)*scale,fill:multiple?'#3c4b58':color,stroke:'white','stroke-width':2*scale}));
        if (multiple) {
          const count = createSvg('text', {x:px(x),y:py(y),'dominant-baseline':'central','text-anchor':'middle',fill:'#fff','font-size':12*scale,'font-weight':800});
          count.textContent = codes.length; group.append(count);
        }
        graphButton(group, description, () => multiple ? chooseNearby(codes) : chooseAirport(code));

        if (!pinned && !matching && (compact || highlighting)) continue;
        const text = code + (price ? ' ' + price : '');
        const w = Math.ceil(text.length * 7 + 12), h = compact ? 28 : 26, gap = multiple ? 15 : 11;
        const candidates = [
          [x+gap, y-h/2], [x-w-gap, y-h/2], [x-w/2, y-h-gap], [x-w/2, y+gap],
          [x+gap, y-h-gap], [x-w-gap, y+gap], [x-w-gap, y-h-gap], [x+gap, y+gap],
          [clamp(x-w/2,4,width-w-4), y-h-gap-15], [clamp(x-w/2,4,width-w-4), y+gap+15]
        ];
        const spot = candidates.find(([u,v]) => u >= 3 && v >= 3 && u+w <= width-3 && v+h <= height-3 &&
          !rects.some(r => u < r.x+r.w+2 && u+w+2 > r.x && v < r.y+r.h+2 && v+h+2 > r.y));
        if (!spot) continue;
        const [u,v] = spot;
        rects.push({x:u,y:v,w,h});
        const endX = clamp(x,u+5,u+w-5), endY = clamp(y,v+5,v+h-5);
        const distance = Math.hypot(x-endX, y-endY);
        const start = (multiple ? 11 : 7) / distance;
        labels.append(createSvg('line', {x1:px(x+(endX-x)*start),y1:py(y+(endY-y)*start),x2:px(endX),y2:py(endY),stroke:'#b0a99f','stroke-width':scale}));
        const label = createSvg('g', { 'pointer-events': 'all', class: 'map-airport-label', 'data-code': code });
        label.addEventListener('click', () => chooseAirport(code));
        label.append(createSvg('rect', {x:px(u), y:py(v), width:w*scale, height:h*scale, rx:8*scale, fill:pinned ? '#342019' : '#fff', stroke:pinned ? '#342019' : '#d8dfe1', 'stroke-width':scale}));
        const t = createSvg('text', {x:px(u+w/2),y:py(v+h/2),'dominant-baseline':'central','text-anchor':'middle',fill:pinned ? '#fff' : '#342019','font-size':12*scale,'font-weight':750});
        t.textContent = text;
        label.append(t); labels.append(label);
      }
    }
    function renderDetail() {
      const panel = $('map-detail'), route = routes.map(displayRoute).find(r => r.key === selected); panel.replaceChildren(); panel.hidden = !route;
      if (!route) return;
      const f = route.cheapest;
      panel.append(el('h4', '', `${route.originCity} → ${route.destinationCity}`), el('p', 'map-detail-codes', `${route.origin} → ${route.destination}`));
      if (!f) {
        if (route.serviceStart) {
          panel.append(el('p', 'map-announced', serviceLabel(route)), el('p', 'map-detail-dates', `${route.serviceType} service. Boston flights use Hanscom Field (BED) in Bedford. This route has no fare samples in the saved snapshot; check dates and prices on JSX.`));
        } else panel.append(el('p', 'map-detail-dates', 'No fares on this route match the current filters. Your date, budget, and trip settings have been kept. Adjust the filters above, or check current availability on JSX.'));
        const link = el('a', 'book', 'Check route on JSX ↗');
        const booking = new URLSearchParams({ o: route.bookingOrigin || route.origin, d: route.bookingDestination || route.destination });
        if (route.serviceStart) booking.set('dd', route.serviceStart);
        link.href = `https://www.jsx.com/home/search?${booking}`;
        link.dataset.analyticsControl = 'map_check_route'; link.dataset.analyticsPlacement = 'route_map';
        link.target = '_blank'; link.rel = 'noopener noreferrer'; panel.append(link);
        return;
      }
      const price = el('p', 'map-detail-price', money(f.priceUsd)); price.append(el('span', '', f.tripType === 'round_trip' ? ' round-trip total' : ' one-way')); panel.append(price);
      panel.append(el('p', 'map-detail-dates', fmt(f.departDate) + (f.returnDate ? ` · Return ${fmt(f.returnDate)}` : '')));
      const seen = new Date(f.seenOn + 'T12:00:00').toLocaleDateString('en-US', { month:'short', day:'numeric' });
      panel.append(el('p', 'map-detail-samples', `Lowest of ${route.fares.length} matching ${route.fares.length === 1 ? 'fare' : 'fares'} · Seen ${seen}`));
      const actions = el('div', 'map-detail-actions'), view = el('button', '', 'See fares in table ↑'); view.type = 'button'; view.dataset.analyticsControl = 'map_view_fares'; view.dataset.analyticsPlacement = 'route_map';
      view.addEventListener('click', () => {
        location.hash = 'fare-toolbar';
        $('origin-trigger').focus({ preventScroll: true });
      });
      actions.append(view, makeBookingLink(f, 'route_map')); panel.append(actions);
      if (makeRouteReferralOffer) panel.append(makeRouteReferralOffer());
    }
    function renderList() {
      const visible = visibleRoutes();
      $('map-list-title').textContent = selected ? 'Selected route' : focus ? 'From ' + cities.get(focus) : destination ? 'To ' + cities.get(destination) : visible.some(route => route.serviceStart && !route.cheapest) ? 'Fares & announced routes' : 'Matching routes';
      $('map-routes').hidden = !!selected;
      $('map-routes').scrollTop = 0;
      $('map-back').hidden = !selected;
      $('map-back').textContent = '← All from ' + focus;
      $('map-announced-key').hidden = !visible.some(route => route.serviceStart && !route.cheapest);
      $('map-clear').hidden = !focus && !destination;
      $('map-routes').replaceChildren(...visible.map(route => {
        const button = el('button', `map-route-option${filtered && isMatch(route) ? ' is-matching' : ''}`); button.type = 'button'; button.dataset.route = route.key;
        button.setAttribute('aria-pressed', String(selected === route.key));
        const copy = el('span', 'map-route-copy'); copy.append(el('strong', '', `${route.origin} → ${route.destination}`), el('span', '', `${route.originCity} → ${route.destinationCity}`));
        const price = el('span', 'map-route-price', route.cheapest ? `From ${money(routePrice(route))}` : route.serviceStart ? serviceLabel(route) : 'No matching fare'); price.style.color = routeColor(route);
        button.append(copy, price); button.addEventListener('click', () => {
          selectRoute(route.key);
          $('map-detail').querySelector('button,a')?.focus({ preventScroll: true });
        }); return button;
      }));
      if (!visible.length) $('map-routes').append(el('p', 'map-no-routes', 'No fares match these filters. Try a different airport or edit your fare filters.'));
      const fareCount = visible.reduce((count, route) => count + route.fares.length, 0);
      const selection = [focus, destination].filter(Boolean).join(' → ');
      const announcedCount = visible.filter(route => route.serviceStart && !route.cheapest).length;
      const announcedSummary = `${announcedCount} announced ${announcedCount === 1 ? 'route' : 'routes'}`;
      const fareSummary = `${fareCount.toLocaleString()} ${fareCount === 1 ? 'fare' : 'fares'} · ${visible.length - announcedCount} ${visible.length - announcedCount === 1 ? 'route matches' : 'routes match'}`;
      $('map-summary').textContent = `${announcedCount && announcedCount === visible.length ? announcedSummary : fareSummary + (announcedCount ? ` · ${announcedSummary}` : '')}${selection ? ` · ${selection}` : ''}`;
      $('map-empty').hidden = routes.length > 0;
    }
    function selectRoute(key) {
      const route = routes.find(r => r.key === key);
      if (route) chooseAirports(route.origin, route.destination);
    }
    $('map-clear').addEventListener('click', () => {
      onChooseRoute('', '');
      $('map-from-trigger').focus({preventScroll:true});
    });
    $('map-zoom-in').addEventListener('click', () => zoom(.7));
    $('map-zoom-out').addEventListener('click', () => zoom(1/.7));
    $('map-fit').addEventListener('click', () => { setBox({ x:0, y:0, w:1000 }); commitView(); });
    svg.addEventListener('wheel', event => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      zoom(Math.exp(clamp(event.deltaY, -80, 80)*.005), [(event.clientX-rect.left)/rect.width, (event.clientY-rect.top)/rect.height]);
    }, { passive:false });

    // Only capture a drag after intentional movement. While moving, change just
    // the SVG camera, then recompute labels and save the view once on release.
    let moved = false;
    function touchPair() {
      const [a,b] = drag.touches.values();
      const rect = svg.getBoundingClientRect();
      return {x:(a.x+b.x)/2-rect.left, y:(a.y+b.y)/2-rect.top, distance:Math.max(1, Math.hypot(a.x-b.x,a.y-b.y))};
    }
    svg.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      const point = {x:event.clientX, y:event.clientY};
      if (event.isPrimary) {
        moved = false;
        if (box.w === 1000 && event.pointerType !== 'touch') return;
        drag = { ...point, box, touches:new Map([[event.pointerId, point]]) };
      } else if (drag && drag.touches.size === 1 && event.pointerType === 'touch') {
        drag.touches.set(event.pointerId, point);
        drag.box = box;
        drag.pinch = touchPair();
        moved = true;
        for (const id of drag.touches.keys()) svg.setPointerCapture(id);
      }
    });
    svg.addEventListener('pointermove', event => {
      if (!drag?.touches.has(event.pointerId)) return;
      drag.touches.set(event.pointerId, {x:event.clientX, y:event.clientY});
      if (drag.pinch) {
        const start = drag.pinch, now = touchPair();
        const w = clamp(drag.box.w * start.distance / now.distance, minWidth, 1000);
        const x = drag.box.x + (start.x*drag.box.w - now.x*w) / svg.clientWidth;
        const y = drag.box.y + (start.y*drag.box.w - now.y*w) / svg.clientWidth;
        setBox({x,y,w});
        return;
      }
      if (drag.box.w === 1000) return;
      const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
      if (!moved) {
        if (Math.hypot(dx, dy) < 6) return;
        moved = true;
        svg.setPointerCapture(event.pointerId);
        svg.classList.add('is-dragging');
      }
      const scale = drag.box.w/svg.clientWidth;
      setBox({x:drag.box.x-dx*scale, y:drag.box.y-dy*scale, w:drag.box.w});
    });
    function stopDrag(event) {
      if (!drag?.touches.has(event.pointerId)) return;
      if (event.type === 'lostpointercapture' && event.target !== svg) return;
      drag = null;
      svg.classList.remove('is-dragging');
      if (moved) commitView();
    }
    for (const event of ['pointerup','pointercancel','lostpointercapture']) svg.addEventListener(event, stopDrag);
    svg.addEventListener('click', event => {
      if (moved && event.detail) { event.preventDefault(); event.stopPropagation(); }
    }, true);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(drawGraph).observe(svg);
    return {
      hasAnnouncedRoutes() { return visibleRoutes().some(route => route.serviceStart && !route.cheapest); },
      update(fares, options = {}) {
        const nextMatches = options.matches || [];
        catalogQuery = options.catalogQuery || {};
        const signature = (options.viewport || '') + ':' + JSON.stringify(catalogQuery) + ':' + `${options.origin || ''}:${options.destination || ''}:` + String(!!options.filtered) + ':' + nextMatches.map(f => `${f.origin}-${f.destination}-${f.departDate}-${f.returnDate}-${f.priceUsd}-${f.tripType}`).sort().join('|') + ':' + fares.map(f => `${f.origin}-${f.destination}-${f.departDate}-${f.returnDate}-${f.priceUsd}-${f.tripType}`).sort().join('|');
        if (signature === lastSignature) return;
        lastSignature = signature;
        focus = options.origin || ''; destination = options.destination || '';
        selected = focus && destination ? `${focus}-${destination}` : '';
        filtered = !!options.filtered; matches = new Map(groupRoutes(nextMatches).map(route => [route.key, route]));
        routes = groupRoutes(fares, geography.routes); cities = new Map(fares.flatMap(f => [[f.origin, f.originCity], [f.destination, f.destinationCity]]));
        // Preserve airport choices even when a table filter yields no fares there.
        const allCities = new Map(geography.routes.flatMap(f => [[f.origin, f.originCity], [f.destination, f.destinationCity]]));
        cities = new Map([...allCities, ...cities]);
        if (!routes.some(r => r.key === selected)) selected = '';
        $('map-date').textContent = `Fares updated ${fmt(window.JSX_FARES.asOf)}.`;
        syncAirports();
        fitSelection(options.viewport);
        drawGraph(); renderDetail(); renderList();
      }
    };
  }
  const api = { groupRoutes, project, band, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JSXRouteMap = api;
})(typeof window !== 'undefined' ? window : globalThis);
