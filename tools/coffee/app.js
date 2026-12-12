(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const tbody = $('tbody');
  const rows = [...tbody.rows];
  const search = $('#search');
  const compared = $('#compared');
  const matched = $('#matched');
  const sources = $('#sources-toggle');
  const filters = [...document.querySelectorAll('select[data-filter]')];
  const pickers = new Map(filters.map(select => [select, SearchableSelect.enhance(select)]));
  const categories = [...document.querySelectorAll('.categories a')];
  const headers = [...document.querySelectorAll('[data-sort]')];
  const markupUnits = [...document.querySelectorAll('[data-unit]')];
  const sortKeys = new Set([...headers.map(a => a.dataset.sort), ...markupUnits.map(a => a.dataset.unit)]);
  $('#reset').href = location.pathname;
  const collator = new Intl.Collator('en', {sensitivity:'base', numeric:true});
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/(\d)\s*(oz|lb)\b/g, '$1$2');
  const branches = new Map([...document.querySelectorAll('#source-notes nav a')].map(link =>
    [link.querySelector('b').textContent, link.querySelector('span').textContent]));
  const cafeTerms = new Map([...$('#cafe-filter').options].map(option =>
    [option.value, option.dataset.searchText || '']));
  let editingSearch = false;
  let order = '';
  let expanded;

  for (const row of rows) {
    const cafe = row.querySelector('.cafe');
    const size = row.querySelector('.size-col');
    const label = cafe.textContent;
    const variants = [...row.querySelectorAll('.options span')].map(el => el.firstChild.textContent);
    row.searchText = normalize([row.dataset.name, row.dataset.alias, row.dataset.category, row.dataset.cafe, label,
      branches.get(label), cafeTerms.get(row.dataset.cafe), size.firstChild.textContent, ...variants].join(' '));
    if (size.textContent === '—') size.classList.add('missing');
    else {
      const mobile = document.createElement('span');
      mobile.className = 'mobile-size';
      mobile.append(...[...size.childNodes].map(node => node.cloneNode(true)));
      cafe.after(mobile);
    }
  }

  function state() {
    const p = new URLSearchParams(location.search);
    const s = {
      kind: categories.some(a => a.dataset.kind === p.get('kind')) ? p.get('kind') : 'all',
      sources: p.get('sources') === '1',
      q: p.get('q') || '',
      matched: p.get('matched') === '1',
      compared: p.get('compared') === '1' || p.get('matched') === '1',
      sort: sortKeys.has(p.get('sort')) ? p.get('sort') : 'name',
      dir: p.get('dir') === 'desc' ? 'desc' : 'asc',
      item: p.get('item') || ''
    };
    for (const select of filters) {
      const key = select.dataset.filter;
      s[key] = [...select.options].some(opt => opt.value === p.get(key)) ? p.get(key) : 'all';
    }
    return s;
  }

  function url(s) {
    const p = new URLSearchParams();
    for (const key of ['cafe','kind','source']) if (s[key] !== 'all') p.set(key,s[key]);
    if (s.sources) p.set('sources','1');
    if (s.q) p.set('q',s.q);
    if (s.compared) p.set('compared','1');
    if (s.matched) p.set('matched','1');
    if (s.sort !== 'name') p.set('sort',s.sort);
    if (s.dir !== 'asc') p.set('dir',s.dir);
    if (s.item) p.set('item',s.item);
    return location.pathname + (p.size ? '?' + p.toString() : '');
  }

  function sortRows({sort,dir}) {
    if (order === sort + dir) return;
    order = sort + dir;
    const sign = dir === 'desc' ? -1 : 1;
    rows.sort((a,b) => {
      const av = a.dataset[sort] ?? '', bv = b.dataset[sort] ?? '';
      if (sort === 'name' || sort === 'cafe') {
        const cmp = collator.compare(av,bv);
        if (cmp) return cmp * sign;
      } else {
        // A missing price always sorts after verified prices, in either direction.
        if ((av === '') !== (bv === '')) return av ? -1 : 1;
        if (av !== bv) return (Number(av) - Number(bv)) * sign;
        if (sort === 'diff' && a.dataset.markup && b.dataset.markup) {
          const byPercent = Number(a.dataset.markup) - Number(b.dataset.markup);
          if (byPercent) return byPercent * sign;
        }
      }
      return collator.compare(a.dataset.name,b.dataset.name) || collator.compare(a.dataset.cafe,b.dataset.cafe);
    });
    tbody.replaceChildren(...rows);
  }

  function line(parent, text, className='') {
    const el = document.createElement('p');
    el.className = className;
    el.textContent = text;
    parent.append(el);
  }

  function showItem(row) {
    const detail = $('#detail-template').content.firstElementChild.cloneNode(true);
    const cafe = row.querySelector('.cafe').textContent;
    detail.querySelector('.branch-name').textContent = cafe;
    detail.querySelector('.address').textContent = branches.get(cafe);
    detail.querySelector('.category').textContent = row.dataset.category;
    const markup = row.querySelector('.markup');
    if (markup && !row.hasAttribute('data-size-matched')) {
      line(detail.querySelector('section'), markup.title, 'context');
    }
    const channels = detail.querySelectorAll('.channel');
    row.querySelectorAll('td.price:not(.difference)').forEach((cell, index) => {
      const panel = channels[index];
      const price = cell.querySelector('a');
      if (!price) {
        line(panel, 'No verified price for this branch.');
        return;
      }
      const link = price.cloneNode(false);
      link.removeAttribute('aria-label');
      link.textContent = panel.querySelector('h3').textContent;
      link.append($('#source-notes nav .icon').cloneNode(true));
      panel.querySelector('h3').replaceChildren(link);
      if (index === 1 && row.dataset.alias) line(panel, row.dataset.alias, 'context');
      const options = cell.querySelector('.options');
      if (options) panel.append(options.cloneNode(true));
      else line(panel, [cell.dataset.size, price.textContent].filter(Boolean).join(' · '), 'single');
      line(panel, cell.querySelector('.price-source').textContent, 'context');
      if (index === 1) {
        let note = 'Online menu. In-store prices may differ.';
        if (row.dataset.source === 'store') note = 'Historical menu photo. Current prices may differ.';
        else if (row.dataset.cafe === 'seiyun') note = 'Toast listed prices with ordering closed when checked.';
        else if (row.dataset.cafe === 'philz') note = 'Philz also uses DoorDash for its own online orders.';
        line(panel, note, 'context');
      }
    });
    row.after(detail);
    row.classList.add('expanded');
    row.querySelector('a').setAttribute('aria-expanded','true');
    expanded = row;
  }

  function render() {
    const s = state();
    const terms = normalize(s.q).trim().split(/\s+/).filter(Boolean);
    if (expanded) {
      tbody.querySelector('.detail').remove();
      expanded.classList.remove('expanded');
      expanded.querySelector('a').setAttribute('aria-expanded','false');
      expanded = null;
    }
    if (search.value !== s.q) search.value = s.q;
    $('#clear-search').hidden = !s.q;
    compared.checked = s.compared;
    matched.checked = s.matched;
    const sortingMarkup = markupUnits.some(a => a.dataset.unit === s.sort);
    $('.compare-options').hidden = !s.compared && !sortingMarkup;
    $('.compare-options label').hidden = !s.compared;
    for (const a of markupUnits) {
      const active = a.dataset.unit === s.sort;
      if (active) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
      a.href = url({...s, item:'', sort:a.dataset.unit, dir:active && s.dir === 'desc' ? 'asc' : 'desc'});
    }
    document.body.classList.toggle('show-sources',s.sources);
    $('#source-notes').hidden = !s.sources;
    sources.href = url({...s,sources:!s.sources});
    sources.setAttribute('aria-expanded',String(s.sources));

    sortRows(s);
    let count = 0, candidates = 0, pairs = 0, estimates = 0;
    const filtered = url({...s,item:''});
    for (const row of rows) {
      const d = row.dataset;
      const hasBoth = d.direct !== '' && d.dd !== '';
      const eligible = (s.cafe === 'all' || d.cafe === s.cafe) &&
        (s.kind === 'all' || d.kind === s.kind) && (s.source === 'all' || d.source === s.source) &&
        terms.every(term => row.searchText.includes(term));
      if (eligible) {
        candidates++;
        if (hasBoth) pairs++;
      }
      const sizeMatched = row.hasAttribute('data-size-matched');
      row.hidden = !eligible || (s.compared && !hasBoth) || (s.matched && !sizeMatched);
      if (row.hidden) continue;
      if (d.markup && !sizeMatched) estimates++;
      count++;
      const selected = d.item === s.item;
      row.querySelector('.item-link').href = selected ? filtered : filtered + (filtered.includes('?') ? '&' : '?') + 'item=' + d.item;
      if (selected) showItem(row);
    }
    const note = $('#estimate-note');
    note.hidden = !estimates;
    note.textContent = s.cafe === 'philz'
      ? '* Both online menus use DoorDash.'
      : '* Estimated from listed prices. Sizes may differ.';
    const total = document.createElement('span');
    total.className = 'totals';
    total.textContent = ' · ' + pairs + ' with both prices';
    $('#count').textContent = count + (count === 1 ? ' item' : ' items');
    if (!s.compared && pairs) $('#count').append(total);
    $('#empty').hidden = count !== 0;
    if (!count) {
      const noSizes = s.matched && pairs > 0;
      const noPairs = s.compared && candidates > 0 && !pairs;
      const emptyLink = $('#empty a');
      $('#empty h2').textContent = noSizes ? 'No matching sizes' : noPairs ? 'No items with both prices' : 'No matching items';
      $('#empty p').textContent = noSizes
        ? 'These items have two prices, but the same size could not be verified on independent menus.'
        : noPairs ? 'Only one price source is available for each item in this selection.'
        : 'Try a shorter search or clear your filters.';
      emptyLink.textContent = noSizes ? 'Show both prices' : noPairs ? 'Include single prices' : 'Clear filters';
      emptyLink.href = noSizes || noPairs ? url({...s,matched:false,compared:noSizes,item:''}) : location.pathname;
    }
    for (const select of filters) {
      select.value = s[select.dataset.filter];
      select.parentElement.classList.toggle('is-filtered', select.value !== 'all');
      pickers.get(select).sync();
    }
    $('#reset').hidden = !s.q && !s.compared && s.cafe === 'all' && s.kind === 'all' &&
      s.source === 'all' && s.sort === 'name' && s.dir === 'asc';
    for (const a of categories) {
      if (a.dataset.kind === s.kind) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
      a.href = url({...s,item:'',kind:a.dataset.kind});
    }
    for (const a of headers) {
      const markup = a.dataset.sort === 'markup';
      const active = markup ? sortingMarkup : s.sort === a.dataset.sort;
      const sort = active ? s.sort : a.dataset.sort;
      if (markup) {
        a.querySelector('.markup-unit').textContent = sort === 'diff' ? '$' : '%';
        a.setAttribute('aria-label', sort === 'diff' ? 'DoorDash markup in dollars' : 'DoorDash markup as a percentage');
        a.title = sort === 'diff' ? 'Sort by dollar difference' : 'Sort by percentage difference';
      }
      a.closest('th').setAttribute('aria-sort',active ? s.dir === 'asc' ? 'ascending' : 'descending' : 'none');
      a.querySelector('.sorting use').setAttribute('href',active ? '#asc' : '#sort');
      const descending = active ? s.dir === 'asc' : markup;
      a.href = url({...s,item:'',sort,dir:descending ? 'desc' : 'asc'});
    }
  }

  function navigate(dest, replace=false) {
    if (dest === location.pathname + location.search) return;
    history[replace ? 'replaceState' : 'pushState'](null,'',dest);
    render();
  }

  function revealItem() {
    if (!expanded) return;
    const bottom = expanded.nextElementSibling.getBoundingClientRect().bottom;
    const top = expanded.getBoundingClientRect().top;
    const header = $('thead').getBoundingClientRect().bottom;
    if (top < header || bottom > innerHeight) expanded.scrollIntoView({block:'start'});
  }

  function revealResults() {
    const table = $('table');
    if (table.getBoundingClientRect().top < 0) table.scrollIntoView({block:'start'});
  }

  function filter(changes, replace=false) {
    navigate(url({...state(),item:'',...changes}),replace);
    revealResults();
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const row = event.target.closest('tr[data-item]');
    const link = event.target.closest('a') || row?.querySelector('.item-link');
    if (!link?.matches('.item-link, #sources-toggle, [data-sort], [data-unit], .categories a, #reset, [data-reset]')) return;
    if (row && !window.getSelection().isCollapsed && !event.target.closest('a')) return;
    event.preventDefault();
    editingSearch = false;
    navigate(link.pathname + link.search);
    if (row) revealItem();
    else if (link !== sources) revealResults();
  });
  filters.forEach(select => select.addEventListener('change', () => filter({[select.dataset.filter]:select.value})));
  compared.addEventListener('change', () => filter({compared:compared.checked, matched:false}));
  matched.addEventListener('change', () => filter({matched:matched.checked}));
  search.addEventListener('input', () => {
    filter({q:search.value}, editingSearch);
    editingSearch = true;
  });
  search.addEventListener('blur', () => { editingSearch=false; });
  $('#search-form').addEventListener('submit', event => { event.preventDefault(); search.blur(); });
  $('#clear-search').addEventListener('click', () => { filter({q:''}); search.focus(); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && expanded && event.target.closest('tbody')) {
      const item = expanded.querySelector('.item-link');
      navigate(item.pathname + item.search);
      item.focus({preventScroll:true});
    }
    if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey &&
        !event.target.closest('input,textarea,select,[contenteditable],.search-select')) {
      event.preventDefault();
      search.focus();
      search.select();
    }
  });
  const topButton = $('#to-top');
  const updateTopButton = () => { topButton.hidden = window.scrollY < innerHeight; };
  topButton.addEventListener('click', () => {
    window.scrollTo(0,0);
    $('.back').focus({preventScroll:true});
  });
  window.addEventListener('scroll', updateTopButton, {passive:true});
  window.addEventListener('popstate', () => { editingSearch=false; render(); });
  render();
  revealItem();
  updateTopButton();
})();
