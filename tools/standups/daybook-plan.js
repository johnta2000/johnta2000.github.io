// Review a prior plan against the active editors, without changing the prior log.
window.DaybookPlan = (() => {
  let plan;
  const inserted = new WeakMap();
  const createdLists = new WeakSet();

  function taskKey(item) {
    // Keep links and subtask boundaries distinct even when their visible labels match.
    const parts = [];
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) parts.push(node.data);
      else if (node.nodeName === "LI") parts.push("\u0000");
      else if (node.matches("br, p, div")) parts.push(" ");
      else if (node.matches("a[href]")) parts.push(" " + node.getAttribute("href") + " ");
    }
    return normalizeItemText(parts.join(""));
  }

  function readTasks(html) {
    const template = document.createElement("template");
    template.innerHTML = sanitizeRichText(html);
    const tasks = [];
    // Legacy entries may be plain lines, paragraphs or browser-created divs.
    // Retain each complete list item so children stay with their parent.
    function collect(container) {
      let line = document.createElement("li");
      function finishLine() {
        // Pasted Slack and older text entries can have literal bullet glyphs.
        const first = line.firstChild;
        if (first?.nodeType === Node.TEXT_NODE) first.data = first.data.replace(/^\s*[•◦▪*-]\s+/, "");
        if (line.textContent.trim()) tasks.push(line);
        line = document.createElement("li");
      }
      for (const node of [...container.childNodes]) {
        if (node.nodeName === "LI") {
          finishLine();
          if (node.textContent.trim()) tasks.push(node);
        } else if (["UL", "OL", "DIV", "P"].includes(node.nodeName)) {
          finishLine();
          collect(node);
        } else if (node.nodeName === "BR") {
          finishLine();
        } else {
          line.append(node);
        }
      }
      finishLine();
    }
    collect(template.content);
    // Older Slack pastes often start with a standalone section label.
    if (tasks.length > 1 && /^(today|things to do|to[ -]?do):$/i.test(tasks[0].textContent.trim())) {
      tasks.shift();
    }
    return tasks;
  }

  function canEdit() {
    return personEditingAvailable && !spotlightMode && !isHydrating &&
      activeEntryContext === plan.context && els.personName.value === plan.context.personName &&
      els.date.value === plan.context.standupDate && els.today.isContentEditable && els.yesterday.isContentEditable;
  }

  function destinations() {
    const linked = new Map();
    const remaining = [];
    const origins = new Set(plan.tasks.map(task => task.origin));
    for (const editor of [els.yesterday, els.today]) {
      for (const item of readTasks(editor.innerHTML)) {
        for (const row of [item, ...item.querySelectorAll("li[data-plan-origin]")]) {
          const origin = row.dataset.planOrigin;
          if (origins.has(origin) && row.textContent.trim()) linked.set(origin, editor);
        }
        if (!origins.has(item.dataset.planOrigin)) remaining.push({ key: taskKey(item), editor });
      }
    }

    // Reserve transfers before comparing text. An edited row cannot also
    // satisfy a second task, even if both tasks started with the same label.
    const placements = plan.tasks.map(task => linked.get(task.origin));
    plan.legacy = new Map();
    function matchRows(matches) {
      plan.tasks.forEach((task, i) => {
        if (placements[i]) return;
        const index = remaining.findIndex(row => matches(row.key, task.key));
        if (index < 0) return;
        const [{ key, editor }] = remaining.splice(index, 1);
        placements[i] = editor;
        plan.legacy.set(editor.id + ":" + key, task.origin);
      });
    }
    matchRows((key, original) => key === original);
    // Older transfers have no origin. Accept added bracketed status notes,
    // but don't treat a shared phrase or a different link as the same task.
    const annotations = /^\s*(?:\[[^\]\n]+\]\s*)+$/;
    matchRows((key, original) => {
      const start = key.indexOf(original);
      if (start < 0) return false;
      const prefix = key.slice(0, start);
      const suffix = key.slice(start + original.length);
      return (!prefix || annotations.test(prefix)) && (!suffix || annotations.test(suffix));
    });
    return placements;
  }

  function beforeEdit(event) {
    if (!plan?.legacy?.size || !canEdit()) return;
    const item = getCurrentListItem();
    if (!item || item.dataset.planOrigin || !event.currentTarget.contains(item)) return;
    // Link a pre-existing match only as it's edited, never during page load.
    const origin = plan.legacy.get(event.currentTarget.id + ":" + taskKey(item));
    if (origin) item.dataset.planOrigin = origin;
  }

  function afterSplit(editor) {
    // Enter clones the LI attributes. Only the original task keeps its link,
    // including when Enter at the start creates a blank row above it.
    const seen = new Map();
    for (const item of editor.querySelectorAll("li[data-plan-origin]")) {
      const origin = item.dataset.planOrigin;
      const previous = seen.get(origin);
      if (previous?.textContent.trim()) {
        delete item.dataset.planOrigin;
      } else {
        if (previous) delete previous.dataset.planOrigin;
        seen.set(origin, item);
      }
    }
  }

  function undoable(task, editor) {
    const addition = inserted.get(task);
    if (!addition || !editor?.contains(addition.item)) return false;
    // Never undo someone’s subsequent edits or remove newly nested children.
    return !addition.item.nextElementSibling?.matches("ul, ol") && addition.item.outerHTML === addition.snapshot;
  }

  function transfer(tasks, editor) {
    const checklist = editor === els.today;
    let list = editor.lastChild;
    const reuse = list?.nodeName === "UL" && list.classList.contains("check-list") === checklist;
    if (!reuse) {
      list = document.createElement("ul");
      if (checklist) setListChecklist(list, true);
      createdLists.add(list);
      editor.append(list);
    }
    for (const task of tasks) {
      const item = task.source.cloneNode(true);
      item.dataset.planOrigin = task.origin;
      if (checklist) item.dataset.checked = "false";
      else delete item.dataset.checked;
      list.append(item);
      inserted.set(task, { item, snapshot: item.outerHTML });
    }
    plan.selecting = false;
    plan.selected.clear();
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function undo(task, editor) {
    if (!undoable(task, editor)) return;
    const { item } = inserted.get(task);
    const list = item.parentElement;
    item.remove();
    if (createdLists.has(list) && !list.hasChildNodes()) list.remove();
    inserted.delete(task);
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function command(label, action, index) {
    const button = element("button", "plan-" + action, label);
    button.type = "button";
    button.dataset.planAction = action;
    if (action === "done") button.title = "Add to Yesterday";
    if (action === "undo") button.setAttribute("aria-label", "Undo transfer");
    if (index !== undefined) button.dataset.task = index;
    return button;
  }

  function actions(index) {
    const group = element("div", "plan-actions");
    group.append(command("Done", "done", index), command("Carry to Today", "carry", index));
    return group;
  }

  function taskRow(task, index, editor, editable) {
    const row = element("div", editor ? "plan-row reviewed-task" : "plan-row");
    const content = element("div", "plan-text");
    content.append(...task.source.cloneNode(true).childNodes);
    if (task.source.dataset.checked === "true" && !editor) {
      content.prepend(element("span", "plan-checked", "Checked previously"));
    }
    if (editor) {
      const label = editor === els.today ? "In Today" : "In Yesterday";
      const receipt = element("div", "plan-receipt", label);
      if (editable && undoable(task, editor)) receipt.append(command("Undo", "undo", index));
      row.append(content, receipt);
    } else if (editable && plan.selecting) {
      const box = element("input", "plan-pick");
      box.type = "checkbox";
      box.checked = plan.selected.has(task);
      box.dataset.task = index;
      box.setAttribute("aria-label", "Select " + normalizeItemText(task.source.textContent));
      row.classList.add("select-task");
      row.addEventListener("click", event => {
        if (!event.target.closest("a, input") && !window.getSelection()?.toString()) box.click();
      });
      row.append(box, content);
    } else {
      row.append(content);
      if (editable) row.append(actions(index));
    }
    return row;
  }

  function updateSelection() {
    const count = plan.selected.size;
    const group = plan.host.querySelector(".plan-bulk");
    if (!group) return;
    group.querySelectorAll("button").forEach(button => { button.disabled = count === 0; });
    group.querySelector(".plan-carry").textContent = count ? "Carry to Today (" + count + ")" : "Carry to Today";
  }

  function refresh() {
    if (!plan?.host.isConnected || !plan.context) return;
    const editable = canEdit();
    const placements = destinations();
    const signature = placements.map((editor, i) => editor ? editor.id + undoable(plan.tasks[i], editor) : "");
    const state = JSON.stringify([editable, plan.selecting, signature]);
    if (state === plan.state) return;
    plan.state = state;
    const pending = document.createDocumentFragment();
    const reviewed = document.createDocumentFragment();
    plan.tasks.forEach((task, index) => {
      const editor = placements[index];
      if (editor) plan.selected.delete(task);
      const row = taskRow(task, index, editor, editable);
      (editor ? reviewed : pending).append(row);
    });
    const count = pending.childElementCount;
    const heading = element("div", "plan-heading");
    const title = count ? count + " to review" : plan.tasks.length ? "All reviewed" : "No tasks in this plan.";
    heading.append(element("h3", "plan-count", title));
    if (count && editable) heading.append(command(plan.selecting ? "Cancel" : "Select", "select"));
    plan.host.replaceChildren(heading, pending);
    if (count && plan.selecting && editable) {
      const group = actions();
      group.classList.add("plan-bulk");
      plan.host.append(group);
      updateSelection();
    }
    if (reviewed.childElementCount) {
      plan.host.append(element("h4", "plan-reviewed", "Reviewed · " + reviewed.childElementCount), reviewed);
    }
  }

  function handleClick(event) {
    const button = event.target.closest("[data-plan-action]");
    if (!button || button.disabled || !plan.host.contains(button) || !canEdit()) return;
    const action = button.dataset.planAction;
    const task = plan.tasks[Number(button.dataset.task)];
    if (action === "select") {
      plan.selecting = !plan.selecting;
      plan.selected.clear();
    } else {
      const current = destinations();
      if (action === "undo") {
        undo(task, current[Number(button.dataset.task)]);
      } else {
        const chosen = plan.tasks.filter((row, i) => !current[i] && (task ? row === task : plan.selected.has(row)));
        if (chosen.length) transfer(chosen, action === "done" ? els.yesterday : els.today);
      }
    }
    refresh();
  }

  function render(entry) {
    const host = document.getElementById("daybookTasks");
    if (!host || !entry || !activeEntryContext) {
      plan = null;
      return;
    }
    // The comparison is also re-rendered after autosave. Preserve selections
    // and undo references only for the same loaded document and prior plan.
    if (plan?.context !== activeEntryContext || plan.date !== entry.standupDate || plan.source !== entry.today) {
      const occurrences = new Map();
      const tasks = readTasks(entry.today).map(source => {
        const key = taskKey(source);
        const id = hashCommentTarget(JSON.stringify([activeEntryContext.personName, key]));
        const occurrence = (occurrences.get(id) || 0) + 1;
        occurrences.set(id, occurrence);
        return { source, key, origin: `${entry.standupDate}:${id}:${occurrence}` };
      });
      plan = { context: activeEntryContext, date: entry.standupDate, source: entry.today, tasks, selected: new Set(), selecting: false };
    }
    plan.host = host;
    plan.state = null;
    host.onclick = handleClick;
    host.onchange = event => {
      const box = event.target;
      if (!box.matches(".plan-pick") || !canEdit()) return;
      const task = plan.tasks[Number(box.dataset.task)];
      if (box.checked) plan.selected.add(task);
      else plan.selected.delete(task);
      updateSelection();
    };
    refresh();
  }

  return { render, refresh, beforeEdit, afterSplit };
})();
