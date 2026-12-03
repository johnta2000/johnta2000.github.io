'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const endpoint = 'https://brilliant-ibex-653.convex.cloud/api/query';
  const pacific = 'America/Los_Angeles';
  const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const monthFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const stampFormat = new Intl.DateTimeFormat('en-US', { timeZone: pacific, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const todayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: pacific, year: 'numeric', month: '2-digit', day: '2-digit' });
  const staleAfter = 36 * 60 * 60 * 1000;
  let sessionId, version = 0, mounted = false, loadedAt = 0;

  function el(tag, text, style) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.className = style;
    return node;
  }
  function link(text, url, style) {
    const a = el('a', text, style);
    a.href = url;
    return a;
  }
  function timeLabel(value) {
    const [hour, minute] = value.split(':').map(Number);
    return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
  }
  function dayLabel(day) { return dayFormat.format(new Date(day + 'T12:00:00Z')); }
  function stamp(value) { return stampFormat.format(value) + ' PT'; }
  function bookingLink(watch, dateTime) {
    const url = new URL('https://www.opentable.com/booking/restref/availability');
    url.search = new URLSearchParams({ restRef: watch.restRef, dateTime, partySize: watch.partySize, lang: 'en-US' });
    return link('OpenTable', url.href, 'book');
  }

  function targetRow(watch, target, today) {
    const row = el('li', '', 'date-row');
    const month = target.date.length === 7;
    const expired = !month && target.date < today;
    const releaseFound = month && target.outcome === 'available';
    const title = month ? monthFormat.format(new Date(target.date + '-01T12:00:00Z')) + ' release' : dayLabel(target.date);
    const status = el('div', '', 'outcome');
    let label;
    if (expired) label = 'Dinner date passed';
    else if (releaseFound) label = 'Release confirmed';
    else if (!target.attemptedAt) label = 'Waiting for first check';
    else if (target.attemptedAt > (target.confirmedAt ?? 0)) label = 'Check incomplete';
    else if (Date.now() - target.confirmedAt > staleAfter) label = 'Check overdue';
    else if (target.outcome === 'available') label = 'Tables available';
    else if (target.outcome === 'not_released') label = 'Outside booking window';
    else label = month ? 'No opening seen yet' : 'No tables available';
    status.append(el('span', label));
    const uncertain = label === 'Check incomplete' || label === 'Check overdue';
    if (uncertain) status.classList.add('warning');
    if (uncertain && target.confirmedAt) {
      const previous = { available: 'tables available', unavailable: 'no tables', not_released: 'outside booking window' };
      status.append(el('small', 'Last confirmed ' + stamp(target.confirmedAt) + ' · ' + previous[target.outcome], 'previous'));
    }
    if (!expired && target.outcome === 'available' && target.slots?.length) {
      if (!uncertain) status.classList.add('open');
      const times = target.slots.map(slot => (month ? dayLabel(slot.slice(0, 10)) + ' ' : '') + timeLabel(slot.slice(11)));
      status.append(el('span', times.join(' · '), 'times'));
    }
    row.append(el('span', title, 'date-label'), status);
    const dateTime = target.slots?.find(slot => slot.slice(11) === watch.preferredTime) ?? target.slots?.[0] ??
      (!month ? target.date + 'T' + (watch.preferredTime || '18:30') : null);
    if (!expired && dateTime) {
      const a = bookingLink(watch, dateTime);
      a.setAttribute('aria-label', 'Open ' + watch.restaurant + ' on OpenTable for ' + dayLabel(dateTime.slice(0, 10)));
      row.append(a);
    }
    return row;
  }

  function detail(list, title, content, style) {
    const group = el('div', '', style);
    const value = el('dd');
    value.append(content);
    group.append(el('dt', title), value);
    list.append(group);
  }
  function card(watch, scheduleSyncedAt, focused) {
    const article = el('article', '', 'watch');
    const header = el('header', '', 'watch-head');
    const intro = el('div'), name = el('h2');
    name.append(focused ? watch.restaurant : link(watch.restaurant, '?watch=' + encodeURIComponent(watch.id)));
    const preference = watch.preferredTime ? timeLabel(watch.preferredTime) + ' preferred' : 'Any dinner seating';
    intro.append(name, el('p', 'Party of ' + watch.partySize + ' · ' + preference, 'criteria'));
    const today = todayFormat.format(new Date());
    const days = watch.targets.filter(target => target.date.length === 10);
    const ended = days.length > 0 && days.every(target => target.date < today);
    const syncLate = !scheduleSyncedAt || Date.now() - scheduleSyncedAt > 2 * 60 * 60 * 1000;
    let state = ended ? 'Ended' : ({ ACTIVE: 'Active', PAUSED: 'Paused' })[watch.status] || 'Schedule unknown';
    if (!ended && watch.status && syncLate) state = 'Last synced ' + state.toLowerCase();
    header.append(intro, el('span', state, state === 'Active' ? 'badge active' : 'badge'));
    const rows = el('ul', '', 'date-list');
    for (const target of [...watch.targets].sort((a, b) => b.date.length - a.date.length || a.date.localeCompare(b.date))) {
      rows.append(targetRow(watch, target, today));
    }
    const meta = el('dl', '', 'metadata');
    const latest = Math.max(0, ...watch.targets.map(target => target.attemptedAt || 0));
    detail(meta, 'Check schedule', watch.schedule || 'Awaiting schedule sync', 'meta-schedule');
    detail(meta, 'Last check', latest ? stamp(latest) : 'Awaiting first check');
    const channel = new URL(watch.alertUrl);
    const alert = el('span');
    alert.append(channel.protocol === 'https:' && channel.hostname.endsWith('.slack.com') ?
      link(watch.alertChannel, channel.href) : watch.alertChannel);
    if (watch.lastAlertAt) alert.append(el('small', 'Last sent ' + stamp(watch.lastAlertAt), 'previous'));
    detail(meta, 'Slack alerts', alert);
    article.append(header, rows, meta);
    return article;
  }
  function render(data) {
    const id = new URL(location.href).searchParams.get('watch');
    const watches = id ? data.watches.filter(watch => watch.id === id) : data.watches;
    const dateCount = watches.reduce((n, w) => n + w.targets.filter(t => t.date.length === 10).length, 0);
    $('watches').replaceChildren(...watches.map(watch => card(watch, data.scheduleSyncedAt, Boolean(id))));
    $('summary').textContent = watches.length + (watches.length === 1 ? ' restaurant' : ' restaurants') + ' · ' +
      dateCount + (dateCount === 1 ? ' dinner date' : ' dinner dates');
    $('all').hidden = !id;
    $('notice').textContent = !watches.length ? (id ? 'This watch could not be found.' : 'No dining watches yet.') :
      'All times are Pacific.' + (data.scheduleSyncedAt ? ' Schedules last synced ' + stamp(data.scheduleSyncedAt) + '.' : '');
    $('gate').hidden = true;
    $('dashboard').hidden = $('summary').hidden = $('refresh').hidden = false;
  }

  function lock(message) {
    ++version;
    loadedAt = 0;
    $('dashboard').hidden = $('summary').hidden = $('refresh').hidden = true;
    $('watches').replaceChildren();
    $('notice').textContent = $('summary').textContent = '';
    $('gate').hidden = false;
    $('message').textContent = message;
    $('retry').hidden = true;
  }
  async function tokenFor(session) {
    const token = await session.getToken();
    if (!token) throw Error('Missing session');
    try {
      const { aud } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (aud === 'convex' || (Array.isArray(aud) && aud.includes('convex'))) return token;
    } catch { /* Some sessions use a named Convex token template. */ }
    return (await session.getToken({ template: 'convex' })) || token;
  }
  async function load() {
    const session = window.Clerk?.session;
    if (!session || session.id !== sessionId) return;
    const request = ++version;
    const current = () => request === version && window.Clerk.session?.id === session.id;
    $('refresh').disabled = true;
    try {
      const token = await tokenFor(session);
      if (!current()) return;
      const response = await fetch(endpoint, { method: 'POST', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ path: 'dining:dashboard', args: {}, format: 'json' }), signal: AbortSignal.timeout(15000) });
      const body = await response.json();
      if (!current()) return;
      if (body.errorData === 'DINING_ACCESS_REQUIRED') {
        lock('This account does not have access. You can sign out to switch accounts.');
        return;
      }
      if (!response.ok || body.status !== 'success') throw Error('Cannot load dining watches');
      render(body.value);
      loadedAt = Date.now();
    } catch {
      if (!current()) return;
      lock('Couldn’t load the dashboard. Check your connection and try again.');
      $('retry').hidden = false;
    } finally {
      if (current()) $('refresh').disabled = false;
    }
  }
  function sessionChanged({ session }) {
    if (session === undefined || sessionId === (session?.id ?? null)) return;
    sessionId = session?.id ?? null;
    lock(session ? 'Checking access…' : 'Sign in with your approved account to see reservation checks.');
    $('signout').hidden = !session;
    if (session) {
      if (mounted) { window.Clerk.unmountSignIn($('signin')); mounted = false; }
      void load();
    } else if (!mounted) {
      window.Clerk.mountSignIn($('signin'), { routing: 'virtual', withSignUp: false,
        forceRedirectUrl: location.href, signUpForceRedirectUrl: location.href });
      mounted = true;
    }
  }
  $('refresh').addEventListener('click', load);
  $('retry').addEventListener('click', () => sessionId ? load() : location.reload());
  $('signout').addEventListener('click', async () => {
    lock('Signing out…');
    try { await window.Clerk.signOut({ redirectUrl: location.href }); }
    catch { $('message').textContent = 'Sign-out failed. Please try again.'; }
  });
  window.addEventListener('pagehide', () => lock('Checking access…'));
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  const refreshIfDue = () => {
    if (!document.hidden && loadedAt && Date.now() - loadedAt >= 60000) void load();
  };
  document.addEventListener('visibilitychange', refreshIfDue);
  setInterval(refreshIfDue, 300000);

  (async () => {
    try {
      if (!window.Clerk || !window.__internal_ClerkUICtor) throw Error('Sign-in scripts unavailable');
      await window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });
      sessionChanged({ session: window.Clerk.session });
      window.Clerk.addListener(sessionChanged);
    } catch {
      lock('Sign-in could not load. Please try again.');
      $('retry').hidden = false;
    }
  })();
})();
