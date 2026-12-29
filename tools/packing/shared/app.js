(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const remaining = $('remaining'), editor = $('editor'), name = $('item-name');
  const unavailable = 'This link is invalid or no longer shared. Ask the owner for a new link.';
  let trip, loadedToken, timer, generation = 0, target, queue = [];

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function closeEditor() {
    if (editor.open) {
      editor.close();
      if (trip && target) focusKey('edit-' + (target.itemId || target.sectionId));
    }
    target = null;
    name.value = $('edit-error').textContent = $('editor-title').textContent = '';
    $('save').disabled = $('remove').disabled = name.disabled = false;
  }

  function editButton(section, item) {
    const button = node('button', item ? 'Edit' : '+ Add item', item ? 'edit' : 'add');
    button.setAttribute('aria-label', item ? 'Edit ' + item.label : 'Add item to ' + section.name);
    button.dataset.key = 'edit-' + (item || section).id;
    button.addEventListener('click', () => {
      target = { sectionId: section.id };
      if (item) Object.assign(target, { itemId: item.id, previous: item.label, packed: item.packed });
      $('editor-title').textContent = item ? 'Edit item' : 'Add to ' + section.name;
      $('remove').hidden = !item;
      $('save').textContent = item ? 'Save' : 'Add';
      name.value = item?.label || '';
      editor.showModal();
      name.select();
    });
    return button;
  }

  function render() {
    const focused = document.activeElement?.dataset.key;
    const filter = remaining.getAttribute('aria-pressed') === 'true';
    const sections = document.createDocumentFragment();
    const pending = new Map(queue.filter(q => q.action === 'check').map(q => [q.itemId, q.packed]));
    const packed = item => pending.get(item.id) ?? item.packed;
    let total = 0, count = 0;
    for (const section of trip.sections) {
      const { items } = section, done = items.filter(packed).length;
      total += items.length;
      count += done;
      if ((filter && done === items.length) || (!trip.editable && !items.length)) continue;
      const block = node('section'), title = node('h2', section.name);
      title.append(node('small', done + ' / ' + items.length));
      block.append(title);
      const list = node('ul');
      for (const item of items) {
        if (filter && packed(item)) continue;
        const row = node('li'), label = node('label'), input = node('input');
        input.type = 'checkbox';
        input.checked = packed(item);
        input.disabled = !trip.editable;
        if (trip.editable) {
          input.dataset.key = item.id;
          input.addEventListener('change', () => {
            const next = row.nextElementSibling?.querySelector('input')?.dataset.key;
            enqueue({ action: 'check', sectionId: section.id, itemId: item.id, previous: item.label, packed: input.checked });
            if (filter) focusKey(next);
          });
        }
        label.append(input, node('span', item.label));
        row.append(label);
        if (trip.editable) row.append(editButton(section, item));
        list.append(row);
      }
      if (list.children.length) block.append(list);
      if (trip.editable) block.append(editButton(section));
      sections.append(block);
    }
    if (filter && count === total) sections.append(node('p', 'Everything is packed.'));
    else if (!total) sections.prepend(node('p', 'This list has no items yet.'));
    $('name').textContent = trip.name;
    $('progress').max = total || 1;
    $('progress').value = count;
    $('count').textContent = count + ' of ' + total + ' packed';
    $('hint').textContent = !trip.editable ? 'View only' : queue.length ? 'Saving…' : 'Everyone with this link edits the same checklist.';
    $('sections').replaceChildren(sections);
    $('list').hidden = false;
    if (focused) focusKey(focused);
  }

  function focusKey(key) {
    const control = Array.from($('sections').querySelectorAll('[data-key]')).find(el => el.dataset.key === key);
    (control || remaining).focus({ preventScroll: true });
  }

  function clear(message) {
    generation++;
    clearTimeout(timer);
    queue = [];
    trip = loadedToken = null;
    closeEditor();
    $('list').hidden = true;
    $('name').textContent = $('count').textContent = $('hint').textContent = '';
    $('sections').replaceChildren();
    $('progress').value = 0;
    $('progress').max = 1;
    remaining.setAttribute('aria-pressed', 'false');
    $('status').textContent = message;
    $('retry').hidden = true;
  }

  function schedule() {
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(refresh, trip?.editable ? 5000 : 30000);
  }

  function request(token, edit) {
    return fetch('https://rapid-shark-565.convex.site/packing-share', {
      headers: { 'X-Packing-Token': token, ...(edit ? { 'Content-Type': 'application/json' } : {}) },
      ...(edit ? { method: 'POST', body: JSON.stringify(edit) } : {}),
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  }

  async function refresh() {
    if (queue.length) return;
    const id = ++generation, token = location.hash.slice(1);
    clearTimeout(timer);
    if (!/^[a-f0-9]{64}$/.test(token)) return clear(unavailable);
    $('retry').hidden = true;
    try {
      const response = await request(token);
      if (id !== generation) return;
      if (response.status === 404) return clear(unavailable);
      if (!response.ok) throw Error();
      const data = await response.json();
      if (id !== generation) return;
      $('status').textContent = '';
      loadedToken = token;
      if (!data.editable) closeEditor();
      if (JSON.stringify(data) !== JSON.stringify(trip)) {
        trip = data;
        render();
      }
    } catch {
      if (id !== generation) return;
      if (trip && editor.open) {
        $('edit-error').textContent = 'Unable to refresh. Check your connection before saving.';
      } else clear('Couldn’t load the list. Check your connection and try again.');
      $('retry').hidden = false;
    }
    schedule();
  }

  function enqueue(edit) {
    if (!trip?.editable || loadedToken !== location.hash.slice(1)) return;
    queue.push(edit);
    render();
    if (queue.length === 1) void save();
  }

  async function save() {
    const id = ++generation, token = loadedToken;
    clearTimeout(timer);
    $('status').textContent = '';
    while (queue.length) {
      const edit = queue[0];
      try {
        const response = await request(token, edit);
        if (id !== generation) return;
        if (response.status === 404) return clear(unavailable);
        if (response.status === 403 || response.status === 409) {
          queue = [];
          closeEditor();
          await refresh();
          if (trip && generation === id + 1) $('status').textContent = 'The list or access changed. Review the latest list before trying again.';
          return;
        }
        if (!response.ok) throw Error();
        const data = await response.json();
        if (id !== generation) return;
        trip = data;
        queue.shift();
        if (edit.action !== 'check') closeEditor();
        render();
      } catch {
        if (id !== generation) return;
        queue = [];
        const warning = 'Couldn’t confirm your changes. Check the list before trying again.';
        $('status').textContent = warning;
        if (editor.open) {
          $('edit-error').textContent = warning;
          $('save').disabled = $('remove').disabled = name.disabled = false;
        }
        render();
        break;
      }
    }
    schedule();
  }

  function submit(action) {
    if (!target || name.disabled) return;
    const { sectionId, itemId, previous, packed } = target;
    const label = name.value.trim();
    if (action !== 'remove' && !label) { name.focus(); return; }
    if (action === 'rename' && label === previous) return closeEditor();
    $('save').disabled = $('remove').disabled = name.disabled = true;
    enqueue({ action, sectionId, itemId, previous, ...(action === 'remove' ? { packed } : { label }) });
  }

  $('edit-form').addEventListener('submit', event => {
    event.preventDefault();
    if (target) submit(target.itemId ? 'rename' : 'add');
  });
  $('remove').addEventListener('click', () => {
    if (target && window.confirm('Remove “' + target.previous + '” for everyone?')) submit('remove');
  });
  function dismiss() {
    if (name.disabled) return;
    if (name.value !== (target?.previous || '') && !window.confirm('Discard your unsaved changes?')) return;
    closeEditor();
  }
  function outside(event) {
    const box = editor.getBoundingClientRect();
    return event.target === editor && (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom);
  }
  let backdrop = false;
  editor.addEventListener('pointerdown', event => { backdrop = event.button === 0 && outside(event); });
  editor.addEventListener('click', event => {
    if (backdrop && outside(event)) dismiss();
    backdrop = false;
  });
  $('cancel').addEventListener('click', dismiss);
  editor.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  remaining.addEventListener('click', () => {
    remaining.setAttribute('aria-pressed', String(remaining.getAttribute('aria-pressed') !== 'true'));
    render();
  });
  $('retry').addEventListener('click', refresh);
  window.addEventListener('beforeunload', event => { if (queue.length) { event.preventDefault(); event.returnValue = ''; } });
  window.addEventListener('hashchange', () => { clear('Opening shared list…'); refresh(); });
  window.addEventListener('pagehide', () => clear('Opening shared list…'));
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else refresh();
  });
  refresh();
})();
