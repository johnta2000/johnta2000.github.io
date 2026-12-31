(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const API = 'https://rapid-shark-565.convex.cloud',
    FILE_API = 'https://rapid-shark-565.convex.site/payment-question-file';
  const stages = { open: 'Inbox', waiting: 'Waiting', resolved: 'Done', trash: 'Trash' };
  const isDeleted = (item) => item?.deletedAt !== undefined;
  const inQueue = (item, stage) =>
    stage === 'trash' ? isDeleted(item) : !isDeleted(item) && item.status === stage;
  const node = (tag, text, className) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (className) n.className = className;
    return n;
  };
  const button = (label, fn) => {
    const b = node('button', label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  const shareLinks = PaymentQuestionShareLinks.create({
    call: (kind, name, args) => call(kind, name, args, 'paymentQuestionSharing'),
    opened: () => {
      panel = 'share';
      setRoute(currentRoute());
    },
    closed: () => {
      if (panel === 'share') {
        panel = null;
        setRoute(currentRoute(), true);
      }
    },
    prepare: async () => {
      const target = current;
      if (!target || moving || navigating || isDeleted(target.item)) return null;
      if (!(await settle()) || current !== target || moving || navigating) return null;
      if (!target.item._id && !(await saveNote(true))) return null;
      return current === target ? target.item : null;
    },
  });
  const workspace = document.querySelector('.workspace'),
    listScroll = document.querySelector('.list-scroll');
  const attach = $('attach');
  const desktop = matchMedia('(min-width: 801px)');
  const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  const fullDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const imageCards = new Map(),
    rows = new Map();
  let oldest = false,
    searchKey = null,
    searches = {},
    noticeTimer,
    navigation = 0;
  let panel = null;
  let session = null,
    sessionId,
    epoch = 0,
    request = 0,
    viewRequest = 0,
    mounted = false,
    queue = 'open',
    notes = [],
    current = null,
    editor = null;
  let dirty = false,
    saving = null,
    saveTimer = null,
    saveAttempt = null,
    moving = false,
    uploading = false,
    draftKey = '',
    pendingFiles = [];
  let account = null,
    checkpoint = Promise.resolve(true),
    checkpointState = 'idle',
    draftStarted = false;
  let conflict = false,
    missingFiles = [],
    navigating = false,
    releaseDraftLock = null;
  const imageUrls = new Set(),
    recoveryCopies = new Map(),
    fileWrites = new Map();
  const drafts = PaymentQuestionDrafts;
  const signInMessage = 'Draft kept on this device. Sign in again to sync.';
  class SignInRequired extends Error {}

  function route() {
    const url = new URL(location.href);
    const value = (key) => url.searchParams.get(key) || '';
    const safeId = (key) => (/^[a-z0-9_-]{1,100}$/i.test(value(key)) ? value(key) : null);
    return {
      queue: Object.hasOwn(stages, value('queue')) ? value('queue') : 'open',
      note: safeId('note'),
      draft: safeId('draft'),
      oldest: value('sort') === 'oldest',
      searchKey: safeId('search'),
      panel: /^(history|earlier|share|image-([1-9]|1[0-9]|20))$/.test(value('panel')) ? value('panel') : null,
    };
  }
  function routeUrl({
    queue: stage = 'open',
    note = null,
    draft = null,
    panel: section = null,
    oldest: asc = oldest,
    searchKey: filter = searchKey,
  }) {
    const url = new URL(location.pathname, location.origin);
    if (stage !== 'open' || (!note && !draft)) url.searchParams.set('queue', stage);
    if (note) url.searchParams.set('note', note);
    if (draft) url.searchParams.set('draft', draft);
    if (asc) url.searchParams.set('sort', 'oldest');
    if (filter) url.searchParams.set('search', filter);
    if (section) url.searchParams.set('panel', section);
    return url;
  }
  function setRoute(view, replace = false) {
    const url = routeUrl(view);
    if (url.href !== location.href) history[replace ? 'replaceState' : 'pushState'](null, '', url);
  }
  function currentRoute() {
    return {
      queue,
      note: current?.item._id,
      draft: current && (!current.item._id || draftStarted) ? draftKey : null,
      panel,
      oldest,
      searchKey,
    };
  }
  function applyFilters(view) {
    delete $('search').dataset.editing;
    oldest = !!view.oldest;
    searchKey = view.searchKey || null;
    $('search').value = Object.hasOwn(searches, searchKey) ? searches[searchKey] : '';
    if (searchKey && !$('search').value) {
      searchKey = null;
      notice('That private search is unavailable on this device. Showing all notes.');
    }
  }
  function search() {
    const value = $('search').value;
    const continuing = Boolean(value && searchKey && $('search').dataset.editing);
    if (value) {
      if (!continuing) searchKey = crypto.randomUUID();
      $('search').dataset.editing = 'true';
      searches[searchKey] = value;
      // A copied URL can restore recent searches on this device without exposing a query.
      searches = Object.fromEntries(Object.entries(searches).slice(-24));
      void drafts.saveSearches(account, searches).catch(() => {
        if (account) notice('Couldn’t keep this search on this device.');
      });
    } else searchKey = null;
    setRoute(currentRoute(), continuing);
    listScroll.scrollTop = 0;
    renderQueue();
  }
  function syncPanel(section, scroll = false) {
    panel = section;
    if (panel !== 'share' && $('share-dialog').open) shareLinks.reset();
    for (const name of ['earlier', 'history']) {
      $(name).open = panel === name;
      if (scroll && $(name).open) $(name).scrollIntoView({ block: 'nearest' });
    }
    if (panel === 'share' && current?.item._id && !$('share-dialog').open && !isDeleted(current.item))
      $('share-note').click();
    if (!panel?.startsWith('image-')) $('image-dialog').close();
    else openLinkedImage();
  }
  function hasDraft() {
    return Boolean(current && (dirty || saveAttempt || pendingFiles.length || missingFiles.length));
  }
  function showCheckpoint(text = '') {
    const state = $('recovery-state');
    const failed = checkpointState === 'failed' && Boolean(text);
    state.textContent = text;
    state.classList.toggle('error', failed);
    const quiet = !failed && !$('save-state').classList.contains('error') && navigator.onLine;
    state.toggleAttribute('data-quiet', quiet);
    $('leave-draft').hidden = quiet || checkpointState !== 'kept' || conflict || !text;
  }
  function setConflict(value) {
    conflict = value;
    $('draft-conflict').hidden = !value;
    $('use-draft').textContent =
      isDeleted(current?.item) || current?.item.unavailable ? 'Save draft as a new note' : 'Use my draft';
  }
  function readDraftText() {
    let richText;
    try {
      richText = snapshot().richText;
    } catch {
      /* Keep text even if the server rejects its length or formatting. */
    }
    return { title: $('note-title').value, body: editor.element.innerText, richText };
  }

  function checkpointDraft({ updateRoute = true } = {}) {
    if (!account || !current || !editor || (!draftStarted && !hasDraft())) return Promise.resolve(true);
    const target = current,
      owner = account,
      key = draftKey,
      pending = hasDraft();
    draftStarted = pending;
    const view = route();
    if (updateRoute && (view.draft === key || (current.item._id && view.note === current.item._id))) {
      setRoute(currentRoute(), true);
    }
    const saved = {
      account: owner,
      key,
      noteId: current.item._id,
      updatedAt: Date.now(),
      ...(pending
        ? {
            version: current.item.version,
            stage: current.item.status,
            text: readDraftText(),
            dirty: Boolean(dirty || saveAttempt),
            attempt: saveAttempt,
            files: [...pendingFiles.map((file) => file.key), ...missingFiles],
          }
        : {}),
    };
    const memoryKey = owner + ':' + key;
    const copy = { ...saved, attachments: [...pendingFiles] };
    recoveryCopies.set(memoryKey, copy);
    checkpointState = pending ? 'writing' : 'idle';
    showCheckpoint(pending ? 'Keeping a recovery copy…' : '');
    const write = Promise.all([drafts.put(saved), ...pendingFiles.map((file) => fileWrites.get(file.key))]).then(
      () => {
        if (recoveryCopies.get(memoryKey) === copy) recoveryCopies.delete(memoryKey);
        if (checkpoint === write && current === target) {
          checkpointState = pending ? 'kept' : 'idle';
          showCheckpoint(pending ? 'Draft kept on this device.' : '');
        }
        return true;
      },
      () => {
        if (checkpoint === write && current === target) {
          checkpointState = 'failed';
          showCheckpoint(
            pending ? 'This device couldn’t keep a recovery copy. Keep this tab open until your changes sync.' : ''
          );
        }
        return false;
      }
    );
    checkpoint = write;
    return write;
  }
  function notice(text = '') {
    clearTimeout(noticeTimer);
    const bar = $('notice');
    bar.hidden = !text;
    bar.replaceChildren();
    if (!text) return;
    const close = button('×', () => notice());
    close.setAttribute('aria-label', 'Dismiss message');
    bar.append(node('span', text), close);
    if (/^(Note moved|Note restored|Up to date)/.test(text)) noticeTimer = setTimeout(() => notice(), 4500);
  }
  function errorText(e) {
    return (
      e?.message?.match(
        /(?:This question changed[^\n]*|This note is[^\n]*|This account is not authorized[^\n]*|Write a note[^\n]*|This note has[^\n]*|Invalid note[^\n]*|Unsupported note[^\n]*|Use an https[^\n]*|Enter [^\n]*|Screenshots must[^\n]*|A question can[^\n]*)/
      )?.[0] || 'Couldn’t save. Your edits are still here.'
    );
  }
  function savedState(text, error = false) {
    const state = $('save-state');
    state.textContent = text;
    state.classList.toggle('error', error);
    state.classList.toggle('pending', dirty || !!saveAttempt);
    $('save').title = error ? 'Retry saving changes' : 'Save note (⌘ / Ctrl + S)';
    $('save').setAttribute('aria-label', error ? 'Retry saving changes' : 'Save note');
    showCheckpoint($('recovery-state').textContent);
  }
  function clearUrls() {
    imageUrls.forEach((u) => URL.revokeObjectURL(u));
    imageUrls.clear();
    imageCards.clear();
  }
  async function token(current, refresh) {
    if (!current) throw new SignInRequired();
    const options = refresh ? { skipCache: true } : {};
    let result = await current.getToken(options);
    if (!result) throw new SignInRequired();
    try {
      const claims = JSON.parse(atob(result.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (claims.aud === 'convex' || claims.aud?.includes?.('convex')) return result;
    } catch {}
    try {
      result = (await current.getToken({ ...options, template: 'convex' })) || result;
    } catch {}
    return result;
  }
  async function authenticated(send) {
    const generation = epoch,
      activeSession = session;
    for (const refresh of [false, true]) {
      const bearer = await token(activeSession, refresh);
      if (generation !== epoch) throw Error('Session changed.');
      const result = await send(bearer);
      if (generation !== epoch) throw Error('Session changed.');
      if (!result.expired) return result.value;
    }
    throw new SignInRequired();
  }
  function rejectedSession(status, message) {
    return (
      status === 401 ||
      Boolean(account && /not authorized|unauthenticated|not authenticated|expired token/i.test(message || ''))
    );
  }
  function call(kind, name, args = {}, module = 'paymentQuestions') {
    return authenticated(async (bearer) => {
      const response = await fetch(`${API}/api/${kind}`, {
        method: 'POST',
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: JSON.stringify({ path: `${module}:${name}`, args, format: 'json' }),
      });
      if (response.status === 401) return { expired: true };
      const result = await response.json();
      if (rejectedSession(response.status, result.errorMessage)) return { expired: true };
      if (!response.ok || result.status !== 'success') throw Error(result.errorMessage || 'Request failed.');
      return { value: result.value };
    });
  }
  function fileRequest(id, options = {}) {
    return authenticated(async (bearer) => {
      const response = await fetch(`${FILE_API}?id=${encodeURIComponent(id)}`, {
        ...options,
        cache: 'no-store',
        signal: AbortSignal.timeout(60000),
        headers: { ...options.headers, Authorization: `Bearer ${bearer}` },
      });
      if (response.ok) return { value: response };
      const message = await response.text();
      if (rejectedSession(response.status, message)) return { expired: true };
      throw Error(message);
    });
  }
  function needsSignIn(error) {
    if (!(error instanceof SignInRequired)) return false;
    void sessionChanged({ session: null, reauth: true });
    return true;
  }
  function resetPrivate() {
    shareLinks.reset();
    ++request;
    ++viewRequest;
    ++navigation;
    rows.clear();
    searches = {};
    searchKey = null;
    oldest = false;
    panel = null;
    $('extra-state').replaceChildren();
    $('extra-state').hidden = true;
    $('edited').textContent = '';
    $('edited').removeAttribute('title');
    $('edited').removeAttribute('datetime');
    $('save-state').textContent = '';
    $('upload-state').textContent = '';
    $('note-stage').textContent = '';
    $('full-image').alt = 'Attached screenshot';
    workspace.classList.remove('show-note');
    fileWrites.clear();
    clearTimeout(saveTimer);
    notes = [];
    current = null;
    dirty = false;
    saving = null;
    saveAttempt = null;
    pendingFiles = [];
    moving = false;
    uploading = false;
    draftKey = '';
    releaseDraftLock?.();
    releaseDraftLock = null;
    navigating = false;
    account = null;
    draftStarted = false;
    checkpointState = 'idle';
    missingFiles = [];
    setConflict(false);
    showCheckpoint();
    $('recoveries').replaceChildren();
    editor?.clear();
    editor = null;
    $('editor-mount').replaceChildren();
    $('note-title').value = '';
    $('search').value = '';
    $('files').value = '';
    $('tickets').replaceChildren();
    $('screenshots').replaceChildren();
    $('events').replaceChildren();
    $('legacy-details').replaceChildren();
    $('note').hidden = true;
    $('placeholder').hidden = false;
    $('full-image').removeAttribute('src');
    $('image-dialog').close();
    $('delete-dialog').close();
    $('delete-name').textContent = '';
    $('delete-error').textContent = '';
    $('delete-confirm').disabled = false;
    $('delete-cancel').disabled = false;
    clearUrls();
    $('app').hidden = true;
    $('new').hidden = true;
    notice();
  }
  function visibleNotes(stage) {
    const q = $('search').value.trim().toLowerCase();
    return notes
      .filter(
        (n) =>
          inQueue(n, stage) &&
          (!q || [n.title, n.context, n.card, n.cardholder, n.payer, n.payee].join(' ').toLowerCase().includes(q))
      )
      .sort((a, b) => (oldest ? a.updatedAt - b.updatedAt : b.updatedAt - a.updatedAt));
  }
  function queueView(stage) {
    const first = desktop.matches && queue !== stage ? visibleNotes(stage)[0] : null;
    return { queue: stage, note: first?._id, oldest, searchKey };
  }
  function renderQueue() {
    for (const link of document.querySelectorAll('[data-queue]')) {
      const stage = link.dataset.queue;
      link.href = routeUrl(queueView(stage));
      link.setAttribute('aria-current', stage === queue ? 'page' : 'false');
      link.querySelector('span').textContent = notes.filter((n) => inQueue(n, stage)).length;
    }
    $('back').href = routeUrl({ queue });
    $('sort').classList.toggle('oldest', oldest);
    $('sort').title = oldest ? 'Oldest first. Switch to newest first' : 'Newest first. Switch to oldest first';
    $('sort').setAttribute('aria-label', $('sort').title);
    const visible = visibleNotes(queue),
      list = $('tickets');
    const keep = new Set(visible.map((n) => n._id));
    for (const [id, row] of rows)
      if (!keep.has(id)) {
        row.remove();
        rows.delete(id);
      }
    list.querySelector('.empty')?.remove();
    let cursor = list.firstChild;
    for (const n of visible) {
      let row = rows.get(n._id);
      if (!row) {
        row = node('a', undefined, 'ticket');
        row.dataset.id = n._id;
        row.append(node('strong'), node('time'), node('p'));
        row.onclick = (e) => follow(e, { queue, note: n._id, oldest, searchKey });
        rows.set(n._id, row);
      }
      const href = routeUrl({ queue, note: n._id }).href;
      if (row.href !== href) row.href = href;
      const selected = current?.item._id === n._id;
      row.classList.toggle('selected', selected);
      if (selected) row.setAttribute('aria-current', 'page');
      else row.removeAttribute('aria-current');
      const [title, time, preview] = row.children;
      const stamp = new Date(n.updatedAt),
        today = new Date();
      const date =
        stamp.toDateString() === today.toDateString()
          ? 'Today'
          : (stamp.getFullYear() === today.getFullYear() ? shortDate : fullDate).format(stamp);
      const body = (n.context || '').trim();
      const excerpt =
        (body.startsWith(n.title) ? body.slice(n.title.length).trim() : body) ||
        (n.amountCents != null ? '$' + (n.amountCents / 100).toFixed(2) : '');
      if (title.textContent !== n.title) title.textContent = n.title;
      if (time.textContent !== date) time.textContent = date;
      time.dateTime = stamp.toISOString();
      if (preview.textContent !== excerpt) preview.textContent = excerpt;
      preview.hidden = !excerpt;
      if (row !== cursor) list.insertBefore(row, cursor);
      cursor = row.nextSibling;
    }
    if (!visible.length) {
      const empty = node('div', undefined, 'empty');
      const searching = $('search').value.trim();
      empty.append(
        node(
          'strong',
          searching
            ? 'No matching notes'
            : {
                open: 'Inbox is clear',
                waiting: 'Nothing waiting',
                resolved: 'No completed notes',
                trash: 'Trash is empty',
              }[queue]
        )
      );
      if (searching)
        empty.append(
          button('Clear search', () => {
            $('search').value = '';
            search();
            $('search').focus();
          })
        );
      else
        empty.append(
          node(
            'p',
            {
              open: 'Start a note to track a charge or refund.',
              waiting: 'Move notes here while you wait for a reply.',
              resolved: 'Finished questions will appear here.',
              trash: 'Deleted notes can be restored here.',
            }[queue]
          )
        );
      list.append(empty);
    }
    $('placeholder').querySelector('h2').textContent = visible.length
      ? 'Select a note'
      : 'Start a payment question';
    $('placeholder').querySelector('p').textContent = visible.length
      ? 'Choose a note from the list or start a new one.'
      : 'Write a note or paste a screenshot to get started.';
  }
  async function refresh() {
    const serial = ++request,
      generation = epoch;
    const data = await call('query', 'list', { includeDeleted: true });
    if (serial !== request || generation !== epoch) return false;
    notes = data;
    return true;
  }
  function sizeTitle() {
    const title = $('note-title');
    if (!title.clientWidth) return;
    title.style.height = 'auto';
    title.style.height = title.scrollHeight + 'px';
  }
  function updateDate() {
    const item = current.item,
      stamp = new Date(item.updatedAt);
    $('edited').dateTime = stamp.toISOString();
    $('edited').textContent = item._id
      ? (isDeleted(item) ? 'Deleted ' : 'Updated ') + fullDate.format(stamp)
      : 'New note';
    $('edited').title = stamp.toLocaleString();
  }
  function snapshot() {
    const richText = RallyNoteRichText.normalizeRichText(RallyNoteEditor.fromDOM(editor.element));
    return { title: $('note-title').value.trim(), richText };
  }
  function touch() {
    if (!current || moving || navigating || (isDeleted(current.item) && !conflict)) return;
    dirty = true;
    if (!current.item._id) {
      renderStage();
      if ($('save').disabled && !conflict && !saveAttempt) {
        clearTimeout(saveTimer);
        dirty = false;
        void checkpointDraft();
        savedState('Saves as you write');
        return;
      }
    }
    void checkpointDraft();
    if (conflict) return;
    savedState(navigator.onLine ? 'Unsaved' : 'Offline · waiting to sync');
    clearTimeout(saveTimer);
    if (navigator.onLine) saveTimer = setTimeout(() => void saveNote(), 900);
  }
  function applyItem(item) {
    ++request;
    const index = notes.findIndex((n) => n._id === item._id);
    if (index < 0) notes.unshift(item);
    else notes[index] = item;
    renderQueue();
    updateDate();
  }
  async function saveNote(force = false) {
    clearTimeout(saveTimer);
    if (saving) return saving;
    if (conflict) return false;
    if (!current || !editor || isDeleted(current.item) || (!dirty && (!force || current.item._id))) return true;
    const generation = epoch,
      target = current;
    saving = Promise.resolve().then(async () => {
      try {
        // Keep edits made during a request; the next pass saves the latest snapshot.
        do {
          if (!saveAttempt) {
            const value = snapshot();
            saveAttempt = {
              ...value,
              requestKey: crypto.randomUUID(),
              ...(target.item._id ? { id: target.item._id, expectedVersion: target.item.version } : {}),
            };
          }
          const attempt = saveAttempt;
          dirty = false;
          savedState('Saving…');
          // Keep the last request key for idempotent retries, including after reauthentication.
          await checkpointDraft();
          if (generation !== epoch || current !== target) return false;
          const result = await call('mutation', 'saveNote', attempt);
          if (generation !== epoch || current !== target) return false;
          const body = RallyNoteRichText.richTextPlain(attempt.richText).trim();
          if (attempt.id && result.version > target.item.version) {
            target.events.push({
              kind: 'note-edit',
              text: target.item.context,
              createdAt: Date.now(),
              requestKey: attempt.requestKey,
            });
            renderHistory();
          }
          Object.assign(target.item, {
            _id: result.id,
            version: result.version,
            title: attempt.title || body.split('\n')[0].slice(0, 100) || 'Untitled note',
            context: body,
            richText: attempt.richText,
            updatedAt: Date.now(),
          });
          saveAttempt = null;
          if (!attempt.id) queue = 'open';
          applyItem(target.item);
          renderStage();
          // A retry may have sent an older snapshot after the user kept typing.
          try {
            dirty =
              JSON.stringify(snapshot()) !== JSON.stringify({ title: attempt.title, richText: attempt.richText });
          } catch {
            dirty = true;
          }
          await checkpointDraft();
          if (generation !== epoch || current !== target) return false;
        } while (dirty);
        savedState('Saved');
        return true;
      } catch (e) {
        if (generation === epoch && current === target) {
          dirty = true;
          if (needsSignIn(e)) return false;
          savedState(errorText(e), true);
          if (/another device|in Trash|Question not found/.test(e.message)) {
            setConflict(true);
            renderStage();
          }
          void checkpointDraft();
        }
        return false;
      } finally {
        if (generation === epoch && current === target) saving = null;
      }
    });
    return saving;
  }
  async function settle() {
    if (conflict || missingFiles.length) return false;
    if (!current || isDeleted(current.item)) return true;
    if (!(await saveNote())) return false;
    if (pendingFiles.length && !uploading) await uploadFiles();
    if (uploading || pendingFiles.length) {
      notice('Finish or retry the screenshot upload before switching notes.');
      return false;
    }
    // Edits made while waiting for a screenshot still belong to this note.
    return saveNote();
  }
  function mountNote(data, recovery = null, attachments = []) {
    clearTimeout(saveTimer);
    current = data;
    dirty = Boolean(recovery?.dirty);
    saving = null;
    saveAttempt = recovery?.attempt || null;
    draftKey = recovery?.key || crypto.randomUUID();
    draftStarted = Boolean(recovery?.text);
    checkpointState = 'idle';
    pendingFiles = attachments.filter(Boolean);
    missingFiles = recovery?.files?.filter((key) => !pendingFiles.some((file) => file.key === key)) || [];
    clearUrls();
    $('note').hidden = false;
    $('placeholder').hidden = true;
    workspace.classList.add('show-note');
    $('detail').scrollTop = 0;
    $('extra-state').hidden = true;
    $('extra-state').replaceChildren();
    $('history').open = false;
    $('earlier').open = false;
    const local = recovery?.text;
    const autoTitle = data.item.context?.split('\n')[0].slice(0, 100) || 'Untitled note';
    $('note-title').value =
      local?.title ?? (data.item.title === autoTitle && !isDeleted(data.item) ? '' : data.item.title || '');
    $('note-title').placeholder = 'Add a title';
    $('note-title').disabled = isDeleted(data.item);
    const input = node('textarea');
    input.id = 'note-body';
    input.placeholder = 'Write a note or paste a screenshot…';
    $('editor-mount').replaceChildren(input);
    editor = RallyNoteEditor.mount(
      input,
      local || { body: data.item.context || '', richText: data.item.richText }
    );
    editor.element.addEventListener('input', touch);
    $('editor-mount').querySelector('.rich-note-toolbar').append(attach);
    editor.setDisabled(isDeleted(data.item));
    updateDate();
    sizeTitle();
    editor.element.closest('.rich-note-editor').addEventListener('click', (e) => {
      if (e.target.closest('[data-command],[data-link-apply]')) queueMicrotask(touch);
    });
    setConflict(false);
    showCheckpoint();
    savedState(
      local
        ? 'Recovered draft'
        : isDeleted(data.item)
          ? 'In Trash'
          : data.item._id
            ? 'Saved'
            : 'Saves as you write'
    );
    renderStage();
    renderImages();
    renderHistory();
    renderQueue();
    renderLegacy();
  }
  function renderStage() {
    if (!current) return;
    const deleted = isDeleted(current.item),
      status = deleted ? 'trash' : current.item.status,
      locked = moving || navigating;
    $('note-stage').textContent = stages[status];
    $('note-stage').className = status;
    $('detail').classList.toggle('trashed', deleted);
    document.querySelector('.move-actions').hidden = deleted;
    attach.disabled = deleted || locked || conflict;
    const blank =
      !current.item._id &&
      !pendingFiles.length &&
      !$('note-title').value.trim() &&
      !editor.element.textContent.trim();
    $('save').disabled = deleted || locked || conflict || blank;
    $('share-note').hidden = deleted;
    $('share-note').disabled = locked || uploading || conflict || blank;
    $('delete-note').hidden = deleted || !current.item._id;
    $('delete-note').disabled = locked || uploading || conflict;
    $('restore-note').hidden = !deleted;
    $('restore-note').disabled = locked || conflict;
    for (const b of document.querySelectorAll('[data-move]')) {
      b.setAttribute('aria-pressed', String(b.dataset.move === status));
      b.disabled = locked || conflict || blank || b.dataset.move === status;
    }
  }
  function follow(event, view) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void changeView(view);
  }
  function noteLink(label, view) {
    const link = node('a', label);
    link.href = routeUrl(view);
    link.onclick = (event) => follow(event, { ...view, oldest, searchKey });
    return link;
  }
  function blankNote(stage = 'open') {
    return {
      item: {
        status: stage,
        title: '',
        context: '',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdBy: account,
        version: 0,
      },
      files: [],
      events: [],
    };
  }
  function lockDraft(owner, key) {
    if (!navigator.locks) return Promise.resolve(() => {});
    return new Promise((resolve, reject) => {
      navigator.locks
        .request('payment-question:' + owner + ':' + key, { ifAvailable: true }, (lock) => {
          if (!lock) {
            resolve(null);
            return;
          }
          return new Promise((release) => resolve(release));
        })
        .catch(reject);
    });
  }
  async function availableDrafts(owner) {
    const saved = await drafts.list(owner).catch(() => []);
    const records = new Map(saved.map((record) => [record.key, record]));
    for (const copy of recoveryCopies.values()) if (copy.account === owner) records.set(copy.key, copy);
    return records;
  }
  function renderRecoveries(records) {
    const list = $('recoveries');
    list.replaceChildren();
    for (const record of [...records.values()]
      .filter((value) => value.text)
      .sort((a, b) => b.updatedAt - a.updatedAt)) {
      if (record.key === draftKey) continue;
      const title = record.text.title.trim() || record.text.body.split('\n')[0].slice(0, 100) || 'Untitled note';
      const link = noteLink(title, { queue: record.stage, note: record.noteId, draft: record.key });
      const row = node('p');
      row.append(link);
      list.append(row);
    }
    $('recovery-list').hidden = !list.childElementCount;
  }
  // The list already contains the whole note. Only history and attachments
  // need a second read. Never replace an editor that has changed in the meantime.
  async function loadExtras(target) {
    const id = target.item._id,
      generation = epoch;
    const active = () => current === target && generation === epoch;
    const state = $('extra-state');
    state.hidden = true;
    const timer = setTimeout(() => {
      if (active()) {
        state.textContent = 'Loading screenshots and history…';
        state.hidden = false;
      }
    }, 450);
    try {
      const data = await call('query', 'detail', { id, includeDeleted: true });
      if (!active()) return;
      if (!data?.item) throw Error('Question not found.');
      state.hidden = true;
      target.files = mergeFiles(data.files, target.files);
      const newer = data.item.version > target.item.version;
      if (newer && !hasDraft() && !saving && !moving && !uploading) {
        const position = $('detail').scrollTop;
        queue = isDeleted(data.item) ? 'trash' : data.item.status;
        applyItem(data.item);
        mountNote(data, { key: draftKey });
        setRoute(currentRoute(), true);
        syncPanel(panel);
        $('detail').scrollTop = position;
        return;
      }
      if (data.item.version >= target.item.version) target.events = data.events;
      else
        target.events = [
          ...data.events,
          ...target.events.filter(
            (event) => !data.events.some((other) => other.requestKey && event.requestKey === other.requestKey)
          ),
        ];
      renderHistory();
      renderImages();
      if (panel === 'history') $('history').scrollIntoView({ block: 'nearest' });
    } catch (error) {
      if (!active() || needsSignIn(error)) return;
      state.replaceChildren(
        node('span', 'Couldn’t load screenshots and history. '),
        button('Retry', () => void loadExtras(target))
      );
      state.hidden = false;
    } finally {
      clearTimeout(timer);
    }
  }
  async function openRoute(view, { freshDraft = false } = {}) {
    const previous = currentRoute();
    const serial = ++viewRequest,
      generation = epoch,
      owner = account;
    const selected = () => generation === epoch && serial === viewRequest;
    function revert() {
      if (!current) return;
      queue = previous.queue;
      panel = previous.panel;
      applyFilters(previous);
      renderQueue();
      setRoute(previous, true);
    }
    navigating = true;
    editor?.setDisabled(true);
    $('note-title').disabled = true;
    renderStage();
    try {
      const records = await availableDrafts(owner);
      if (!selected()) return false;
      if (view.queue !== queue) listScroll.scrollTop = 0;
      queue = view.queue;
      panel = view.panel || null;
      applyFilters(view);
      let record = view.draft ? records.get(view.draft) : null;
      if (freshDraft) {
        record = { account: owner, key: view.draft, stage: view.queue, updatedAt: Date.now() };
        const memoryKey = owner + ':' + record.key;
        recoveryCopies.set(memoryKey, record);
        try {
          await drafts.put(record);
          recoveryCopies.delete(memoryKey);
        } catch {}
        if (!selected()) return false;
      }
      // A create response can be lost after the server stores the note.
      const created =
        record?.attempt &&
        !record.attempt.id &&
        notes.find((note) => note.requestKey === record.attempt.requestKey);
      const noteId = record?.noteId || view.note || created?._id;
      if (!noteId && !record) {
        clearSelected();
        renderRecoveries(records);
        if (view.draft) notice('This draft is unavailable for this account on this device.');
        return true;
      }
      let data = blankNote(record?.text ? record.stage : 'open');
      const cached = noteId && !record?.text && notes.find((n) => n._id === noteId);
      if (cached) data.item = { ...cached };
      else if (noteId) {
        try {
          data = await call('query', 'detail', { id: noteId, includeDeleted: true });
          if (!data?.item) throw Error('Question not found.');
        } catch (error) {
          if (!record?.text || !/Question not found/.test(error.message)) throw error;
          data.item._id = noteId;
          data.item.unavailable = true;
        }
      }
      if (!selected()) return false;
      const attachments = await Promise.all(
        (record?.files || []).map(
          async (key) =>
            record.attachments?.find((file) => file.key === key) ||
            (await drafts.getFile(owner, record.key, key).catch(() => null))
        )
      );
      if (!selected()) return false;
      const nextKey = record?.text || !noteId ? view.draft : crypto.randomUUID();
      if (nextKey !== draftKey || !releaseDraftLock) {
        const release = await lockDraft(owner, nextKey);
        if (!selected()) {
          release?.();
          return false;
        }
        if (!release) {
          revert();
          renderRecoveries(records);
          notice('This draft is open in another tab. Close that tab to continue here.');
          return false;
        }
        releaseDraftLock?.();
        releaseDraftLock = release;
      }
      if (!record?.text) {
        queue = isDeleted(data.item) ? 'trash' : data.item.status;
        mountNote(data, { key: nextKey });
        setRoute(currentRoute(), true);
        renderRecoveries(records);
        if (cached) void loadExtras(data);
        if (noteId && desktop.matches) rows.get(noteId)?.scrollIntoView({ block: 'nearest' });
        return true;
      }
      const remoteVersion = data.item.version;
      const acknowledged =
        record.attempt &&
        ((data.item.requestKey === record.attempt.requestKey && remoteVersion === 1) ||
          data.events.some(
            (event) => event.requestKey === record.attempt.requestKey && event.savedVersion === remoteVersion
          ));
      const diverged =
        data.item.unavailable ||
        isDeleted(data.item) ||
        Boolean(noteId && remoteVersion !== record.version && !acknowledged);
      data.item.version = record.version;
      queue = isDeleted(data.item) ? 'trash' : data.item.status;
      mountNote(data, record, attachments);
      setRoute(currentRoute(), true);
      renderRecoveries(records);
      if (diverged) {
        setConflict(true);
        renderStage();
        savedState('Review your recovered draft', true);
      } else if (pendingFiles.length) void uploadFiles();
      else if (dirty) void saveNote();
      if (missingFiles.length)
        notice('Some screenshots couldn’t be recovered. Paste them again or remove the missing attachments.');
      else if (!diverged) notice();
      return true;
    } catch (error) {
      if (selected() && !needsSignIn(error)) {
        revert();
        notice('Couldn’t open this note. Check your connection and try again.');
      }
      return false;
    } finally {
      if (selected()) {
        navigating = false;
        editor?.setDisabled(isDeleted(current?.item));
        $('note-title').disabled = isDeleted(current?.item);
        renderStage();
        if (current) syncPanel(panel, true);
      }
    }
  }
  async function changeView(
    view,
    { focus = false, fromHistory = false, freshDraft = false, keepLocal = false } = {}
  ) {
    if (!account) return false;
    const serial = ++navigation,
      generation = epoch,
      previous = currentRoute();
    const next = { oldest, searchKey, ...view };
    if (fromHistory) {
      if ($('delete-dialog').open && !moving) $('delete-dialog').close();
      $('image-dialog').close();
    }
    if (
      !navigating &&
      next.note === previous.note &&
      (next.draft || null) === previous.draft &&
      next.queue === previous.queue
    ) {
      if (!fromHistory) setRoute(next);
      applyFilters(next);
      renderQueue();
      syncPanel(next.panel || null, true);
      return true;
    }
    if (!fromHistory && routeUrl(next).href === location.href && !navigating) return true;
    const allowed =
      fromHistory || conflict || keepLocal ? await checkpointDraft({ updateRoute: !fromHistory }) : await settle();
    if (generation !== epoch || serial !== navigation) return false;
    if (!allowed || moving) {
      if (fromHistory) setRoute(previous, true);
      return false;
    }
    notice();
    shareLinks.reset();
    if (!fromHistory) setRoute(next);
    const opened = await openRoute(next, { freshDraft });
    if (opened && focus) editor?.focus();
    return opened;
  }
  function newNote() {
    return changeView(
      { queue: 'open', searchKey: null, draft: crypto.randomUUID() },
      { focus: true, freshDraft: true }
    );
  }
  async function resolveConflict(useDraft) {
    const generation = epoch,
      target = current,
      key = draftKey;
    try {
      const id = target.item._id;
      if (!useDraft) {
        await changeView({ queue, note: target.item.unavailable ? null : id });
        return;
      }
      let latest;
      try {
        latest = (await call('query', 'detail', { id, includeDeleted: true })).item;
      } catch (error) {
        if (!/Question not found/.test(error.message)) throw error;
      }
      if (generation !== epoch || target !== current) return;
      if (!latest || isDeleted(latest)) {
        target.item = blankNote().item;
        target.events = [];
        target.files = [];
        clearUrls();
        $('screenshots').replaceChildren();
        renderLegacy();
        renderHistory();
        renderImages();
        editor.setDisabled(false);
        $('note-title').disabled = false;
      } else {
        target.item = latest;
      }
      setConflict(false);
      renderStage();
      saveAttempt = null;
      dirty = true;
      queue = target.item.status;
      setRoute({ queue, note: target.item._id, draft: key }, true);
      await checkpointDraft();
      if (generation !== epoch || target !== current) return;
      if (pendingFiles.length) void uploadFiles();
      else void saveNote();
    } catch (error) {
      if (generation === epoch && !needsSignIn(error)) notice(errorText(error));
    }
  }
  async function move(status) {
    if (!current || moving || navigating || isDeleted(current.item)) return;
    const generation = epoch,
      target = current;
    moving = true;
    editor.setDisabled(true);
    $('note-title').disabled = true;
    renderStage();
    try {
      if (!(await saveNote(!target.item._id))) return;
      if (generation !== epoch || current !== target) return;
      const result = await call('mutation', 'move', {
        id: target.item._id,
        status,
        expectedVersion: target.item.version,
        requestKey: crypto.randomUUID(),
      });
      if (generation !== epoch || current !== target) return;
      target.item.status = status;
      target.item.version = result.version;
      target.item.updatedAt = Date.now();
      target.events.push({ kind: status, text: '', createdAt: Date.now() });
      queue = status;
      setRoute(currentRoute(), true);
      applyItem(target.item);
      renderHistory();
      savedState(`Moved to ${stages[status]}`);
    } catch (e) {
      if (generation === epoch && !needsSignIn(e))
        notice(
          /another device|in Trash/.test(e.message)
            ? errorText(e)
            : 'Couldn’t move this note. Refresh to check its status and try again.'
        );
    } finally {
      if (generation === epoch) {
        moving = false;
        editor?.setDisabled(false);
        $('note-title').disabled = false;
        renderStage();
      }
    }
  }
  function renderLegacy() {
    const t = current.item;
    const rows = [
      ['Charge', t.amountCents == null ? '' : `$${(t.amountCents / 100).toFixed(2)}`],
      ['Date', t.transactionDate],
      ['Cardholder', t.cardholder],
      ['Card', t.card],
      ['Who owes', t.payer],
      ['Who gets paid', t.payee],
      ['Expected', t.expectedCents == null ? '' : `$${(t.expectedCents / 100).toFixed(2)}`],
      ['Received', t.receivedCents ? `$${(t.receivedCents / 100).toFixed(2)}` : ''],
      ['Follow up', t.followUp],
    ].filter(([, v]) => v);
    $('earlier').hidden = !rows.length;
    $('earlier').open = false;
    $('legacy-details').replaceChildren(...rows.map(([k, v]) => node('p', `${k}: ${v}`)));
  }
  function renderHistory() {
    $('events').replaceChildren();
    for (const e of [...current.events].sort((a, b) => b.createdAt - a.createdAt)) {
      const label =
        e.kind === 'note-edit'
          ? 'Previous note'
          : stages[e.kind]
            ? `Moved to ${stages[e.kind]}`
            : e.kind === 'payment'
              ? 'Earlier repayment'
              : 'Earlier update';
      const p = node('p');
      p.append(node('strong', label), node('time', new Date(e.createdAt).toLocaleString()));
      if (e.text) p.append(node('span', e.text));
      $('events').append(p);
    }
    if (!current.events.length) $('events').append(node('p', 'No earlier edits.'));
  }
  function mergeFiles(...groups) {
    const unique = new Map();
    for (const file of groups.flat()) unique.set(file.requestKey || file._id, file);
    return [...unique.values()];
  }
  // Attachments are append-only. Use their position so the link also works
  // for a just-uploaded image, without publishing the upload request key.
  function openLinkedImage() {
    if (!panel?.startsWith('image-')) return;
    const index = Number(panel.slice(6)) - 1;
    const img = $('screenshots').children[index]?.querySelector('img');
    if (!img) return;
    $('full-image').src = img.src;
    $('full-image').alt = img.alt;
    if (!$('image-dialog').open) {
      img.parentElement.focus({ preventScroll: true });
      $('image-dialog').showModal();
    }
  }
  function closeImage() {
    $('image-dialog').close();
    if (panel?.startsWith('image-')) {
      panel = null;
      setRoute(currentRoute(), true);
    }
  }
  function previewImage(card, file, url) {
    const preview = button('', () => {
      panel = 'image-' + ([...$('screenshots').children].indexOf(card) + 1);
      setRoute(currentRoute());
      openLinkedImage();
    });
    preview.className = 'screenshot-preview';
    preview.setAttribute('aria-label', 'Enlarge ' + file.name);
    const img = node('img');
    img.src = url;
    img.alt = file.name;
    preview.append(img);
    const caption = node('figcaption');
    caption.append(
      node('span', file.name, 'screenshot-name'),
      node('span', 'Saved · click to enlarge', 'screenshot-status')
    );
    card.className = 'screenshot';
    card.replaceChildren(preview, caption);
    openLinkedImage();
  }
  function renderImages() {
    $('remove-missing').hidden = !missingFiles.length;
    $('upload-state').textContent = pendingFiles.length
      ? uploading
        ? 'Uploading screenshot…'
        : 'Your screenshot is still here. Retry the upload below.'
      : '';
    // Keep the exact preview and its dimensions when the upload is acknowledged.
    const files = mergeFiles(
      current.files,
      pendingFiles.map(({ key, file }) => ({ requestKey: key, file }))
    );
    $('jump').hidden = !files.length;
    for (const entry of files) {
      const key = entry.requestKey || entry._id;
      let card = imageCards.get(key);
      if (!card) {
        card = node('figure', 'Loading screenshot…', 'screenshot-loading');
        imageCards.set(key, card);
        $('screenshots').append(card);
        if (entry.file) {
          const url = URL.createObjectURL(entry.file);
          imageUrls.add(url);
          previewImage(card, entry.file, url);
        } else void loadImage(entry, card);
      }
      const status = card.querySelector('.screenshot-status');
      if (!status) continue;
      status.textContent = entry.file
        ? uploading
          ? 'Uploading…'
          : 'Not uploaded yet'
        : 'Saved · click to enlarge';
      card.querySelector('.screenshot-retry')?.remove();
      if (entry.file && !uploading && !conflict) {
        const action = button('Retry upload', () => void uploadFiles());
        action.className = 'screenshot-retry';
        status.after(action);
      }
    }
  }
  async function loadImage(file, card) {
    const generation = epoch,
      target = current;
    const active = () => generation === epoch && target === current && card.isConnected;
    try {
      card.textContent = 'Loading screenshot…';
      const response = await fileRequest(file._id),
        blob = await response.blob();
      if (!active()) return;
      const url = URL.createObjectURL(blob);
      imageUrls.add(url);
      const img = node('img');
      img.src = url;
      await img.decode();
      if (active()) previewImage(card, file, url);
    } catch (e) {
      if (!active() || needsSignIn(e)) return;
      card.replaceChildren(button('Retry loading screenshot', () => void loadImage(file, card)));
    }
  }
  async function addFiles(files) {
    if (navigating) {
      notice('Wait for the note to open, then add the screenshot again.');
      return;
    }
    if (isDeleted(current?.item) || moving || conflict) return;
    if (!current && !(await newNote())) return;
    if (!current) return;
    const owner = account,
      key = draftKey;
    for (const file of files) {
      if (
        !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
        !file.size ||
        file.size > 8 * 1024 * 1024
      ) {
        notice('Choose a PNG, JPEG, or WebP screenshot under 8 MB.');
        continue;
      }
      if (current.files.length + pendingFiles.length >= 20) {
        notice('A note can have up to 20 screenshots.');
        break;
      }
      const attachment = { file, key: crypto.randomUUID() };
      pendingFiles.push(attachment);
      const write = drafts.addFile(owner, key, attachment);
      fileWrites.set(attachment.key, write);
      void write.catch(() => {});
    }
    void checkpointDraft();
    renderImages();
    await uploadFiles();
  }
  async function uploadFiles() {
    if (uploading || !current || isDeleted(current.item) || conflict || !pendingFiles.length) return;
    const generation = epoch,
      target = current,
      owner = account,
      key = draftKey;
    const selected = () => generation === epoch && current === target;
    uploading = true;
    renderStage();
    renderImages();
    try {
      if (!(await saveNote(!target.item._id)) || !selected()) return;
      while (pendingFiles.length) {
        const attachment = pendingFiles[0];
        if (!selected()) return;
        const { file, key: requestKey } = attachment;
        $('upload-state').textContent = 'Uploading screenshot…';
        await fileRequest(target.item._id, {
          method: 'POST',
          headers: {
            'Content-Type': file.type,
            'X-File-Name': encodeURIComponent(file.name),
            'X-Request-Key': requestKey,
          },
          body: file,
        });
        if (!selected()) return;
        target.files = mergeFiles(target.files, [{ requestKey, name: file.name }]);
        pendingFiles = pendingFiles.filter((entry) => entry !== attachment);
        // If the acknowledgement was lost, the server can safely accept the same upload key again.
        const originalWrite = fileWrites.get(requestKey);
        fileWrites.delete(requestKey);
        if (await checkpointDraft()) {
          await originalWrite?.catch(() => {});
          void drafts.removeFile(owner, key, requestKey).catch(() => {});
        }
      }
      if (!selected()) return;
      notice();
    } catch (error) {
      if (selected() && !needsSignIn(error))
        notice('Your note is saved, but a screenshot didn’t upload. Click Retry upload below the preview.');
    } finally {
      if (selected()) {
        uploading = false;
        renderStage();
        renderImages();
      }
    }
  }
  function clearSelected() {
    clearTimeout(saveTimer);
    releaseDraftLock?.();
    releaseDraftLock = null;
    current = null;
    dirty = false;
    saving = null;
    saveAttempt = null;
    pendingFiles = [];
    missingFiles = [];
    draftKey = '';
    draftStarted = false;
    checkpointState = 'idle';
    uploading = false;
    setConflict(false);
    showCheckpoint();
    editor?.clear();
    editor = null;
    clearUrls();
    $('editor-mount').replaceChildren();
    $('screenshots').replaceChildren();
    $('note-title').value = '';
    $('note').hidden = true;
    $('placeholder').hidden = false;
    workspace.classList.remove('show-note');
    panel = null;
    renderQueue();
  }
  $('delete-note').onclick = () => {
    if (!current || moving || uploading) return;
    $('delete-name').textContent = current.item.title;
    $('delete-error').textContent = '';
    $('delete-note').focus({ preventScroll: true });
    $('delete-dialog').showModal();
  };
  $('delete-cancel').onclick = () => $('delete-dialog').close();
  $('delete-dialog').addEventListener('cancel', (e) => {
    if (moving) e.preventDefault();
  });
  $('delete-confirm').onclick = async () => {
    if (!current || moving) return;
    const generation = epoch,
      target = current;
    moving = true;
    editor.setDisabled(true);
    $('note-title').disabled = true;
    $('delete-confirm').disabled = true;
    $('delete-cancel').disabled = true;
    renderStage();
    try {
      if (!(await settle())) {
        $('delete-error').textContent = 'Save the note and finish any screenshot uploads before deleting.';
        return;
      }
      if (generation !== epoch || current !== target) return;
      const result = await call('mutation', 'moveToTrash', {
        id: target.item._id,
        expectedVersion: target.item.version,
      });
      if (generation !== epoch || current !== target) return;
      Object.assign(target.item, { deletedAt: Date.now(), version: result.version, updatedAt: Date.now() });
      applyItem(target.item);
      $('delete-dialog').close();
      setRoute({ queue }, true);
      clearSelected();
      notice('Note moved to Trash. Open Trash to restore it.');
    } catch (e) {
      if (generation === epoch && !needsSignIn(e)) $('delete-error').textContent = errorText(e);
    } finally {
      if (generation === epoch) {
        moving = false;
        $('delete-confirm').disabled = false;
        $('delete-cancel').disabled = false;
        if (current) {
          editor?.setDisabled(isDeleted(current.item));
          $('note-title').disabled = isDeleted(current.item);
          renderStage();
        }
      }
    }
  };
  $('restore-note').onclick = async () => {
    if (!current || moving) return;
    const generation = epoch,
      target = current;
    moving = true;
    renderStage();
    try {
      const result = await call('mutation', 'restore', {
        id: target.item._id,
        expectedVersion: target.item.version,
      });
      if (generation !== epoch || current !== target) return;
      delete target.item.deletedAt;
      target.item.version = result.version;
      target.item.updatedAt = Date.now();
      queue = target.item.status;
      applyItem(target.item);
      mountNote(target, { key: draftKey });
      setRoute(currentRoute());
      notice('Note restored.');
    } catch (e) {
      if (generation === epoch) notice(errorText(e));
    } finally {
      if (generation === epoch) {
        moving = false;
        renderStage();
      }
    }
  };
  $('note-title').oninput = () => {
    sizeTitle();
    touch();
  };
  $('note-title').onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      editor.focus();
    }
  };
  new ResizeObserver(sizeTitle).observe($('detail'));
  document.fonts.ready.then(sizeTitle);
  $('new').onclick = () => void newNote();
  $('empty-new').onclick = () => void newNote();
  $('save').onclick = () => void saveNote(true);
  $('search').oninput = search;
  $('search').onblur = () => delete $('search').dataset.editing;
  $('sort').onclick = () => {
    oldest = !oldest;
    listScroll.scrollTop = 0;
    setRoute(currentRoute());
    renderQueue();
  };
  $('search').onkeydown = (e) => {
    if (e.key === 'Enter') $('tickets').querySelector('a')?.click();
  };
  document.addEventListener('keydown', (e) => {
    if (!account || e.isComposing || e.altKey || document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && current) {
      e.preventDefault();
      if (!$('save').disabled) void saveNote(true);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.target.closest('input,textarea,[contenteditable=true]')) return;
    if (e.key === '/' && (desktop.matches || !current)) {
      e.preventDefault();
      $('search').focus();
    }
    if (e.key === 'Escape' && current) $('back').click();
    const row = e.target.closest('.ticket');
    if (row && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      (e.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling)?.focus();
    }
  });
  document.addEventListener('selectionchange', () => {
    if (!editor || isDeleted(current?.item)) return;
    const selected = editor.element.contains(getSelection()?.anchorNode);
    for (const b of $('editor-mount').querySelectorAll('[data-command]')) {
      const cmd = b.dataset.command;
      if (cmd === 'unlink' || cmd === 'link') continue;
      b.setAttribute('aria-pressed', String(selected && document.queryCommandState(cmd)));
    }
    $('editor-mount')
      .querySelector('[data-command=unlink]')
      .classList.toggle('linked', !!(selected && getSelection().anchorNode?.parentElement?.closest('a')));
  });
  for (const name of ['history', 'earlier']) {
    $(name).querySelector('summary').onclick = (e) => {
      e.preventDefault();
      syncPanel(panel === name ? null : name, true);
      setRoute(currentRoute());
    };
  }
  for (const dialog of document.querySelectorAll('dialog')) {
    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.target === dialog &&
        (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      );
    };
    let startedOutside = false;
    dialog.onpointerdown = (e) => {
      startedOutside = outside(e);
    };
    dialog.onclick = (e) => {
      if (startedOutside && outside(e)) {
        if (dialog.id === 'share-dialog') shareLinks.close();
        else if (dialog.id === 'image-dialog') closeImage();
        else if (!moving) dialog.close();
      }
      startedOutside = false;
    };
  }
  $('leave-draft').onclick = () => void changeView({ queue }, { keepLocal: true });
  $('use-draft').onclick = () => void resolveConflict(true);
  $('view-saved').onclick = () => void resolveConflict(false);
  $('remove-missing').onclick = () => {
    missingFiles = [];
    renderImages();
    notice();
    void checkpointDraft();
  };
  document
    .querySelectorAll('[data-queue]')
    .forEach((link) => (link.onclick = (e) => follow(e, queueView(link.dataset.queue))));
  document.querySelectorAll('[data-move]').forEach((b) => (b.onclick = () => void move(b.dataset.move)));
  $('back').onclick = (e) => follow(e, { queue, oldest, searchKey });
  $('refresh').onclick = async () => {
    if (navigating || moving || $('refresh').disabled) return;
    const target = current,
      generation = epoch;
    $('refresh').disabled = true;
    $('refresh').setAttribute('aria-busy', 'true');
    try {
      if (!(await settle()) || generation !== epoch || current !== target) return;
      if (!(await refresh())) return;
      renderQueue();
      if (current === target && !hasDraft() && !moving && !navigating) {
        if (target?.item._id) await loadExtras(target);
        if (!target) {
          const records = await availableDrafts(account);
          if (generation === epoch && !current) renderRecoveries(records);
        }
      }
    } catch (e) {
      if (generation === epoch && !needsSignIn(e)) notice('Couldn’t refresh your notes. Please try again.');
    } finally {
      $('refresh').disabled = false;
      $('refresh').removeAttribute('aria-busy');
    }
  };
  attach.onclick = () => $('files').click();
  $('files').onchange = () => {
    void addFiles([...$('files').files]);
    $('files').value = '';
  };
  $('close-image').onclick = closeImage;
  $('image-dialog').oncancel = (event) => {
    event.preventDefault();
    closeImage();
  };
  $('jump').onclick = () => $('editor-mount').scrollIntoView({ block: 'start' });
  document.addEventListener(
    'paste',
    (e) => {
      if (!account || $('app').hidden || document.querySelector('dialog[open]')) return;
      const files = [...e.clipboardData.items]
        .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
        .map((i) => i.getAsFile())
        .filter(Boolean);
      if (files.length) {
        e.preventDefault();
        e.stopPropagation();
        void addFiles(files);
      }
    },
    true
  );
  document.addEventListener('dragover', (e) => {
    if (account && [...e.dataTransfer.types].includes('Files')) {
      e.preventDefault();
      $('detail').classList.add('dragging');
    }
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) $('detail').classList.remove('dragging');
  });
  document.addEventListener('drop', (e) => {
    if (!account || !e.dataTransfer.files.length) return;
    e.preventDefault();
    $('detail').classList.remove('dragging');
    void addFiles([...e.dataTransfer.files]);
  });
  window.addEventListener('popstate', () => void changeView(route(), { fromHistory: true }));
  window.addEventListener('beforeunload', (e) => {
    if ((hasDraft() && checkpointState !== 'kept') || [...recoveryCopies.values()].some((copy) => copy.text)) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  async function sessionChanged(state) {
    if (state.session === undefined || (state.session?.id || null) === sessionId) return;
    const unsynced = hasDraft(),
      release = releaseDraftLock;
    releaseDraftLock = null;
    const finishing = unsynced ? checkpointDraft() : checkpoint;
    checkpoint = finishing.finally(() => release?.());
    session = state.session;
    sessionId = session?.id || null;
    const generation = ++epoch;
    resetPrivate();
    $('gate').hidden = false;
    $('sign-out').hidden = !session;
    $('retry-auth').hidden = true;
    $('reauth').hidden = true;
    $('sign-in').hidden = true;
    if (!session) {
      $('gate-message').textContent = state.reauth
        ? 'Your session ended. Sign in again to continue.'
        : 'Sign in to open your notes.';
      $('reauth').hidden = !state.reauth;
      $('sign-in').hidden = Boolean(state.reauth);
      if (!state.reauth && !mounted) {
        window.Clerk.mountSignIn($('sign-in'), {
          routing: 'hash',
          withSignUp: false,
          forceRedirectUrl: location.search ? routeUrl(route()).href : location.origin + location.pathname,
          appearance: { variables: { colorPrimary: '#2349ce' } },
        });
        mounted = true;
      }
      if (unsynced) {
        const kept = await finishing;
        if (generation === epoch)
          $('gate-message').textContent = kept
            ? signInMessage
            : 'This device couldn’t keep a recovery copy. Keep this tab open and sign in again to recover your draft.';
      }
      return;
    }
    if (mounted) {
      window.Clerk.unmountSignIn($('sign-in'));
      mounted = false;
    }
    $('gate-message').textContent = 'Opening your notes…';
    try {
      const [verified] = await Promise.all([call('query', 'verify'), refresh(), checkpoint]);
      if (generation !== epoch) return;
      account = verified.email;
      const privateSearches = await drafts.searches(account).catch(() => ({}));
      if (generation !== epoch) return;
      searches = privateSearches;
      const view = route();
      applyFilters(view);
      if (desktop.matches && !view.note && !view.draft && !location.search)
        view.note = visibleNotes('open')[0]?._id;
      $('gate').hidden = true;
      $('app').hidden = false;
      $('new').hidden = false;
      renderQueue();
      await openRoute(view);
    } catch (error) {
      if (generation !== epoch || needsSignIn(error)) return;
      $('gate-message').textContent = /not authorized/.test(error.message)
        ? 'This account doesn’t have access. Use your approved email.'
        : 'Your notes couldn’t load. Try again.';
      $('retry-auth').hidden = false;
    }
  }
  async function signOut() {
    try {
      await window.Clerk.signOut();
      await sessionChanged({ session: null });
    } catch {
      notice('Sign-out failed. Try again.');
    }
  }
  $('sign-out').onclick = () => void signOut();
  $('reauth').onclick = async () => {
    // The provider may still show the old session after the API rejects it.
    sessionId = undefined;
    await signOut();
  };
  $('retry-auth').onclick = () => location.reload();
  window.addEventListener('offline', () => {
    clearTimeout(saveTimer);
    if (account && hasDraft()) savedState('Offline · waiting to sync');
  });
  window.addEventListener('online', () => {
    if (!account || conflict) return;
    if (pendingFiles.length) void uploadFiles();
    else if (dirty) void saveNote();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && hasDraft()) void checkpointDraft();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
  async function start() {
    try {
      await window.SiteAuth.connect(sessionChanged);
    } catch {
      resetPrivate();
      $('gate').hidden = false;
      $('gate-message').textContent = 'Sign-in couldn’t load. Check your connection and try again.';
      $('retry-auth').hidden = false;
    }
  }
  void start();
})();
