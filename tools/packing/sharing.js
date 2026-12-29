window.PackingSharing = (sharedTripIds, request) => {
  'use strict';
  const $ = id => document.getElementById(id);
  const dialog = $('share-dialog'), url = $('share-url'), status = $('share-status');
  const create = $('share-create'), copy = $('share-copy'), controls = $('share-controls');
  const shared = new Set(sharedTripIds);
  const description = $('share-description'), editDescription = description.textContent;
  const session = new AbortController();
  const on = (element, event, handler) => element.addEventListener(event, handler, { signal: session.signal });
  let current, pending;

  function label(button, id) {
    button.textContent = shared.has(id) ? 'Shared' : 'Share';
    button.classList.toggle('is-shared', shared.has(id));
  }

  function clear() {
    current = null;
    url.value = status.textContent = $('share-name').textContent = '';
    controls.hidden = create.hidden = true;
  }

  async function update(action) {
    const view = current;
    const { trip, button } = view;
    controls.hidden = create.hidden = true;
    description.textContent = editDescription;
    url.value = '';
    status.textContent = { getShare: 'Checking link…', createShare: 'Creating link…', revokeShare: 'Stopping sharing…', setShareEditing: 'Updating access…' }[action];
    try {
      // Reopening the dialog while a write finishes must show its result.
      if (pending) await pending.catch(() => {});
      if (current !== view || !dialog.open) return;
      const args = { tripId: trip.id };
      if (action === 'getShare') args.details = true;
      if (action === 'setShareEditing') {
        args.token = view.token;
        args.editable = !view.editable;
      }
      if (action === 'createShare') {
        if (!view.legacy) args.editable = true;
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        args.token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      }
      if (action === 'revokeShare') args.token = view.token;
      pending = request(action, args);
      let result;
      try {
        result = await pending;
      } catch (error) {
        // The original read-only service rejects the new details parameter.
        // Retry only the read, never a mutation that may have succeeded.
        if (action !== 'getShare' || current !== view || !dialog.open || session.signal.aborted) throw error;
        pending = request('getShare', { tripId: trip.id });
        result = await pending;
        view.legacy = true;
      }
      const token = typeof result === 'string' ? result : result?.token;
      if (session.signal.aborted) return;
      if (token) shared.add(trip.id);
      else shared.delete(trip.id);
      label(button, trip.id);
      if (current !== view || !dialog.open) return;
      view.token = token;
      $('share-editing').hidden = !!view.legacy;
      create.textContent = view.legacy ? 'Create view-only link' : 'Create edit link';
      if (view.legacy) description.textContent = 'Only viewing is available while shared editing rolls out. Reopen this dialog after the update.';
      if (token) {
        view.editable = !!result.editable;
        $('share-editing').textContent = view.editable ? 'Switch to view only' : 'Allow editing';
        url.value = location.origin + '/tools/packing/shared/#' + token;
        controls.hidden = false;
        status.textContent = view.legacy ? 'Anyone with this link can view this trip.' : view.editable ? 'Anyone with this link can edit the checklist.' : 'This link is view-only. Allow editing to give everyone with this link access to edit.';
        if (action === 'setShareEditing') $('share-editing').focus();
        if (action === 'createShare') copy.focus();
      } else {
        create.hidden = false;
        status.textContent = action === 'revokeShare' ? 'Sharing stopped. The old link no longer works.' : 'Only you can see this list.';
        if (action === 'revokeShare') create.focus();
      }
    } catch (error) {
      if (current !== view || !dialog.open) return;
      status.textContent = /unsaved changes/i.test(error.message)
        ? 'Save your changes before creating a link. Close this window and retry the save.'
        : /changed on another device/i.test(error.message)
          ? 'This list changed on another device. Reload to review the latest version.'
          : 'Couldn’t confirm sharing. Reopen this window to check the link.';
    } finally {
      pending = null;
    }
  }

  on($('share-editing'), 'click', () => update('setShareEditing'));
  on(create, 'click', () => update('createShare'));
  on($('share-revoke'), 'click', () => update('revokeShare'));
  on(url, 'click', () => url.select());
  on(copy, 'click', async () => {
    const view = current, value = url.value;
    try {
      await navigator.clipboard.writeText(value);
      if (current === view && value === url.value) status.textContent = 'Link copied.';
    } catch {
      if (current !== view || value !== url.value) return;
      url.focus();
      url.select();
      status.textContent = 'Copy the selected link to share it.';
    }
  });

  on($('share-close'), 'click', () => dialog.close());
  on(dialog, 'close', () => { if (!dialog.open) clear(); });

  return {
    button(trip) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'share-trip';
      button.setAttribute('aria-haspopup', 'dialog');
      label(button, trip.id);
      button.addEventListener('click', () => {
        current = { trip, button };
        $('share-name').textContent = trip.name;
        button.focus({ preventScroll: true });
        dialog.showModal();
        void update('getShare');
      });
      return button;
    },
    lock() {
      session.abort();
      if (dialog.open) dialog.close();
      clear();
      shared.clear();
    },
  };
};
