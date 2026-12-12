const {test}=require('node:test');
const {JSDOM}=require('jsdom');
const fs=require('node:fs'),assert=require('node:assert/strict');
const root=require('node:path').resolve(__dirname,'..')+'/';
function setup(query='', localTime='2026-11-08T12:00:00', fareFixture){
 const dom=new JSDOM(fs.readFileSync(root+'index.html','utf8'),{url:'https://www.john-ta.com/tools/jsx/'+query,runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,d=w.document;
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const fixed=Date.parse(localTime),D=w.Date;w.Date=class extends D{constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}};
 for(const f of ['searchable-select.js','fares.js','map-data.js','route-map.js'])w.eval(fs.readFileSync(root+f,'utf8'));
 if(typeof fareFixture==='function') w.JSX_FARES.fares = fareFixture(w.JSX_FARES.fares);
 else if(fareFixture) w.JSX_FARES.fares = fareFixture;
 w.eval(fs.readFileSync(root+'app.js','utf8'));
 const get=id=>d.getElementById(id),change=(id,value)=>{get(id).value=value;get(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
 const airport=code=>{
  const dot=d.querySelector(`.map-airport[data-codes~="${code}"]`);
  assert.ok(dot, 'Missing marker for '+code);
  dot.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  if(dot.dataset.codes.includes(' ')){
   const option=[...d.querySelectorAll('.map-field [role=option]')].find(o=>o.textContent.startsWith(code+' · '));
   assert.ok(option,'Missing nearby option for '+code);
   option.click();
  }
 };
 return {w,d,get,change,airport,close:()=>w.close()};
}
test('one set of filters controls the table, map, and booking details across pages',()=>{
 const {w,d,get,change,airport,close}=setup('?origin=BUR#route-map');
 assert.equal(get('map-from').value, 'BUR');
 assert.equal(get('map-from').options.length,32);
 assert.equal(get('map-to').options.length,w.JSX_MAP_DATA.routes.filter(r=>r.origin==='BUR').length+1);
 assert.ok([...d.querySelectorAll('#map-routes button')].every(b=>b.dataset.route.startsWith('BUR-')));
 const corridorCount=d.querySelectorAll('.map-connection').length;
 const initial=get('map-summary').textContent;
 change('per-page','25');assert.equal(get('map-summary').textContent,initial);
 airport('OAK');
 assert.equal(get('origin').value,'BUR');assert.equal(get('destination').value,'OAK');
 get('map-swap').click();
 assert.equal(get('origin').value,'OAK');assert.equal(get('destination').value,'BUR');
 get('map-back').click();
 assert.equal(get('destination').value,'');assert.equal(get('origin').value,'OAK');assert.ok(get('origin-trigger').textContent.includes('OAK'));
 assert.ok([...d.querySelectorAll('#map-routes button')].every(b=>b.dataset.route.startsWith('OAK-')));
 d.querySelector('#map-routes button[data-route="OAK-LAS"]').click();
 assert.equal(get('destination').value,'LAS');assert.equal(new URL(w.location.href).searchParams.get('destination'),'LAS');
 assert.match(get('map-detail').textContent,/Oakland → Las Vegas/);const oakVegas=w.JSX_FARES.fares.filter(fare=>fare.origin==='OAK'&&fare.destination==='LAS');
 const lowest=Math.min(...oakVegas.map(fare=>fare.priceUsd));
 assert.ok(get('map-detail').textContent.includes('$'+lowest));
 assert.ok([...d.querySelectorAll('#fares tr')].every(row=>row.textContent.includes('Oakland (OAK) → Las Vegas (LAS)')));
 assert.equal(d.querySelectorAll('.map-connection').length,corridorCount);
 assert.equal(d.querySelectorAll('.map-connection.is-matching').length,1);
 const book=d.querySelector('#map-detail .book');assert.match(book.href,/o=OAK&d=LAS/);book.click();assert.equal(get('account-dialog').open,true);get('account-close').click();
 change('trip','round_trip');assert.match(get('map-detail').textContent,/round-trip total/);assert.match(d.querySelector('#map-detail .book').href,/&rd=/);
 get('map-clear').click();assert.equal(get('origin').value,'');assert.equal(get('destination').value,'');assert.equal(get('trip').value,'round_trip');
 get('map-zoom-in').click();assert.ok(Number(get('flight-map').getAttribute('viewBox').split(' ')[2])<1000);get('map-fit').click();assert.equal(get('flight-map').getAttribute('viewBox'),'0 0 1000 600');
 close();
});
test('map selections preserve restrictive filters and never offer a nonmatching booking',()=>{
 const {w,d,get,change,airport,close}=setup('?trip=round_trip&budget=400&after=2026-12-01&before=2027-01-01&weekend=1');
 const kept={trip:'round_trip',budget:'400',after:'2026-12-01',before:'2027-01-01'};
 airport('OAK');d.querySelector('.map-connection[data-route="OAK-LAS"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
 assert.equal(get('origin').value,'OAK');assert.equal(get('destination').value,'LAS');
 for(const [key,value]of Object.entries(kept))assert.equal(get(key).value,value,key);
 assert.equal(get('weekend').checked,true);
 const detailBook=d.querySelector('#map-detail .book');
 if(detailBook && /booking\/select/.test(detailBook.href)){
  assert.match(detailBook.href,/&rd=/);const departure=new URL(detailBook.href).searchParams.get('dd');assert.ok(departure>='2026-12-01'&&departure<='2027-01-01');
 }
 // An impossible budget retains every geographic pairing without showing stale fares.
 get('budget').value='1';get('budget').dispatchEvent(new w.Event('input',{bubbles:true}));
 assert.equal(d.querySelectorAll('#map-routes button').length,0);assert.match(get('map-summary').textContent,/0 routes match/);
 assert.equal(get('empty').hidden,false);assert.equal(get('map-empty').hidden,true);assert.ok(d.querySelectorAll('.map-connection').length>60);
 assert.match(get('map-detail').textContent,/No fares on this route match/);assert.doesNotMatch(get('map-detail').textContent,/\$|Infinity|Invalid Date/);
 assert.equal(d.querySelector('#map-detail a[href*="booking/select"]'),null);
 // Catalog-only airports still work through the existing searchable From control.
 change('map-from','SAF');assert.equal(get('destination').value,'');assert.equal(get('origin').value,'SAF');assert.match(get('origin-trigger').textContent,/SAF/);
 get('map-clear').click();assert.equal(get('budget').value,'1');assert.equal(get('after').value,'2026-12-01');assert.equal(get('weekend').checked,true);
 close();
});
test('small result sets omit pagination and keep the map directly in the fare results',()=>{
 const {w,d,get,change,close}=setup('?origin=BUR&destination=CCR');
 const count=w.JSX_FARES.fares.filter(fare=>fare.origin==='BUR'&&fare.destination==='CCR'&&fare.tripType==='one_way').length;
 assert.ok(count>0);
 assert.equal(get('total').textContent,count+(count===1?' fare':' fares'));
 assert.equal(get('page-controls').hidden,true);
 assert.equal(get('route-map').closest('.fare-section'),get('fares').closest('.fare-section'));
 assert.ok(get('route-map').previousElementSibling.matches('.pagination'));
 const notes=d.querySelector('.fare-notes');
 assert.equal(notes.open,false);assert.equal(get('route-map').nextElementSibling,notes);
 assert.equal(get('map-summary').textContent,`${get('total').textContent} · 1 route matches · BUR → CCR`);
 assert.equal(get('map-routes').hidden,true);
 // Multiple pages still work, including resetting to page one after filtering.
 get('reset').click();assert.equal(get('page-controls').hidden,false);
 change('per-page','25');assert.equal(d.querySelectorAll('#fares tr').length,25);
 get('next').click();assert.match(get('page').textContent,/Page 2 of/);assert.equal(get('prev').disabled,false);
 change('origin','BUR');change('destination','CCR');
 assert.equal(get('page-controls').hidden,true);assert.equal(get('page').textContent,'Page 1 of 1');
 get('budget').value='1';get('budget').dispatchEvent(new w.Event('input',{bubbles:true}));
 assert.equal(get('total').textContent,'0 fares');assert.equal(get('page-controls').hidden,true);
 close();
});
test('fare route links select that same map route while preserving budget, dates, and trip type',()=>{
 const {d,get,close}=setup('?trip=round_trip&budget=600&after=2026-12-01&before=2027-01-01&weekend=1');
 const first=d.querySelector('#fares tr');assert.ok(first);
 const book=new URL(first.querySelector('.book').href);
 first.querySelector('.fare-route-link').click();
 assert.equal(get('origin').value,book.searchParams.get('o'));
 assert.equal(get('destination').value,book.searchParams.get('d'));
 assert.equal(get('trip').value,'round_trip');assert.equal(get('budget').value,'600');
 assert.equal(get('after').value,'2026-12-01');assert.equal(get('before').value,'2027-01-01');assert.equal(get('weekend').checked,true);
 assert.equal(get('map-detail').hidden,false);assert.equal(get('map-routes').hidden,true);
 assert.match(get('map-detail').textContent,/round-trip total/);
 assert.equal(d.activeElement,get('map-title'));
 const before=get('total').textContent;
 get('map-detail').querySelector('button').click();assert.equal(get('total').textContent,before);
 close();
});

test('Boston announcements are searchable, selectable, and restored through copied links and history',async()=>{
 const withoutTeterboro = fares => fares.filter(fare => fare.origin !== 'TEB' && fare.destination !== 'TEB');
 const {w,d,get,change,close}=setup('?origin=BED#route-map',undefined,withoutTeterboro);
 assert.match(get('origin-trigger').textContent,/BED/);
 assert.match(d.querySelector('#origin option[value="BED"]').textContent,/Boston.*Bedford/);
 assert.equal(d.querySelectorAll('#map-routes button').length,2);
 assert.match(get('map-routes').textContent,/Feb 8, 2027/);
 assert.match(d.querySelector('#map-routes [data-route="BED-OPF"]').textContent,/Miami/);
 d.querySelector('#map-routes [data-route="BED-TEB"]').click();
 assert.equal(new URL(w.location.href).searchParams.get('destination'),'TEB');
 assert.equal(get('total').textContent,'0 fares');
 assert.match(get('empty').textContent,/No sampled fares yet/);
 assert.match(get('map-detail').textContent,/Boston.*Bedford.*New York.*Teterboro/);
 assert.match(get('map-detail').textContent,/Starts Feb 8, 2027/);
 assert.equal(get('map-detail').querySelector('.map-detail-price'),null);
 const booking=new URL(get('map-detail').querySelector('a').href);
 assert.equal(booking.searchParams.get('o'),'BED');assert.equal(booking.searchParams.get('d'),'NYC');assert.equal(booking.searchParams.get('dd'),'2027-02-08');
 const copy=setup(w.location.search+w.location.hash,undefined,withoutTeterboro);
 assert.match(copy.get('map-detail').textContent,/Starts Feb 8, 2027/);copy.close();
 await new Promise(resolve=>{w.addEventListener('popstate',resolve,{once:true});w.history.back();});
 assert.equal(get('destination').value,'');assert.equal(d.querySelectorAll('#map-routes button').length,2);
 await new Promise(resolve=>{w.addEventListener('popstate',resolve,{once:true});w.history.forward();});
 assert.equal(get('destination').value,'TEB');
 get('reset').click();get('search').value='Boston';get('search').dispatchEvent(new w.Event('input',{bubbles:true}));
 assert.equal(d.querySelectorAll('#map-routes button').length,4);
 change('origin','BED');change('before','2027-02-07');assert.equal(d.querySelectorAll('#map-routes button').length,0);
 change('before','2027-02-09');assert.equal(d.querySelectorAll('#map-routes button').length,1);
 change('before','');get('budget').value='300';get('budget').dispatchEvent(new w.Event('input',{bubbles:true}));
 assert.equal(d.querySelectorAll('#map-routes button').length,0);assert.equal(get('total').textContent,'0 fares');
 close();
});

test('the table and map honor the rolling 14-day departure cutoff', () => {
 const query = '?trip=all&before=2026-12-18';
 const boundary = {
  origin: 'SCF', destination: 'CLD', originCity: 'Scottsdale', destinationCity: 'Carlsbad',
  tripType: 'one_way', departDate: '2026-12-18', returnDate: null, priceUsd: 329, seenOn: '2026-12-03',
 };
 const fareFixture = [
  {...boundary, origin: 'SMO', destination: 'OAK', originCity: 'Santa Monica', destinationCity: 'Oakland', departDate: '2026-12-17'},
  boundary,
  {...boundary, tripType: 'round_trip', returnDate: '2026-12-20', priceUsd: 658},
 ];
 const {d, get, close} = setup(query, '2026-12-04T12:00:00', fareFixture);
 assert.equal(get('after').min, '2026-12-18');
 assert.equal(get('before').min, '2026-12-18');
 const departures = [...d.querySelectorAll('#fares .book')].map(
  link => new URL(link.href).searchParams.get('dd')
 );
 assert.equal(departures.length, 2);
 assert.ok(departures.every(departure => departure === '2026-12-18'));
 assert.ok(d.querySelector('#fares .book[href*="&rd="]'));
 assert.ok(d.querySelector('#map-routes [data-route="SCF-CLD"]'));
 assert.equal(d.querySelector('#map-routes [data-route="SMO-OAK"]'), null);
 d.querySelector('#map-routes [data-route="SCF-CLD"]').click();
 const mapFare = get('map-detail').querySelector('.book');
 assert.equal(new URL(mapFare.href).searchParams.get('dd'), '2026-12-18');
 close();

 const nextDay = setup(query, '2026-12-05T12:00:00', fareFixture);
 assert.equal(nextDay.get('total').textContent, '0 fares');
 assert.match(nextDay.get('empty').textContent, /Dec 19, 2026/);
 assert.equal(nextDay.d.querySelector('#map-routes [data-route="SCF-CLD"]'), null);
 nextDay.close();
});

test('priced Boston–Teterboro fares use the JSX NYC booking code in both directions', () => {
 const outbound = {
  origin: 'BED', destination: 'TEB', originCity: 'Boston / Bedford', destinationCity: 'New York / Teterboro',
  tripType: 'one_way', departDate: '2027-02-08', returnDate: null, priceUsd: 199, seenOn: '2026-12-09',
 };
 const inbound = {
  ...outbound, origin: outbound.destination, destination: outbound.origin,
  originCity: outbound.destinationCity, destinationCity: outbound.originCity,
 };
 for (const [route, origin, destination] of [[outbound, 'BED', 'NYC'], [inbound, 'NYC', 'BED']]) {
  const query = `?origin=${route.origin}&destination=${route.destination}#route-map`;
  const {d, close} = setup(query, '2026-12-09T12:00:00', [route]);
  for (const section of ['#fares','#map-detail']) {
   const url = new URL(d.querySelector(`${section} a.book`).href);
   assert.equal(url.searchParams.get('o'), origin);
   assert.equal(url.searchParams.get('d'), destination);
   assert.equal(url.searchParams.get('dd'), '2027-02-08');
  }
  close();
 }
});

test('nearby airports stay individually selectable and cancelling restores the full picker',async()=>{
 const {w,d,get,airport,close}=setup('#route-map');
 const markers=[...d.querySelectorAll('.map-airport')];
 const codes=markers.flatMap(dot=>dot.dataset.codes.split(' '));
 assert.equal(codes.length,31);
 assert.deepEqual(new Set(codes),new Set(Object.keys(w.JSX_MAP_DATA.airports)));
 const bay=markers.find(dot=>dot.dataset.codes.split(' ').includes('OAK'));
 assert.match(bay.dataset.codes,/CCR/);
 bay.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
 assert.equal(get('map-from-trigger').getAttribute('aria-expanded'),'true');
 assert.equal(get('origin').value,'');
 assert.ok(get('map-from').options.length<10);
 const input=d.querySelector('#map-from-panel input');
 input.value='xxxxx';input.dispatchEvent(new w.Event('input'));
 assert.equal(d.querySelector('#map-from-panel .search-select-empty').hidden,false);
 input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 await Promise.resolve();
 assert.equal(get('map-from').options.length,32);
 assert.equal(get('map-from').value,'');
 airport('CCR');assert.equal(get('origin').value,'CCR');
 airport('BUR');assert.equal(get('destination').value,'BUR');
 assert.equal(w.location.hash,'#route-map');
 close();
});

test('departure prices ignore cheaper inbound fares and zoom survives a copied link',()=>{
 const flight={origin:'DAL',destination:'HOU',originCity:'Dallas',destinationCity:'Houston',tripType:'one_way',
  departDate:'2027-02-21',returnDate:null,priceUsd:319,seenOn:'2026-12-11'};
 const fares=[flight,{...flight,origin:'HOU',destination:'DAL',originCity:'Houston',destinationCity:'Dallas',priceUsd:159}];
 const {w,d,get,airport,close}=setup('',undefined,fares);
 assert.match(d.querySelector('.map-airport-label[data-code="DAL"]').textContent,/319/);
 airport('DAL');
 assert.match(d.querySelector('.map-airport-label[data-code="HOU"]').textContent,/319/);
 airport('HOU');
 assert.equal(d.querySelector('.map-detail-price').textContent,'$319 one-way');
 get('map-zoom-in').click();
 const url=new URL(w.location.href);
 assert.ok(url.searchParams.has('map'));
 assert.equal(url.hash,'#route-map');
 const copy=setup(url.search+url.hash,undefined,fares);
 assert.equal(copy.get('flight-map').getAttribute('viewBox'),get('flight-map').getAttribute('viewBox'));
 assert.equal(copy.get('map-from').value,'DAL');
 assert.equal(copy.get('map-to').value,'HOU');
 copy.close();close();
});
