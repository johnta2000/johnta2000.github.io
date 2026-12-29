// Convex is authoritative. Only keep unacknowledged edits in this tab.
function createStandupRecovery(panel, fields, canEdit, onRestore) {
  let account, view;

  function clearView() {
    view = null;
    panel.replaceChildren();
    panel.hidden = true;
  }

  function start(email, teamId) {
    clearView();
    const viewer = email?.trim().toLowerCase();
    account = viewer && teamId ? [viewer, teamId] : null;
  }

  function readEditors() {
    return Object.fromEntries(fields.map(name => [name, getEditorHtml(els[name])]));
  }

  function storageWarning() {
    if (!panel.querySelector(".recovery-warning")) {
      const warning = document.createElement("p");
      warning.className = "recovery-warning";
      warning.textContent = "Draft backup unavailable. Keep this tab open until your changes save.";
      panel.append(warning);
    }
    panel.hidden = false;
  }

  function load(context) {
    clearView();
    if (!account || !context?.personName || !context.standupDate) return;
    const key = "standups:unsaved:v1:" + JSON.stringify([...account, context.personName, context.standupDate]);
    const base = readEditors();
    view = { key, context, base, pending: [] };
    try {
      const records = JSON.parse(sessionStorage.getItem(key) || "[]");
      if (!records.length) return;
      for (const record of records) {
        const draft = {};
        for (const name of fields) {
          const change = record?.[name];
          if (typeof change?.base !== "string" || typeof change.html !== "string") continue;
          const html = sanitizeRichText(change.html);
          // A save may have landed while the page was reloading.
          if (html !== base[name]) draft[name] = { base: change.base, html };
        }
        if (Object.keys(draft).length) view.pending.push(draft);
      }
      showDrafts();
      update(context);
    } catch {
      storageWarning();
    }
  }

  function update(context = view?.context) {
    if (!view || context !== view.context) return;
    const current = readEditors();
    const changes = {};
    for (const name of fields) {
      if (current[name] !== view.base[name]) changes[name] = { base: view.base[name], html: current[name] };
    }
    // Keep unresolved drafts separate from edits made after a reload.
    const records = [...view.pending];
    if (Object.keys(changes).length) records.push(changes);
    try {
      if (records.length) sessionStorage.setItem(view.key, JSON.stringify(records));
      else sessionStorage.removeItem(view.key);
      panel.querySelector(".recovery-warning")?.remove();
      panel.hidden = !view.pending.length;
    } catch {
      storageWarning();
    }
  }

  function saved(context, payload) {
    if (!view || context.personName !== view.context.personName || context.standupDate !== view.context.standupDate) return;
    // An older request can finish while newer changes are waiting to save.
    view.base = payload;
    update(view.context);
  }

  function showDrafts() {
    panel.replaceChildren();
    panel.hidden = !view.pending.length;
    for (const draft of view.pending) {
      const { context } = view;
      const names = Object.keys(draft);
      const message = document.createElement("p");
      const preview = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "Review unsaved changes";
      preview.append(summary);
      for (const name of names) {
        const label = document.createElement("strong");
        label.textContent = name === "dailyNotes" ? "Team notes" : COMMENT_FIELD_LABELS[name].split(" /")[0];
        const content = document.createElement("div");
        content.className = "recovery-preview";
        content.innerHTML = draft[name].html || "<em>Cleared</em>";
        preview.append(label, content);
      }
      const actions = document.createElement("div");
      actions.className = "recovery-actions";
      const restore = document.createElement("button");
      restore.type = "button";
      restore.textContent = "Restore draft";
      const discard = document.createElement("button");
      discard.type = "button";
      discard.textContent = "Discard draft";
      actions.append(restore, discard);
      panel.append(message, preview, actions);
      function canRestore() {
        const safe = names.every(name => getEditorHtml(els[name]) === draft[name].base);
        restore.hidden = !safe;
        message.textContent = safe
          ? "You have unsaved changes in this tab."
          : "This update has changed. Copy any edits you need from your draft into the update below.";
        if (!safe) preview.open = true;
        return safe;
      }
      canRestore();
      function resolve(apply) {
        if (context !== view?.context || !canEdit(context)) return;
        const index = view.pending.indexOf(draft);
        if (index < 0 || (apply && !canRestore())) return;
        view.pending.splice(index, 1);
        if (apply) {
          for (const name of names) setEditorHtml(els[name], draft[name].html);
        }
        showDrafts();
        if (apply) onRestore();
        else update(context);
      }
      restore.onclick = () => resolve(true);
      discard.onclick = () => resolve(false);
    }
  }

  return { start, load, update, saved, clearView };
}

window.DaybookRecovery = createStandupRecovery(
  document.getElementById("daybookRecovery"), ["yesterday", "today", "blockers", "notes"],
  context => context === activeEntryContext && personEditingAvailable && !spotlightMode,
  () => {
    renderItemComments();
    updateSpotlightSections();
    queueAutosave();
  }
);
window.TeamNotesRecovery = createStandupRecovery(
  document.getElementById("teamNotesRecovery"), ["dailyNotes"],
  context => context.standupDate === activeDailyNotesDate && els.dailyNotes.isContentEditable,
  () => queueDailyNotesAutosave()
);
