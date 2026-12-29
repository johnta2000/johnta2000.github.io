(() => {
  'use strict';
  const ENDPOINT = 'https://rapid-shark-565.convex.cloud';
  const $ = id => document.getElementById(id);
  let session, sessionId, mounted = false;
  let epoch = 0, version = 0, ready = false;
  let queued = null, saving = null, paused = false, lastDraft = null;

  let baseline, poll, watching = false;

  // Only rebase remote item edits. Other workspace changes and conflicting
  // edits to the same field still use the existing draft recovery flow.
  function mergeItems(base, local, remote) {
    if (!base?.trips || !local?.trips || !remote?.trips) return null;
    const shape = state => JSON.stringify(state, (key, value) => key === 'items' ? [] : value);
    if (shape(base) !== shape(remote) || JSON.stringify(base.template) !== JSON.stringify(remote.template)) return null;
    const merged = JSON.parse(JSON.stringify(local));
    for (const trip of remote.trips) {
      const old = base.trips.find(t => t.id === trip.id);
      const next = merged.trips.find(t => t.id === trip.id);
      if (!old || !next) return null;
      for (const section of trip.sections) {
        const before = old.sections.find(s => s.id === section.id);
        const after = next.sections.find(s => s.id === section.id);
        if (!before || !after) return null;
        for (const item of before.items) {
          const theirs = section.items.find(i => i.id === item.id);
          const ours = after.items.find(i => i.id === item.id);
          if (!theirs || !ours) {
            const kept = theirs || ours;
            if (kept && (kept.label !== item.label || kept.packed !== item.packed)) return null;
            if (!theirs) after.items = after.items.filter(i => i.id !== item.id);
            continue;
          }
          for (const key of ['label', 'packed']) {
            if (theirs[key] === item[key]) continue;
            if (ours[key] !== item[key] && ours[key] !== theirs[key]) return null;
            ours[key] = theirs[key];
          }
        }
        for (const item of section.items) {
          if (!before.items.some(i => i.id === item.id)) after.items.push(item);
        }
      }
    }
    return merged;
  }

  function schedule() {
    clearTimeout(poll);
    if (ready && watching && !document.hidden) {
      poll = setTimeout(refresh, 5000);
    }
  }

  async function refresh() {
    const generation = epoch, expected = version;
    if (!ready || !watching || document.hidden) return;
    try {
      if (queued || saving || paused) return;
      const result = await call('query', 'read', {}, session);
      if (generation !== epoch || version !== expected || queued || saving || paused) return;
      if (result.version > version && window.PackingApp.sync(result.state)) {
        baseline = result.state;
        version = result.version;
        message('save-status', 'Updated from the shared checklist.');
      }
    } catch { /* Keep the local view and retry on the next poll. */ }
    finally { if (generation === epoch) schedule(); }
  }

  function message(id, text) { $(id).textContent = text; }
  function clearPrivate() {
    clearTimeout(poll);
    watching = false; baseline = null;
    ready = false; queued = null; saving = null; paused = false; lastDraft = null;
    window.PackingApp.lock();
    $('app').hidden = true; $('add-trip').hidden = true;
    $('save-actions').hidden = true;
    message('save-status', '');
  }

  async function tokenFor(activeSession) {
    const token = await activeSession.getToken();
    try {
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.aud === 'convex' || (Array.isArray(payload.aud) && payload.aud.includes('convex'))) return token;
    } catch { /* Fall back to the site's named token template. */ }
    try { return await activeSession.getToken({ template: 'convex' }); } catch { return token; }
  }

  async function call(kind, name, args, activeSession) {
    const token = await tokenFor(activeSession);
    if (!token) throw Error('Sign in again to continue.');
    const response = await fetch(`${ENDPOINT}/api/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ path: `packing:${name}`, args }),
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json();
    if (!response.ok || result.status !== 'success') throw Error(result.errorMessage || 'The checklist service could not be reached.');
    return result.value;
  }

  function enqueue(state) {
    if (!ready || !session) throw Error('Sign in before saving.');
    queued = state; lastDraft = state;
    message('save-status', paused ? 'Changes have not been saved.' : 'Saving…');
    if (!paused) void flush();
  }

  function flush() {
    if (saving || !ready || !session || !queued) return;
    saving = saveQueue();
  }

  async function saveQueue() {
    const generation = epoch, activeSession = session;
    paused = false;
    $('save-actions').hidden = true; $('storage-error').hidden = true;
    try {
      let retries = 0;
      while (queued && generation === epoch) {
        const state = queued; queued = null;
        try {
          const result = await call('mutation', 'save', { state, expectedVersion: version }, activeSession);
          if (generation !== epoch) return;
          version = result.version;
          baseline = state;
          retries = 0;
        } catch (error) {
          if (generation !== epoch) return;
          if (watching && /changed on another device/i.test(error.message) && retries++ < 3) {
            const latest = await call('query', 'read', {}, activeSession).catch(() => null);
            if (generation !== epoch) return;
            const merged = latest && mergeItems(baseline, queued || state, latest.state);
            if (merged && window.PackingApp.sync(merged)) {
              baseline = latest.state;
              version = latest.version;
              queued = lastDraft = merged;
              continue;
            }
          }
          queued ||= state;
          lastDraft = queued;
          paused = true;
          message('storage-error', /changed on another device/i.test(error.message)
            ? 'Your checklist changed on another device. Download your unsaved list, then reload to review the saved version.'
            : 'Your changes could not be saved. Keep this page open and retry when your connection is back.');
          $('storage-error').hidden = false; $('save-actions').hidden = false;
          $('retry-save').hidden = /changed on another device/i.test(error.message);
          message('save-status', 'Changes have not been saved.');
          return;
        }
      }
      if (generation === epoch) {
        lastDraft = null;
        message('save-status', 'All changes saved. Available on your other devices.');
      }
    } finally { if (generation === epoch) saving = null; }
  }

  async function manageShare(name, args) {
    const generation = epoch;
    if (name === 'createShare') {
      // Wait for the trip and its latest edits, even if another save was in flight.
      await saving;
      if (queued || paused) throw Error('Unsaved changes');
      args = { ...args, expectedVersion: version };
    }
    if (!ready || !session || generation !== epoch) throw Error('Signed out');
    const result = await call(name === 'getShare' ? 'query' : 'mutation', name, args, session);
    if (generation === epoch && result?.editable) { watching = true; schedule(); }
    return result;
  }

  async function sessionChanged(state) {
    if (state.session === undefined) return;
    const id = state.session?.id || null;
    if (id === sessionId) return;
    sessionId = id; session = state.session || null;
    const generation = ++epoch;
    clearPrivate();
    $('gate').hidden = false; $('sign-out').hidden = !session; $('retry-auth').hidden = true;
    if (!session) {
      message('gate-message', 'Sign in with your John Ta account to open your packing lists.');
      $('sign-in').hidden = false;
      if (!mounted) {
        const returnUrl = location.origin + location.pathname;
        window.Clerk.mountSignIn($('sign-in'), {
          routing: 'hash', withSignUp: false, forceRedirectUrl: returnUrl,
          appearance: {
            variables: { colorPrimary: '#2349ce', colorBackground: '#ffffff', colorText: '#202329', borderRadius: '9px', fontFamily: '-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif' },
            elements: { cardBox: { boxShadow: 'none', maxWidth: '100%' } },
          },
        });
        mounted = true;
      }
      return;
    }
    if (mounted) { window.Clerk.unmountSignIn($('sign-in')); mounted = false; }
    $('sign-in').hidden = true;
    message('gate-message', 'Opening your packing lists…');
    try {
      const result = await call('query', 'read', {}, session);
      if (generation !== epoch) return;
      version = result.version; ready = true;
      baseline = result.state;
      watching = !!result.sharedTripIds?.length;
      schedule();
      message('save-status', 'All changes saved. Available on your other devices.');
      // Older deployments lack the share routes. Keep normal packing available during rollout.
      window.PackingApp.open({
        state: result.state, saveState: enqueue, sharedTripIds: result.sharedTripIds,
        manageShare: Array.isArray(result.sharedTripIds) ? manageShare : undefined,
      });
      $('gate').hidden = true; $('app').hidden = false; $('add-trip').hidden = false;
    } catch (error) {
      if (generation !== epoch) return;
      clearPrivate();
      message('gate-message', /not authorized/i.test(error.message)
        ? 'This account doesn’t have access. Only John Ta can open Packing for now.'
        : 'Your packing lists couldn’t load. Check your connection and try again.');
      $('retry-auth').hidden = false;
    }
  }

  $('retry-save').addEventListener('click', () => { paused = false; message('save-status', 'Saving…'); void flush(); });
  $('download-draft').addEventListener('click', () => {
    if (!ready || !lastDraft) return;
    const blob = new Blob([JSON.stringify(lastDraft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = 'packing-unsaved.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('retry-auth').addEventListener('click', () => {
    if (!window.Clerk?.session) { location.reload(); return; }
    sessionId = undefined;
    void sessionChanged({ session: window.Clerk.session });
  });
  $('sign-out').addEventListener('click', async () => {
    if ((saving || queued) && !window.confirm('Some changes have not been saved. Sign out and discard those unsaved changes?')) return;
    ++epoch; session = null; sessionId = undefined;
    clearPrivate(); $('gate').hidden = false;
    message('gate-message', 'Signing out…');
    try { await window.Clerk.signOut(); await sessionChanged({ session: null }); }
    catch { message('gate-message', 'Sign-out failed. Try again.'); }
  });
  window.addEventListener('beforeunload', event => { if (saving || queued) { event.preventDefault(); event.returnValue = ''; } });
  window.addEventListener('online', () => { if (paused && queued && !$('retry-save').hidden) { paused = false; void flush(); } });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  document.addEventListener?.('visibilitychange', () => {
    clearTimeout(poll);
    if (!document.hidden) void refresh();
  });

  async function start() {
    clearPrivate();
    try {
      await window.SiteAuth.connect(sessionChanged);
    } catch (error) {
      clearPrivate();
      message('gate-message', /Production Keys are only allowed/i.test(error.message)
        ? 'Open Packing on john-ta.com to sign in. Production sign-in is unavailable in this local preview.'
        : 'Sign-in couldn’t load. Check your connection and try again.');
      $('retry-auth').hidden = false;
    }
  }
  void start();
})();
