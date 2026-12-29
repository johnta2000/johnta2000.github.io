(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let trip, timer, generation = 0;
  const remaining = $('remaining');

  function node(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function render() {
    const filter = remaining.getAttribute('aria-pressed') === 'true';
    const sections = document.createDocumentFragment();
    let total = 0, packed = 0;
    for (const { name, items } of trip.sections) {
      const done = items.filter(item => item.packed).length;
      total += items.length;
      packed += done;
      if (!items.length || (filter && done === items.length)) continue;
      const section = document.createElement('section');
      const title = node('h2', name);
      title.append(node('small', done + ' / ' + items.length));
      const list = document.createElement('ul');
      for (const item of items) {
        if (filter && item.packed) continue;
        const row = document.createElement('li');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = item.packed;
        checkbox.disabled = true;
        checkbox.setAttribute('aria-label', item.label);
        row.append(checkbox, node('span', item.label));
        list.append(row);
      }
      section.append(title, list);
      sections.append(section);
    }
    if (!total || (filter && total === packed)) {
      sections.append(node('p', total ? 'Everything is packed.' : 'This list has no items yet.'));
    }
    $('name').textContent = trip.name;
    $('progress').max = total || 1;
    $('progress').value = packed;
    $('count').textContent = packed + ' of ' + total + ' packed';
    $('sections').replaceChildren(sections);
    $('list').hidden = false;
  }

  function clear(message) {
    trip = null;
    $('list').hidden = true;
    $('name').textContent = $('count').textContent = '';
    $('sections').replaceChildren();
    $('progress').value = 0;
    $('progress').max = 1;
    remaining.setAttribute('aria-pressed', 'false');
    $('status').textContent = message;
    $('retry').hidden = true;
  }

  async function refresh() {
    const id = ++generation;
    clearTimeout(timer);
    const token = location.hash.slice(1);
    const unavailable = 'This link is invalid or no longer shared. Ask the owner for a new link.';
    if (!/^[a-f0-9]{64}$/.test(token)) return clear(unavailable);
    $('retry').hidden = true;
    try {
      const response = await fetch('https://rapid-shark-565.convex.site/packing-share', {
        headers: { 'X-Packing-Token': token }, credentials: 'omit', cache: 'no-store',
        referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(15000),
      });
      if (id !== generation) return;
      if (response.status === 404) return clear(unavailable);
      if (!response.ok) throw Error();
      const data = await response.json();
      if (id !== generation) return;
      $('status').textContent = '';
      if (JSON.stringify(data) !== JSON.stringify(trip)) {
        trip = data;
        render();
      }
    } catch {
      if (id !== generation) return;
      clear('Couldn’t load the list. Check your connection and try again.');
      $('retry').hidden = false;
    }
    if (!document.hidden) timer = setTimeout(refresh, 30000);
  }

  remaining.addEventListener('click', () => {
    remaining.setAttribute('aria-pressed', String(remaining.getAttribute('aria-pressed') !== 'true'));
    render();
  });
  $('retry').addEventListener('click', refresh);
  window.addEventListener('hashchange', () => { clear('Opening shared list…'); refresh(); });
  window.addEventListener('pagehide', () => { generation++; clearTimeout(timer); clear('Opening shared list…'); });
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else refresh();
  });
  refresh();
})();
