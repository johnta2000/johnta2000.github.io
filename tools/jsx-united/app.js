(() => {
  'use strict';
  const data = window.JSX_FARES;
  const track = (name, properties = {}) => window.SiteAnalytics?.capture(name, { ...properties, referral_variant: 'united_annual_credit_v1' });
  const $ = id => document.getElementById(id);
  const ids = ['search', 'trip', 'origin', 'destination', 'min-price', 'budget', 'after', 'before', 'weekend', 'sort', 'per-page'];
  const controls = Object.fromEntries(ids.map(id => [id, $(id)]));
  const defaults = { trip: 'one_way', sort: 'price', 'per-page': '100' };
  const airports = new Map();
  [...(window.JSX_MAP_DATA?.routes || []), ...data.fares].forEach(f => { airports.set(f.origin, f.originCity); airports.set(f.destination, f.destinationCity); });
  ['origin', 'destination'].forEach(id => {
    controls[id].add(new Option('Any airport', ''));
    [...airports].sort((a,b) => a[1].localeCompare(b[1])).forEach(([code, city]) => controls[id].add(new Option(`${city} (${code})`, code)));
  });
  const pickers = Object.fromEntries(['trip', 'origin', 'destination', 'sort', 'per-page'].map(id => [id, SearchableSelect.enhance(controls[id])]));
  let page = 1, pages = 1;
  const date = value => new Date(`${value}T12:00:00`);
  const fmt = value => `${date(value).toLocaleDateString('en-US', {month:'short',day:'numeric',year:'numeric'})} (${date(value).toLocaleDateString('en-US', {weekday:'short'})})`;
  const money = value => new Intl.NumberFormat('en-US', {style:'currency',currency:'USD',maximumFractionDigits:0}).format(value);
  function earliestDeparture() {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + 14);
    const month = String(cutoff.getMonth() + 1).padStart(2, '0');
    const day = String(cutoff.getDate()).padStart(2, '0');
    return `${cutoff.getFullYear()}-${month}-${day}`;
  }
  function icon(name) { const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('class','icon'); svg.setAttribute('aria-hidden','true'); const use=document.createElementNS('http://www.w3.org/2000/svg','use'); use.setAttribute('href', `#i-${name}`); svg.append(use); return svg; }
  function restore() {
    const params = new URLSearchParams(location.search);
    ids.forEach(id => {
      const field=controls[id], value=params.get(id) ?? defaults[id] ?? '';
      if (id==='weekend') field.checked=value==='1';
      else if (field.tagName!=='SELECT' || [...field.options].some(o=>o.value===value)) field.value=value;
    });
    Object.values(pickers).forEach(p=>p.sync());
    page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
    document.querySelectorAll('[data-guide]').forEach(detail => { detail.open = detail.dataset.guide === params.get('guide'); });
    $('fare-notes').open = params.get('notes') === '1';
    if (params.has('guide')) setGuideHidden(false);
  }
  function viewParams() {
    const params=new URLSearchParams();
    ids.forEach(id => { const value=id==='weekend' ? (controls[id].checked?'1':'') : controls[id].value; if(value && value!==defaults[id]) params.set(id,value); });
    if (page > 1) params.set('page', String(page));
    const guide = document.querySelector('[data-guide][open]');
    if (guide) params.set('guide', guide.dataset.guide);
    if ($('fare-notes').open) params.set('notes', '1');
    return params;
  }
  function save(mode = 'push', hash = location.hash) {
    const params = viewParams();
    const next = location.pathname+(params.size?`?${params}`:'')+hash;
    try { if (next !== location.pathname+location.search+location.hash) history[mode === 'replace' ? 'replaceState' : 'pushState'](null,'',next); } catch { /* Opening the HTML directly can restrict history updates. */ }
  }
  function cell(text, className) { const td=document.createElement('td'); if(text) td.textContent=text; if(className) td.className=className; return td; }
  const accountDialog = $('account-dialog');
  const promptStorageKey = 'jsx-united-account-prompt-seen-v1';
  const creditStorageKey = 'jsx-united-credit-offers-hidden-v1';
  let creditOffersHidden = false;
  try { creditOffersHidden = localStorage.getItem(creditStorageKey) === '1'; } catch { /* Dismissals still work for this visit. */ }
  let accountPromptSeen = false;
  try { accountPromptSeen = localStorage.getItem(promptStorageKey) === '1'; } catch { /* The prompt still works when browser storage is unavailable. */ }
  function askAboutAccount(event) {
    const placement = event.currentTarget.dataset.analyticsPlacement;
    track('jsx_booking_clicked', { placement });
    if (creditOffersHidden || accountPromptSeen || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      track('jsx_booking_opened', { placement }); return;
    }
    event.preventDefault();
    $('account-continue').href = event.currentTarget.href;
    track('jsx_account_prompt_shown', { placement });
    accountDialog.showModal();
    accountPromptSeen = true;
    document.querySelectorAll('.book[aria-haspopup]').forEach(link => link.removeAttribute('aria-haspopup'));
    try { localStorage.setItem(promptStorageKey, '1'); } catch { /* Remember for this page visit even if storage is blocked. */ }
  }
  const closeAccountPrompt = () => { track('jsx_account_prompt_closed', { placement: 'account_dialog' }); accountDialog.close(); };
  $('account-close').addEventListener('click', closeAccountPrompt);
  accountDialog.addEventListener('cancel', () => track('jsx_account_prompt_closed', { placement: 'account_dialog' }));
  const trackContinue = () => track('jsx_booking_opened', { placement: 'account_dialog' });
  $('account-continue').addEventListener('click', trackContinue);
  $('account-continue').addEventListener('auxclick', event => { if (event.button === 1) trackContinue(); });
  // Delegation also covers links recreated when the selected route changes.
  function trackReferralClick(event) {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const link = event.target.closest?.('a[data-analytics-control="referral"]');
    if (link) track('jsx_referral_clicked', { placement: link.dataset.analyticsPlacement });
  }
  document.addEventListener('click', trackReferralClick);
  document.addEventListener('auxclick', trackReferralClick);
  const seenReferralPlacements = new Set();
  const visibleReferralLinks = new Set();
  function recordReferralExposure() {
    if (document.visibilityState !== 'visible') return;
    visibleReferralLinks.forEach(link => {
      if (!link.isConnected || link.closest('[hidden], details:not([open]), dialog:not([open])')) return;
      const placement = link.dataset.analyticsPlacement;
      if (!seenReferralPlacements.has(placement)) {
        seenReferralPlacements.add(placement);
        track('jsx_referral_seen', { placement });
      }
      referralObserver.unobserve(link);
      visibleReferralLinks.delete(link);
    });
  }
  // A seen offer means at least half of its CTA was in a visible tab,
  // once per placement per page load. Browsers without IO omit impressions.
  const referralObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) visibleReferralLinks.add(entry.target);
      else visibleReferralLinks.delete(entry.target);
    });
    recordReferralExposure();
  }, { threshold: [0, 0.5] }) : null;
  document.addEventListener('visibilitychange', recordReferralExposure);
  document.querySelectorAll('a[data-analytics-control="referral"]').forEach(link => referralObserver?.observe(link));
  let selectedRouteReferral = null;
  function updateCreditOffers() {
    document.querySelectorAll('.credit-offer').forEach(wrapper => {
      wrapper.querySelector('aside').hidden = creditOffersHidden;
      wrapper.querySelector('.credit-restore').hidden = !creditOffersHidden;
    });
    document.querySelectorAll('.book').forEach(link => {
      if (creditOffersHidden || accountPromptSeen) link.removeAttribute('aria-haspopup');
      else link.setAttribute('aria-haspopup', 'dialog');
    });
  }
  function makeDismissibleCreditOffer(offer, placement) {
    const wrapper = document.createElement('div'); wrapper.className = 'credit-offer';
    const close = document.createElement('button'); close.type = 'button'; close.className = 'credit-close'; close.textContent = '×';
    close.setAttribute('aria-label', 'Hide flight credit offers');
    close.dataset.analyticsControl = 'hide_credit'; close.dataset.analyticsPlacement = placement;
    const restore = document.createElement('button'); restore.type = 'button'; restore.className = 'credit-restore'; restore.textContent = 'Show flight credit offer';
    restore.dataset.analyticsControl = 'show_credit'; restore.dataset.analyticsPlacement = placement;
    function setHidden(hidden) {
      creditOffersHidden = hidden;
      try { if (hidden) localStorage.setItem(creditStorageKey, '1'); else localStorage.removeItem(creditStorageKey); } catch { /* Remember in memory when storage is blocked. */ }
      updateCreditOffers();
      track(hidden ? 'jsx_referral_dismissed' : 'jsx_referral_restored', { placement });
      (hidden ? restore : close).focus({ preventScroll: true });
    }
    close.addEventListener('click', () => setHidden(true));
    restore.addEventListener('click', () => setHidden(false));
    offer.append(close); offer.hidden = creditOffersHidden; restore.hidden = !creditOffersHidden;
    wrapper.append(offer, restore);
    return wrapper;
  }
  const fareOffer = document.querySelector('.referral-strip');
  const offerPlaceholder = document.createComment('Flight credit offer');
  fareOffer.before(offerPlaceholder);
  offerPlaceholder.replaceWith(makeDismissibleCreditOffer(fareOffer, 'fare_offer'));
  function makeRouteReferralOffer() {
    if (selectedRouteReferral) {
      referralObserver?.unobserve(selectedRouteReferral);
      visibleReferralLinks.delete(selectedRouteReferral);
    }
    const offer = document.createElement('aside'); offer.className = 'route-referral';
    const heading = document.createElement('strong'); heading.textContent = 'First JSX trip?';
    const link = document.createElement('a'); link.className = 'referral';
    link.href = 'https://www.jsx.com/create-profile/6QWTIE'; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.dataset.analyticsControl = 'referral'; link.dataset.analyticsPlacement = 'selected_route';
    link.append('Get $100 flight credit ', icon('external'));
    const note = document.createElement('p'); note.textContent = 'For eligible new accounts. Sign up before booking; I may earn credit too.';
    offer.append(heading, link, note);
    selectedRouteReferral = link;
    if (!seenReferralPlacements.has('selected_route')) referralObserver?.observe(link);
    return makeDismissibleCreditOffer(offer, 'selected_route');
  }
  ['account-signup', 'account-continue'].forEach(id => $(id).addEventListener('click', () => accountDialog.close()));
  let backdropPointerDown = false;
  accountDialog.addEventListener('pointerdown', event => {
    const bounds = accountDialog.getBoundingClientRect();
    backdropPointerDown = event.target === accountDialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom);
  });
  accountDialog.addEventListener('click', event => {
    const bounds = accountDialog.getBoundingClientRect();
    if (backdropPointerDown && event.target === accountDialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) closeAccountPrompt();
  });
  function row(f) {
    const tr=document.createElement('tr');
    const route=cell('', 'fare-route');
    const mapLink=document.createElement('a'); mapLink.className='fare-route-link';
    const routeUrl = new URL(location.href); routeUrl.search = viewParams().toString();
    routeUrl.searchParams.set('origin', f.origin); routeUrl.searchParams.set('destination', f.destination);
    routeUrl.searchParams.delete('page'); routeUrl.hash='route-map';
    mapLink.href=routeUrl.pathname+routeUrl.search+routeUrl.hash; mapLink.textContent=`${f.originCity} (${f.origin}) → ${f.destinationCity} (${f.destination})`;
    mapLink.setAttribute('aria-label',`Show ${f.originCity} to ${f.destinationCity} on the map`);
    mapLink.dataset.analyticsControl='map_jump'; mapLink.dataset.analyticsPlacement='fare_table';
    mapLink.append(' ',icon('pin'));
    mapLink.addEventListener('click',event=>{
      if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey) return;
      event.preventDefault();
      controls.origin.value=f.origin; controls.destination.value=f.destination;
      pickers.origin.sync(); pickers.destination.sync();
      changed('push', '#route-map');
      track('jsx_map_route_selected',{placement:'fare_table'});
      $('route-map').scrollIntoView({behavior:'smooth',block:'start'});
      $('map-title').focus({preventScroll:true});
    });
    route.append(mapLink);
    const trip=cell(f.tripType==='round_trip'?'Round-trip':'One-way', 'fare-trip');
    const dates=cell(fmt(f.departDate), 'fare-dates');
    if(f.returnDate) { const back=document.createElement('span'); back.className='return-date'; back.textContent=`Return ${fmt(f.returnDate)}`; dates.append(back); }
    const price=cell(money(f.priceUsd), 'fare-price');
    const booking=cell('', 'fare-booking'); booking.append(makeBookingLink(f));
    tr.append(route,trip,dates,price,booking); return tr;
  }
  function makeBookingLink(f, placement = 'fare_table') {
    const link=document.createElement('a'); link.className='book';
    link.dataset.analyticsControl = 'book'; link.dataset.analyticsPlacement = placement;
    const route = window.JSX_MAP_DATA?.routes?.find(({origin, destination}) =>
      origin === f.origin && destination === f.destination);
    const params = new URLSearchParams({
      o: route?.bookingOrigin || f.origin,
      d: route?.bookingDestination || f.destination,
      dd: f.departDate, adt: '1', curr: 'USD',
    });
    if(f.returnDate) params.set('rd',f.returnDate);
    link.href=`https://www.jsx.com/booking/select?${params}`; link.target='_blank'; link.rel='noopener noreferrer'; link.append('View on JSX ',icon('external'));
    link.setAttribute('aria-label',`View ${f.originCity} to ${f.destinationCity}, ${fmt(f.departDate)}${f.returnDate?', returning '+fmt(f.returnDate):''} on JSX, opens in a new tab`);
    if (!accountPromptSeen && !creditOffersHidden) link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', askAboutAccount);
    link.addEventListener('auxclick', event => { if (event.button === 1) askAboutAccount(event); });
    return link;
  }
  let routeMap = null;
  try {
    routeMap = window.JSXRouteMap.create({
      geography: window.JSX_MAP_DATA, makeBookingLink, makeRouteReferralOffer,
      onChooseRoute(origin, destination) {
        controls.origin.value = origin; controls.destination.value = destination;
        pickers.origin.sync(); pickers.destination.sync(); changed();
      },
      onChooseAirport(origin) {
        controls.origin.value = origin;
        if (controls.destination.value === origin) controls.destination.value = '';
        pickers.origin.sync(); pickers.destination.sync(); changed();
      },
      onClearRoute() {
        controls.origin.value = ''; controls.destination.value = '';
        pickers.origin.sync(); pickers.destination.sync(); changed();
      }

    });
  } catch (error) {
    $('map-summary').textContent = 'The route map could not load. You can still browse all fares in the table above.';
    console.warn('JSX route map unavailable', error);
  }
  function chip(id, label, active) {
    const trigger=$(`${id}-trigger`);
    trigger.querySelector('.search-select-value').textContent=label;
    controls[id].closest('.chip-select').classList.toggle('active', active);
  }
  function render() {
    const cutoff = earliestDeparture();
    const after = controls.after.value, before = controls.before.value;
    const from = after > cutoff ? after : cutoff;
    controls.after.min = cutoff;
    controls.before.min = cutoff;
    const eligibleFares = data.fares.filter(f => f.departDate >= cutoff);
    const query=controls.search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const fares=eligibleFares.filter(f=>
      (controls.trip.value==='all'||f.tripType===controls.trip.value) &&
      (!controls.origin.value||f.origin===controls.origin.value) && (!controls.destination.value||f.destination===controls.destination.value) &&
      (controls['min-price'].value===''||f.priceUsd>=Number(controls['min-price'].value)) && (controls.budget.value===''||f.priceUsd<=Number(controls.budget.value)) &&
      f.departDate>=from&&(!before||f.departDate<=before)&&
      (!controls.weekend.checked||[0,5,6].includes(date(f.departDate).getDay())) &&
      query.every(word=>`${f.originCity} ${f.origin} ${f.destinationCity} ${f.destination}`.toLowerCase().includes(word)));
    const compare={price:(a,b)=>a.priceUsd-b.priceUsd,highest:(a,b)=>b.priceUsd-a.priceUsd,date:(a,b)=>a.departDate.localeCompare(b.departDate),latest:(a,b)=>b.departDate.localeCompare(a.departDate),route:(a,b)=>a.originCity.localeCompare(b.originCity)||a.destinationCity.localeCompare(b.destinationCity)};
    fares.sort((a,b)=>compare[controls.sort.value](a,b)||a.originCity.localeCompare(b.originCity)||a.destinationCity.localeCompare(b.destinationCity)||a.departDate.localeCompare(b.departDate));
    const perPage=Number(controls['per-page'].value); pages=Math.max(1,Math.ceil(fares.length/perPage)); page=Math.min(page,pages);
    $('fares').replaceChildren(...fares.slice((page-1)*perPage,page*perPage).map(row));
    $('empty').hidden=fares.length>0;
    let emptyMessage = 'Try another airport, a wider date range, or a higher budget.';
    if (after && before && after > before) emptyMessage = 'The first departure date must be on or before the last date.';
    else if (before && before < cutoff) emptyMessage = `The earliest departure shown is ${fmt(cutoff)}.`;
    else if (!eligibleFares.length) emptyMessage = 'This snapshot has no fares at least 14 days out.';
    $('empty').querySelector('p').textContent = emptyMessage;
    $('total').dataset.resultCount = fares.length;
    $('total').textContent=`${fares.length.toLocaleString()} ${fares.length===1?'fare':'fares'}`; $('page').textContent=`Page ${page} of ${pages}`;
    $('page-compact').textContent = `${page} / ${pages}`;
    $('page-controls').hidden=pages===1;
    if(pages===1) pickers['per-page'].close();
    ['first','prev'].forEach(id=>$(id).disabled=page===1); ['next','last'].forEach(id=>$(id).disabled=page===pages);
    $('status').textContent=`${fares.length} matching fares. Page ${page} of ${pages}.`;
    chip('trip',controls.trip.value==='all'?'Trip':'Trip · 1',controls.trip.value!=='all');
    chip('origin',controls.origin.value?`From · ${controls.origin.value}`:'From',!!controls.origin.value);
    chip('destination',controls.destination.value?`To · ${controls.destination.value}`:'To',!!controls.destination.value);
    chip('sort','Sort',false);
    const priceActive=controls.budget.value!==''||controls['min-price'].value!=='';
    $('price-label').textContent=priceActive?'Price · 1':'Price'; $('price-panel').classList.toggle('active',priceActive);
    const datesActive=!!(after||before||controls.weekend.checked);
    $('date-label').textContent=datesActive?'Departure · 1':'Departure'; $('date-panel').classList.toggle('active',datesActive);
    $('reset').hidden=!ids.some(id=>id!=='sort'&&id!=='per-page'&&(id==='weekend'?controls[id].checked:controls[id].value!==(defaults[id]||'')));
    $('price-heading').setAttribute('aria-sort',controls.sort.value==='price'?'ascending':controls.sort.value==='highest'?'descending':'none');
    $('dates-heading').setAttribute('aria-sort',controls.sort.value==='date'?'ascending':controls.sort.value==='latest'?'descending':'none');
    $('sort-price').querySelector('span').textContent=controls.sort.value==='price'?'↑':controls.sort.value==='highest'?'↓':'↕';
    $('sort-dates').querySelector('span').textContent=controls.sort.value==='date'?'↑':controls.sort.value==='latest'?'↓':'↕';
    // The network map always includes the full catalog, independently of table filters.
    const mapFiltered = ids.some(id => !['sort', 'per-page'].includes(id) && (id === 'weekend' ? controls[id].checked : controls[id].value !== (defaults[id] || '')));
    routeMap?.update(eligibleFares.filter(f => f.tripType === 'one_way'), { matches: fares, filtered: mapFiltered, origin: controls.origin.value, destination: controls.destination.value, catalogQuery: { origin: controls.origin.value, destination: controls.destination.value, search: controls.search.value, after: from, before, budget: controls.budget.value, minPrice: controls['min-price'].value, weekend: controls.weekend.checked } });
    if (!fares.length && routeMap?.hasAnnouncedRoutes()) $('empty').querySelector('p').textContent = 'No sampled fares yet. See the announced routes on the map below, or check dates and prices on JSX.';
  }
  function changed(mode = 'push', hash = location.hash) { page=1; render(); save(mode, hash); }
  const filterTimers = new Map();
  function trackFilter(id) {
    track('jsx_filter_changed', { filter_name: id, trip_type: controls.trip.value, result_count: Number($('total').dataset.resultCount || 0) });
  }
  function reset() { filterTimers.forEach(clearTimeout); filterTimers.clear(); ids.forEach(id=>{if(id==='weekend') controls[id].checked=false;else controls[id].value=defaults[id]||'';}); Object.values(pickers).forEach(p=>p.sync()); changed(); }
  let lastInput = '', lastInputAt = 0;
  ids.forEach(id=>controls[id].addEventListener(['search','min-price','budget'].includes(id)?'input':'change', () => {
    const typing = ['search','min-price','budget'].includes(id);
    const mode = typing && lastInput === id && Date.now() - lastInputAt < 800 ? 'replace' : 'push';
    lastInput = typing ? id : ''; lastInputAt = Date.now();
    changed(mode);
    clearTimeout(filterTimers.get(id));
    if (['search','min-price','budget'].includes(id)) filterTimers.set(id, setTimeout(() => trackFilter(id), 600));
    else trackFilter(id);
  }));
  ['reset','empty-reset'].forEach(id=>$(id).addEventListener('click',() => { reset(); trackFilter('reset'); }));
  $('clear-price').addEventListener('click',()=>{controls.budget.value='';controls['min-price'].value='';changed();trackFilter('clear-price');});
  $('clear-dates').addEventListener('click',()=>{controls.after.value='';controls.before.value='';controls.weekend.checked=false;changed();trackFilter('clear-dates');});
  ['first','prev','next','last'].forEach(id=>$(id).addEventListener('click',()=>{page=id==='first'?1:id==='last'?pages:page+(id==='next'?1:-1);render();save();document.querySelector('.table-wrap').scrollTop=0;}));
  $('sort-price').addEventListener('click',()=>{controls.sort.value=controls.sort.value==='price'?'highest':'price';pickers.sort.sync();changed();});
  $('sort-dates').addEventListener('click',()=>{controls.sort.value=controls.sort.value==='date'?'latest':'date';pickers.sort.sync();changed();});
  const panels=[$('price-panel'),$('date-panel')];
  panels.forEach(panel=>{
    panel.addEventListener('toggle',()=>{if(panel.open){panels.forEach(other=>{if(other!==panel)other.open=false;});Object.values(pickers).forEach(p=>p.close()); position(panel);}});
    panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();panel.open=false;panel.querySelector('summary').focus();}});
  });
  function position(panel) {
    const menu=panel.querySelector('.filter-menu'); menu.style.transform='';
    const rect=menu.getBoundingClientRect(), pad=12;
    if(rect.left<pad) menu.style.transform=`translateX(${pad-rect.left}px)`;
    else if(rect.right>innerWidth-pad) menu.style.transform=`translateX(${innerWidth-pad-rect.right}px)`;
  }
  document.addEventListener('pointerdown',event=>panels.forEach(panel=>{if(!panel.contains(event.target)) panel.open=false;}));
  document.addEventListener('focusin',event=>panels.forEach(panel=>{if(!panel.contains(event.target)) panel.open=false;}));
  window.addEventListener('resize',()=>panels.filter(p=>p.open).forEach(position));
  window.addEventListener('popstate',()=>{restore();render();});
  document.querySelectorAll('[data-guide], #fare-notes').forEach(detail => detail.addEventListener('toggle', () => save()));
  const guideStorageKey = 'jsx-united-guide-hidden-v1';
  function setGuideHidden(hidden, moveFocus = false) {
    $('offer-guide').hidden = hidden;
    $('guide-restore').hidden = !hidden;
    $('show-guide').setAttribute('aria-expanded', String(!hidden));
    if (moveFocus) (hidden ? $('show-guide') : $('offer-title')).focus({ preventScroll: true });
  }
  $('hide-guide').addEventListener('click', () => {
    document.querySelectorAll('[data-guide]').forEach(detail => { detail.open = false; });
    setGuideHidden(true, true); save();
    try { localStorage.setItem(guideStorageKey, '1'); } catch { /* Dismissal still works without storage. */ }
  });
  $('show-guide').addEventListener('click', () => {
    setGuideHidden(false, true);
    try { localStorage.removeItem(guideStorageKey); } catch { /* Reopening still works without storage. */ }
  });
  try { setGuideHidden(localStorage.getItem(guideStorageKey) === '1' && !new URLSearchParams(location.search).has('guide')); } catch { /* Show the guide by default. */ }
  $('snapshot').textContent=fmt(data.asOf);
  $('coverage').textContent=`${data.emptyRoutes} of ${data.routeCount} JSX routes had no sampled fares and aren’t listed in the fare table.`;
  restore();render();
})();
