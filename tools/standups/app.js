const CONVEX_URL = "https://rapid-shark-565.convex.cloud";
const TEAM_ID = "johns-website-default";
const LOCAL_NAME_KEY = "standups:last-person-name";
const CALL_SHORTCUTS_KEY = "standups:call-shortcuts:v1";
const DEFAULT_CALL_LETTERS = { spotlight: "S", discussions: "D", next: "N", previous: "P" };
const DEFAULT_MEMBER_KEYS = { John: "1", Vivek: "2", Vishal: "3", Jenny: "4" };
// Keep browser and system combinations out of the call shortcuts.
const RESERVED_CALL_LETTERS = new Set(["Q", "I", "A", "V"]);
const isMacKeyboard = /Mac|iPhone|iPad/.test(navigator.platform);
let callShortcuts = readCallShortcuts();
const GENERAL_VIEW = "General";
const TEAM_MEMBERS = ["John", "Vivek", "Vishal", "Jenny"];
const COMMENT_FIELDS = ["yesterday", "today", "blockers", "notes"];
const COMMENT_FIELD_LABELS = {
  general: "General discussion",
  yesterday: "Yesterday / things I did",
  today: "Today / things to do",
  blockers: "Blockers",
  notes: "Notes",
};

const els = {
  app: document.querySelector("#standupsApp"),
  accessGate: document.querySelector("#accessGate"),
  clerkSignIn: document.querySelector("#clerkSignIn"),
  authStatus: document.querySelector("#authStatus"),
  authBody: document.querySelector("#authBody"),
  authLoading: document.querySelector("#authLoading"),
  authRetry: document.querySelector("#authRetry"),
  authSignOut: document.querySelector("#authSignOut"),
  lockButton: document.querySelector("#lockButton"),
  date: document.querySelector("#standupDate"),
  form: document.querySelector("#standupForm"),
  personName: document.querySelector("#personName"),
  rosterDate: document.querySelector("#rosterDate"),
  previousTitle: document.querySelector("#previousTitle"),
  previousContent: document.querySelector("#previousContent"),
  todayEyebrow: document.querySelector("#todayEyebrow"),
  todayTitle: document.querySelector("#todayTitle"),
  yesterday: document.querySelector("#yesterday"),
  today: document.querySelector("#today"),
  blockers: document.querySelector("#blockers"),
  notes: document.querySelector("#notes"),
  commentsDate: document.querySelector("#commentsDate"),
  commentsCount: document.querySelector("#commentsCount"),
  commentsSummary: document.querySelector("#commentsSummary"),
  commentsOverview: document.querySelector("#commentsOverview"),
  commentThreadTemplate: document.querySelector("#commentThreadTemplate"),
  dailyNotes: document.querySelector("#dailyNotes"),
  dailyNotesDate: document.querySelector("#dailyNotesDate"),
  dailyNotesStatus: document.querySelector("#dailyNotesStatus"),
  notetakerDate: document.querySelector("#notetakerDate"),
  notetakerSummary: document.querySelector("#notetakerSummary"),
  notetakerStatus: document.querySelector("#notetakerStatus"),
  notetakerViewButton: document.querySelector("#notetakerViewButton"),
  notetakerModal: document.querySelector("#notetakerModal"),
  notetakerModalDate: document.querySelector("#notetakerModalDate"),
  notetakerModalContent: document.querySelector("#notetakerModalContent"),
  notetakerCloseButton: document.querySelector("#notetakerCloseButton"),
  saveStatus: document.querySelector("#saveStatus"),
  dateJumpButtons: document.querySelectorAll("[data-date-jump]"),
  entriesList: document.querySelector("#entriesList"),
  unsubmittedList: document.querySelector("#unsubmittedList"),
  entryTemplate: document.querySelector("#entryTemplate"),
};

const personEditors = [els.yesterday, els.today, els.blockers, els.notes];
const allEditors = [...personEditors, els.dailyNotes];
const savedEditorSelections = new WeakMap();
const commentHitTargets = new Map();
let entriesForDate = [];
let activePrevious = null;
let standupComments = [];
let commentsForDate = [];
const commentDraftsByDay = new Map();
const openCommentThreads = new Map();
let activeCommentKey = null;
let commentLayoutFrame;
let fathomNotesForDate = [];
let fathomNotesLoadVersion = 0;
let fathomNotesError = "";
let autosaveTimer;
let dailyNotesAutosaveTimer;
let midnightResetTimer;
let activeDailyNotesDate = "";
let isHydrating = false;
let shouldResetNewChecklistItem = false;
let activePersonEditor = els.today;
let personPicker;
let linkEditor;
let activeEntryContext;
let personLoadVersion = 0;
let standupDirty = false;
let standupRevision = 0;
let pendingStandupSave = Promise.resolve(true);
let dailyNotesDirty = false;
let dailyNotesRevision = 0;
let pendingDailyNotesSave = Promise.resolve(true);
let dateLoadVersion = 0;
let activeViewContext = null;
let revenueController;
let viewerEmail = "";
let navigationReady = false;
let restoringNavigation = false;
let pendingNavigations = 0;

// Loading a date can select a person, dismiss a thread and change modes.
// Commit one history entry once the save guard and all nested changes settle.
async function navigateStandup(action) {
  pendingNavigations++;
  try {
    return await action();
  } finally {
    pendingNavigations--;
    syncStandupUrl();
  }
}
const initialStandupRoute = readStandupRoute();
let planVisibility = initialStandupRoute.plan;
let comparisonDate = initialStandupRoute.compare;
let comparisonVersion = 0;
let pickerVersion = 0;
let mobileTab = "general";
let mobilePersonTab = "update";
let mobileLastPerson = TEAM_MEMBERS.includes(localStorage.getItem(LOCAL_NAME_KEY)) ? localStorage.getItem(LOCAL_NAME_KEY) : TEAM_MEMBERS[0];
const isMobileBrief = () => window.matchMedia("(max-width: 760px)").matches;
let spotlightMode = false;
let spotlightCommentsVisible = false;
let editingCommentsVisible = true;
let personEditingAvailable = false;
const spotlightReservedHeights = new Map();

init();

function init() {
  els.authRetry.addEventListener("click", () => window.location.reload());
  els.authSignOut.addEventListener("click", signOut);
  initializeClerk();
}

function initStandups() {
  els.date.value = initialStandupRoute.date || toDateInputValue(new Date());
  els.personName.value = isMobileBrief() ? GENERAL_VIEW : localStorage.getItem(LOCAL_NAME_KEY) || GENERAL_VIEW;
  if (initialStandupRoute.person) els.personName.value = initialStandupRoute.person;
  if (!els.personName.value) els.personName.value = GENERAL_VIEW;
  revenueController = window.StandupRevenue.create(document.querySelector('#standupRevenue'), {
    owner: () => viewerEmail,
    load: date => convexQuery('standupRevenue:load', {teamId:TEAM_ID,date}),
    loadYear: year => convexQuery('standupRevenue:annual', {teamId:TEAM_ID,year}),
    saveDraft: args => convexMutation('standupRevenue:saveDraft', {teamId:TEAM_ID,...args}),
    publish: args => convexMutation('standupRevenue:publish', {teamId:TEAM_ID,...args}),
    modeChanged: () => syncStandupUrl(),
    dateUrl: (date, mode='history') => standupRevenueUrl(date,mode),
    navigateDate: async (date, mode='history') => {
      if(!await flushDailyNotesAutosave() || !await revenueController.flush()) return;
      history.pushState({},'',standupRevenueUrl(date,mode));
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
  });
  configureStandupRouting();
  personPicker = window.SearchableSelect.enhance(els.personName);
  document.querySelector("#saveRetry").addEventListener("click", () => flushAutosave());
  configureRichTextCommands();
  configureEditorTools();
  configureMeetingControls();
  configureMobileBrief();
  setPersonEditingEnabled(false);
  updateDateShortcuts();
  updateTodayHeading();
  els.date.addEventListener("click", openDatePicker);
  els.date.addEventListener("focus", openDatePicker);
  els.date.addEventListener("change", handleDateChange);
  els.personName.addEventListener("change", () => loadPersonContext({ scrollToUpdate: true }));
  els.notetakerViewButton.addEventListener("click", openNotetakerModal);
  els.notetakerCloseButton.addEventListener("click", closeNotetakerModal);
  window.addEventListener("resize", scheduleCommentLayout);
  window.addEventListener("resize", () => { updateGeneralView(); setPersonEditingEnabled(personEditingAvailable); });
  window.visualViewport?.addEventListener("resize", scheduleCommentLayout);
  window.visualViewport?.addEventListener("scroll", scheduleCommentLayout);
  new ResizeObserver(scheduleCommentLayout).observe(els.form);
  document.querySelectorAll("dialog").forEach(dialog => dismissOnBackdrop(dialog));
  dismissOnBackdrop(els.notetakerModal, closeNotetakerModal);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.repeat) return;
    // Native dialogs and the searchable picker handle their own Escape first.
    if (document.querySelector("dialog[open]")) return;
    if (!els.notetakerModal.hidden) {
      event.preventDefault();
      closeNotetakerModal();
      return;
    }
    if (activeCommentKey) {
      event.preventDefault();
      if (spotlightMode) activateCommentThread(null);
      else closeCommentThread(activeCommentKey);
      return;
    }
    if (callShortcutContextBlocked(event) || !spotlightMode) return;
    event.preventDefault();
    if (spotlightCommentsVisible) {
      setSpotlightCommentsVisible(false);
      if (isMobileBrief()) { mobilePersonTab = "update"; updateMobileBrief(); }
    }
    else if (!document.querySelector("#spotlightToggle").disabled) toggleSpotlight();
  });
  els.lockButton.addEventListener("click", signOut);
  els.form.addEventListener("submit", (event) => event.preventDefault());
  document.querySelectorAll("[data-date-jump]").forEach((button) => {
    button.addEventListener("click", () => jumpToRelativeDate(Number(button.dataset.dateJump)));
  });
  document.querySelectorAll("[data-date-step]").forEach((button) => {
    button.addEventListener("click", () => {
      const selectedDate = new Date(`${els.date.value}T12:00:00`);
      if (Number.isNaN(selectedDate.getTime())) return;
      els.date.value = toDateInputValue(addDays(selectedDate, Number(button.dataset.dateStep)));
      handleDateChange();
    });
  });
  document.addEventListener("selectionchange", rememberEditorSelection);
  document.querySelectorAll(".editor-toolbar button").forEach((button) => {
    button.addEventListener("pointerdown", (event) => {
      rememberEditorSelection();
      // Cancelling touch pointerdown suppresses Safari's synthesized click.
      if (event.pointerType === "mouse") event.preventDefault();
    });
  });
  document.querySelectorAll("[data-command]").forEach((button) => {
    button.addEventListener("click", () => runEditorCommand(button));
  });
  document.querySelectorAll("[data-copy-editor]").forEach((button) => {
    button.addEventListener("click", () => copyEditorContents(button));
  });
  document.querySelectorAll("[data-comment-editor]").forEach((button) => {
    button.addEventListener("click", () => addCommentForEditor(button));
  });
  allEditors.forEach((editor) => {
    if (editor === els.today || editor === els.yesterday) editor.addEventListener("beforeinput", DaybookPlan.beforeEdit);
    editor.addEventListener("input", (event) => {
      editor.classList.remove("is-invalid");
      if (event.inputType === "insertParagraph") DaybookPlan.afterSplit(editor);
      normalizeChecklists(editor);
      queueEditorAutosave(editor);
      updateToolbarState();
      scheduleCommentLayout();
    });
    editor.addEventListener("focus", () => {
      if (personEditors.includes(editor)) activePersonEditor = editor;
      updateToolbarState();
    });
    editor.addEventListener("paste", handleEditorPaste);
    editor.addEventListener("click", handleChecklistClick);
    editor.addEventListener("click", handleCommentHighlightClick);
    editor.addEventListener("keydown", handleEditorKeydown);
    editor.addEventListener("keyup", handleEditorKeyup);
  });

  loadDailyNotes();
  loadFathomNotes();
  scheduleMidnightDateReset();
  Promise.all([refreshDailyList(), loadCommentsForDate()]).then(async () => {
    if (els.personName.value.trim()) await loadPersonContext();
    restoringNavigation=true;
    await applyStandupSubview(initialStandupRoute);
    restoringNavigation=false;
    navigationReady=true;
    updateTodayHeading();
    syncStandupUrl({replace:true});
    const destination=document.getElementById(location.hash.slice(1));
    if(destination&&!destination.closest('[hidden]'))destination.scrollIntoView({block:'start'});
  });
}

function configureMeetingControls() {
  const controls = document.querySelector("#meetingControls");
  const updateHeight = () => {
    document.documentElement.style.setProperty("--meeting-controls-height", `${Math.ceil(controls.getBoundingClientRect().height)}px`);
  };
  new ResizeObserver(updateHeight).observe(controls);
  updateHeight();
  document.querySelector("#spotlightToggle").addEventListener("click", toggleSpotlight);
  document.querySelector("#startStandup").addEventListener("click", () => navigateStandup(async () => {
    const first = TEAM_MEMBERS[0];
    await selectMeetingPerson(first);
    if (personEditingAvailable && activeEntryContext?.personName === first && !spotlightMode) {
      await toggleSpotlight();
    }
  }));
  new MutationObserver(() => {
    els.saveStatus.toggleAttribute("data-saved", els.saveStatus.textContent.startsWith("Last saved"));
  }).observe(els.saveStatus, { childList: true });
  configureDaybookPanels();
  document.querySelector("#copyPlan").addEventListener("click", (event) => {
    if (!activePrevious?.today || !personEditingAvailable) return;
    const plan = document.createElement("div");
    plan.innerHTML = sanitizeRichText(activePrevious.today);
    plan.style.cssText = "position:fixed;left:-10000px;top:0";
    document.body.append(plan);
    copyRichText(event.currentTarget, plan.innerHTML, getEditorText(plan));
    plan.remove();
  });
  document.querySelector("#spotlightCommentsToggle").addEventListener("click", () => {
    if (detailsHidden()) {
      setSidebar("details", false);
      editingCommentsVisible = true;
      setSpotlightCommentsVisible(false);
      return;
    }
    if (spotlightMode) setSpotlightCommentsVisible(!spotlightCommentsVisible);
    else {
      editingCommentsVisible = !editingCommentsVisible;
      setSpotlightCommentsVisible(false);
    }
  });
  document.querySelectorAll("[data-person-jump]").forEach((button) => {
    button.addEventListener("click", () => selectMeetingPerson(button.dataset.personJump));
  });
  document.querySelector("#generalViewButton").addEventListener("click", () => selectMeetingPerson(GENERAL_VIEW));
  document.querySelector("#addGeneralComment").addEventListener("click", addGeneralComment);
  document.querySelector("#previousPerson").addEventListener("click", () => stepMeetingPerson(-1));
  document.querySelector("#nextPerson").addEventListener("click", () => stepMeetingPerson(1));
  document.querySelectorAll("[data-section-jump]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      if (location.hash !== link.hash) history.pushState({}, "", link.hash);
      scrollToSubmission(els[link.dataset.sectionJump]);
    });
  });
  configureCallShortcuts();
  setSpotlightCommentsVisible(false);
}

function validCallLetters(letters) {
  const values = Object.keys(DEFAULT_CALL_LETTERS).map((action) => letters?.[action]);
  return values.every((letter) => typeof letter === "string" && /^[A-Z]$/.test(letter) && !RESERVED_CALL_LETTERS.has(letter))
    && new Set(values).size === values.length;
}

function readCallShortcuts() {
  try {
    const saved = JSON.parse(localStorage.getItem(CALL_SHORTCUTS_KEY));
    if (typeof saved?.enabled === "boolean" && validCallLetters(saved.letters)) {
      return { ...saved, members: validMemberKeys(saved.members) ? saved.members : { ...DEFAULT_MEMBER_KEYS } };
    }
  } catch { /* Use defaults if preferences are unavailable or outdated. */ }
  return { enabled: true, letters: { ...DEFAULT_CALL_LETTERS }, members: { ...DEFAULT_MEMBER_KEYS } };
}

function validMemberKeys(members) {
  const values = Object.keys(DEFAULT_MEMBER_KEYS).map(person => members?.[person]);
  return values.every(key => typeof key === "string" && /^[1-9]$/.test(key)) && new Set(values).size === values.length;
}

function callShortcutContextBlocked(event) {
  return els.app.hidden || event.defaultPrevented || event.isComposing || event.repeat
    || event.keyCode === 229
    || Boolean(event.target.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]:not([aria-readonly="true"]), [role="combobox"]'))
    || Boolean(document.querySelector('dialog[open], .search-select-trigger[aria-expanded="true"]'))
    || !els.notetakerModal.hidden || Boolean(activeCommentKey);
}

function actionShortcutModifiers(action) {
  if (isMacKeyboard && action === "spotlight") {
    return { label: "Control + Shift", hint: "⌃⇧", aria: "Control+Shift" };
  }
  return isMacKeyboard
    ? { label: "Command + Option", hint: "⌘⌥", aria: "Meta+Alt" }
    : { label: "Control + Alt", hint: "Ctrl+Alt+", aria: "Control+Alt" };
}

function matchesActionModifiers(action, event) {
  if (isMacKeyboard && action === "spotlight") {
    return event.ctrlKey && event.shiftKey && !event.metaKey && !event.altKey;
  }
  return (isMacKeyboard ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)
    && event.altKey && !event.shiftKey;
}

function updateCallShortcutHints() {
  const buttons = { spotlight: "#spotlightToggle", discussions: "#spotlightCommentsToggle", next: "#nextPerson", previous: "#previousPerson" };
  for (const [action, selector] of Object.entries(buttons)) {
    const button = document.querySelector(selector);
    const enabled = callShortcuts.enabled && (action !== "discussions" || spotlightMode) && (action !== "spotlight" || !isGeneralView());
    const modifiers = actionShortcutModifiers(action);
    const memberModifiers = actionShortcutModifiers("members");
    const shortcut = action === "spotlight"
      ? `${memberModifiers.label} + 0`
      : `${modifiers.hint}${callShortcuts.letters[action]}`;
    const hint = button.querySelector("[data-shortcut-hint]");
    if (hint) {
      hint.textContent = action === "spotlight" ? memberModifiers.hint + "0" : shortcut;
      hint.hidden = !enabled;
    }
    let description = button.getAttribute("aria-label");
    if (action === "spotlight") {
      description = spotlightMode ? "Return to editing" : "Present the selected teammate’s update";
    }
    button.title = `${description}${enabled ? ` (${shortcut})` : ""}`;
    if (enabled) {
      const letterShortcut = `${modifiers.aria}+${callShortcuts.letters[action]}`;
      button.setAttribute("aria-keyshortcuts", action === "spotlight" ? `${memberModifiers.aria}+0 ${letterShortcut}` : letterShortcut);
    } else button.removeAttribute("aria-keyshortcuts");
  }
  updateMemberShortcutHints();
}

function updateMemberShortcutHints() {
  document.querySelectorAll("[data-person-jump]").forEach(button => {
    const digit = callShortcuts.members[button.dataset.personJump];
    const hint = button.querySelector(".member-shortcut-hint");
    hint.textContent = actionShortcutModifiers("next").hint + digit;
    hint.hidden = !callShortcuts.enabled;
    button.title = button.getAttribute("aria-label") + (callShortcuts.enabled ? ` (${isMacKeyboard ? "⌘⌥" : "Ctrl+Alt+"}${digit})` : "");
    if (callShortcuts.enabled) button.setAttribute("aria-keyshortcuts", `${isMacKeyboard ? "Meta" : "Control"}+Alt+${digit}`);
    else button.removeAttribute("aria-keyshortcuts");
  });
}

function dismissOnBackdrop(dialog, close = () => dialog.close()) {
  const onBackdrop = event => {
    if (event.target !== dialog) return false;
    if (dialog.tagName !== "DIALOG") return true;
    // Native dialogs report both padding and backdrop clicks on the dialog itself.
    const bounds = dialog.getBoundingClientRect();
    return event.clientX < bounds.left || event.clientX > bounds.right
      || event.clientY < bounds.top || event.clientY > bounds.bottom;
  };
  let beganOnBackdrop = false;
  dialog.addEventListener("pointerdown", event => { beganOnBackdrop = onBackdrop(event); });
  dialog.addEventListener("click", event => {
    if (beganOnBackdrop && onBackdrop(event)) close();
    beganOnBackdrop = false;
  });
}

function configureCallShortcuts() {
  const dialog = document.querySelector("#shortcutDialog");
  const fields = [...dialog.querySelectorAll("[data-shortcut-letter]")];
  const memberFields = [...dialog.querySelectorAll("[data-shortcut-member]")];
  const error = document.querySelector("#shortcutError");
  const populate = (settings) => {
    document.querySelector("#shortcutsEnabled").checked = settings.enabled;
    fields.forEach((input) => { input.value = settings.letters[input.dataset.shortcutLetter]; });
    memberFields.forEach(input => { input.value = settings.members[input.dataset.shortcutMember]; });
    error.textContent = "";
  };
  document.querySelector("#spotlightShortcutModifiers").textContent = actionShortcutModifiers("spotlight").label;
  document.querySelector("#shortcutModifiers").textContent = isMacKeyboard ? "Command + Option" : "Control + Alt";
  document.querySelector("#memberShortcutModifiers").textContent = isMacKeyboard ? "Command + Option" : "Control + Alt";
  populate(callShortcuts);
  document.querySelector("#shortcutSettingsButton").addEventListener("click", () => dialog.showModal());
  document.querySelector("#shortcutClose").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => document.querySelector("#shortcutSettingsButton").focus({ preventScroll: true }));
  document.querySelector("#shortcutReset").addEventListener("click", () => populate({ enabled: true, letters: DEFAULT_CALL_LETTERS, members: DEFAULT_MEMBER_KEYS }));
  document.querySelector("#shortcutForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const letters = Object.fromEntries(fields.map((input) => [input.dataset.shortcutLetter, input.value.trim().toUpperCase()]));
    if (!validCallLetters(letters)) {
      error.textContent = "Use a different letter A–Z for each action. A, I, Q and V are reserved for browser or system commands.";
      return;
    }
    const members = Object.fromEntries(memberFields.map(input => [input.dataset.shortcutMember, input.value.trim()]));
    if (!validMemberKeys(members)) {
      error.textContent = "Use a different number 1–9 for each teammate.";
      return;
    }
    const settings = { enabled: document.querySelector("#shortcutsEnabled").checked, letters, members };
    try { localStorage.setItem(CALL_SHORTCUTS_KEY, JSON.stringify(settings)); }
    catch { error.textContent = "Couldn’t save these preferences. Your current shortcuts are still active."; return; }
    callShortcuts = settings;
    updateCallShortcutHints();
    dialog.close();
  });
  document.addEventListener("keydown", (event) => {
    if (!callShortcuts.enabled || callShortcutContextBlocked(event)) return;
    if (event.code === "Digit0" && matchesActionModifiers("members", event)) {
      if (!personEditingAvailable || isGeneralView()) return;
      event.preventDefault();
      toggleSpotlight();
      return;
    }
    const person = TEAM_MEMBERS.find(name => event.code === `Digit${callShortcuts.members[name]}`);
    if (person && matchesActionModifiers("members", event)) {
      if (!personEditingAvailable) return;
      event.preventDefault();
      selectMeetingPerson(person);
      return;
    }
    const action = Object.keys(DEFAULT_CALL_LETTERS).find((key) => event.code === `Key${callShortcuts.letters[key]}`);
    if (!action || !matchesActionModifiers(action, event) || (action === "discussions" && !spotlightMode) || (action === "spotlight" && isGeneralView())) return;
    if (!personEditingAvailable) return;
    event.preventDefault();
    if (action === "spotlight") toggleSpotlight();
    else if (action === "discussions") setSpotlightCommentsVisible(!spotlightCommentsVisible);
    else stepMeetingPerson(action === "next" ? 1 : -1);
  });
  updateCallShortcutHints();
}

function toggleSpotlight() {
  return navigateStandup(changePresentation);
}

async function changePresentation() {
  if (isGeneralView() && !spotlightMode) return;
  const button = document.querySelector("#spotlightToggle");
  button.disabled = true;
  try {
    if (!spotlightMode && (!await flushAutosave() || !await flushDailyNotesAutosave())) return;
    rememberEditorSelection();
    const scrollPosition = { top: window.scrollY, left: window.scrollX, behavior: "instant" };
    // Keep filtered comments from shortening the page or moving nearby sidebar cards.
    if (!spotlightMode) {
      document.querySelectorAll(".daily-list, .comments-card").forEach((element) => {
        spotlightReservedHeights.set(element, element.style.minHeight);
        element.style.minHeight = `${element.getBoundingClientRect().height}px`;
      });
    }
    spotlightMode = !spotlightMode;
    document.body.classList.toggle("is-spotlight", spotlightMode);
    const label = spotlightMode ? "Exit spotlight" : "Spotlight";
    button.querySelector(".meeting-button-label").textContent = spotlightMode ? "Exit" : "Present";
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", String(spotlightMode));
    setPersonEditingEnabled(personEditingAvailable);
    if (isMobileBrief()) {
      mobilePersonTab = "update";
      updateMobileBrief();
    }
    setSpotlightCommentsVisible(false);
    updateSpotlightSections();
    document.querySelectorAll("#previousContent, #documentToolbar, #editorContext, .form-actions, .daily-notes-card, .roster-card").forEach((element) => {
      element.inert = spotlightMode;
    });
    if (!spotlightMode) {
      spotlightReservedHeights.forEach((minHeight, element) => { element.style.minHeight = minHeight; });
      spotlightReservedHeights.clear();
    }
    if (spotlightMode) {
      window.getSelection()?.removeAllRanges();
      if (!els.notetakerModal.hidden) closeNotetakerModal();
    }
    button.disabled = false;
    button.focus({ preventScroll: true });
    window.scrollTo(scrollPosition);
    scheduleCommentLayout();
    syncStandupUrl();
  } finally {
    button.disabled = false;
  }
}

function setSpotlightCommentsVisible(visible) {
  spotlightCommentsVisible = spotlightMode && visible;
  document.body.classList.toggle("spotlight-comments-visible", spotlightCommentsVisible);
  const commentsVisible = spotlightMode ? spotlightCommentsVisible : editingCommentsVisible;
  document.body.classList.toggle("editing-comments-hidden", !spotlightMode && !editingCommentsVisible);
  document.querySelector(".comments-card").inert = !commentsVisible;
  document.querySelector(".daily-list").inert = spotlightMode && !spotlightCommentsVisible;
  updateCommentToggle();
  // Hide open panels without destroying comment drafts when toggling views.
  if (!commentsVisible || detailsHidden()) activateCommentThread(null);
  renderItemComments();
  renderGlobalComments();
  scheduleCommentLayout();
  syncStandupUrl();
}

function updateCommentToggle() {
  const button = document.querySelector("#spotlightCommentsToggle");
  const visible = spotlightMode ? spotlightCommentsVisible : editingCommentsVisible && !detailsHidden();
  button.setAttribute("aria-label", visible ? "Hide comments" : "Show comments");
  button.setAttribute("aria-pressed", String(visible));
  updateCallShortcutHints();
}

function updateSpotlightSections() {
  for (const id of ["blockers", "notes"]) {
    const empty = !els[id].textContent.trim();
    els[id].closest(".rich-field").classList.toggle("spotlight-empty", empty);
    const link = document.querySelector(`[data-section-jump="${id}"]`);
    link.classList.toggle("spotlight-empty", empty);
    link.inert = spotlightMode && empty;
  }
}

function updateMeetingNavigation() {
  const selected = els.personName.value;
  const index = TEAM_MEMBERS.indexOf(selected);
  document.querySelector("#memberPosition").textContent = index >= 0 ? `${index + 1} of ${TEAM_MEMBERS.length}` : isGeneralView() ? "All teammates" : "Choose a person";
  const submitted = new Set(entriesForDate.map((entry) => entry.personName));
  document.querySelectorAll("[data-person-jump]").forEach((button) => {
    const person = button.dataset.personJump;
    button.setAttribute("aria-pressed", String(person === selected));
    button.classList.toggle("has-submission", submitted.has(person));
    button.title = `${person} · ${submitted.has(person) ? "Update submitted" : "No update yet"}`;
    button.setAttribute("aria-label", button.title);
  });
  document.querySelector("#generalViewButton").setAttribute("aria-pressed", String(isGeneralView()));
  updateMemberShortcutHints();
}

async function selectMeetingPerson(personName) {
  if (els.personName.value === personName && activeEntryContext?.personName === personName && personEditingAvailable) {
    scrollToSubmission();
    return;
  }
  els.personName.value = personName;
  personPicker.sync();
  await loadPersonContext({ scrollToUpdate: true });
}

function stepMeetingPerson(direction) {
  const index = TEAM_MEMBERS.indexOf(els.personName.value);
  const next = index < 0 ? (direction > 0 ? 0 : TEAM_MEMBERS.length - 1)
    : (index + direction + TEAM_MEMBERS.length) % TEAM_MEMBERS.length;
  selectMeetingPerson(TEAM_MEMBERS[next]);
}

function scrollToSubmission(target = document.querySelector(isGeneralView() ? "#generalPanel" : ".today-panel")) {
  const bar = document.querySelector("#meetingControls");
  const height = bar.getBoundingClientRect().height;
  document.documentElement.style.setProperty("--meeting-controls-height", `${Math.ceil(height)}px`);
  if (isMobileBrief() && !target.classList.contains("rich-editor")) {
    window.scrollTo({ top: 0, behavior: "instant" });
    return;
  }
  const isSection = target.classList.contains("rich-editor");
  const scrollTarget = isSection ? target.closest(".rich-field") : target;
  const toolbarOffset = isSection && !spotlightMode ? document.querySelector("#documentToolbar").getBoundingClientRect().height + 28 : 16;
  window.scrollTo({ top: Math.max(0, window.scrollY + scrollTarget.getBoundingClientRect().top - height - toolbarOffset), behavior: "instant" });
}

function configureMobileBrief() {
  document.querySelectorAll('[data-mobile-nav]').forEach(button => button.addEventListener('click', async () => {
    const tab = button.dataset.mobileNav;
    const previousTab = mobileTab;
    const person = tab === 'updates' ? mobileLastPerson : GENERAL_VIEW;
    mobileTab = tab;
    const wasRestoring=restoringNavigation;restoringNavigation=true;
    await selectMeetingPerson(person);
    restoringNavigation=wasRestoring;
    if (els.personName.value !== person) mobileTab = previousTab;
    else if (isGeneralView()) mobileTab = tab;
    updateMobileBrief();
    if (els.personName.value === person) window.scrollTo({ top: 0, behavior: 'instant' });
  }));
  document.querySelectorAll('[data-mobile-person-tab]').forEach(button => button.addEventListener('click', async () => {
    if (!await flushAutosave()) return;
    mobilePersonTab = button.dataset.mobilePersonTab;
    editingCommentsVisible = true;
    setSpotlightCommentsVisible(spotlightMode && mobilePersonTab === "comments");
    activateCommentThread(null);
    updateMobileBrief();
  }));
  document.querySelector('#mobileFormat').addEventListener('click', () => {
    const active = document.body.classList.toggle('mobile-formatting');
    document.querySelector('#mobileFormat').setAttribute('aria-pressed', String(active));
  });
  document.querySelector('#mobileNotesFormat').addEventListener('click', () => {
    const active = document.body.classList.toggle('mobile-notes-formatting');
    document.querySelector('#mobileNotesFormat').setAttribute('aria-pressed', String(active));
  });
  const backdrop = document.querySelector('#mobileCommentBackdrop');
  let downOnBackdrop = false;
  backdrop.addEventListener('pointerdown', event => { downOnBackdrop = event.target === backdrop; });
  backdrop.addEventListener('click', event => {
    if (downOnBackdrop && event.target === backdrop && activeCommentKey) closeCommentThread(activeCommentKey);
    downOnBackdrop = false;
  });
}

function updateMobileBrief() {
  const general = isGeneralView();
  document.body.classList.toggle('mobile-discussions', general && mobileTab === 'discussions');
  document.body.classList.toggle('mobile-person-comments', !general && mobilePersonTab === 'comments');
  document.querySelector('#mobilePersonTitle').textContent = `${els.personName.value}’s update`;
  document.querySelector('#mobileUpdateLabel').textContent = general ? 'Updates' : els.personName.value;
  document.querySelectorAll('.mobile-bottom-nav [data-mobile-nav]').forEach(button => {
    const active = button.dataset.mobileNav === (general ? mobileTab : 'updates');
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-mobile-person-tab]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mobilePersonTab === mobilePersonTab)));
  document.querySelector('#mobileCommentBackdrop').hidden = !isMobileBrief() || !activeCommentKey;
  if (isMobileBrief()) {
    document.querySelector('#generalTitle').textContent = mobileTab === 'discussions' ? 'Discussions' : 'The daily brief';
    // The compact app has one discussion surface; desktop visibility preferences should not hide it.
    editingCommentsVisible = true;
    document.body.classList.remove('editing-comments-hidden');
    document.querySelector('.comments-card').inert = false;
  } else document.querySelector('#generalTitle').textContent = 'General';
  syncStandupUrl();
}

function isGeneralView() {
  return els.personName.value === GENERAL_VIEW;
}

function updateGeneralView() {
  const general = isGeneralView();
  document.body.classList.toggle("is-general-view", general);
  document.querySelector("#generalPanel").hidden = !general;
  document.querySelector(".compare-grid").hidden = general;
  document.querySelector(".section-navigation").hidden = general;
  document.querySelector("#addGeneralComment").hidden = !general;
  document.querySelector("#commentsTitle").textContent = general ? "All comments" : "Comments";
  document.querySelector("#generalDate").textContent = formatDate(els.date.value);
  const sidebar = document.querySelector(".daily-list");
  const rail = document.querySelector(".topbar");
  const railHome = document.querySelector(!isMobileBrief() && window.innerWidth <= 1160 ? "#meetingControls" : "#standupsApp");
  if (rail.parentElement !== railHome) railHome.prepend(rail);
  const start = document.querySelector("#startStandup");
  const startHome = isMobileBrief() ? rail : document.querySelector(".meeting-actions");
  if (start.parentElement !== startHome) startHome.insertBefore(start, isMobileBrief() ? els.lockButton : null);
  const home = document.querySelector(general || isMobileBrief() ? ".workspace" : ".plan-leaf");
  if (sidebar.parentElement !== home) home.append(sidebar);
  const comments = document.querySelector(".comments-card");
  const compactComments = general && window.innerWidth <= 1100;
  const commentsHome = isMobileBrief() && !general ? document.querySelector("#mobilePersonComments") : compactComments ? document.querySelector("#generalDiscussionSlot") : document.querySelector(".daily-list");
  if (comments.parentElement !== commentsHome) {
    if (compactComments || isMobileBrief()) commentsHome.append(comments);
    else commentsHome.insertBefore(comments, document.querySelector(".daily-notes-card")?.parentElement === commentsHome ? document.querySelector(".daily-notes-card") : document.querySelector(".roster-card"));
  }
  const notes = document.querySelector(".daily-notes-card");
  const destination = general ? document.querySelector("#generalNotesSlot") : document.querySelector(".daily-list");
  if (notes.parentElement !== destination) {
    if (general) destination.append(notes);
    else destination.insertBefore(notes, document.querySelector(".roster-card"));
  }
  const meeting = document.querySelector(".notetaker-card");
  const meetingHome = isMobileBrief() ? document.querySelector("#generalMeetingSlot")
    : !general && window.innerWidth > 1160 && !els.app.classList.contains("team-closed") ? document.querySelector(".rail-tools") : sidebar;
  if (meeting.parentElement !== meetingHome) meetingHome.prepend(meeting);
  updateMobileBrief();
  updateCommentToggle();
}

function addGeneralComment() {
  const itemKey = `general:${crypto.randomUUID()}`;
  openCommentThread({
    key: `general:general:${itemKey}`, personKey: "general", personName: GENERAL_VIEW,
    fieldName: "general", itemKey, itemText: "General discussion", comments: [],
  }, { opener: document.querySelector("#addGeneralComment"), focusReply: true });
}

function renderGeneralUpdates() {
  const list = document.querySelector("#generalUpdatesList");
  const cards = TEAM_MEMBERS.map((personName) => {
    const entry = entriesForDate.find(entry => entry.personName === personName);
    const card = document.createElement("article");
    card.className = "general-member-update";
    const header = document.createElement("div");
    header.className = "general-member-heading";
    const title = document.createElement("h4");
    title.textContent = personName;
    const open = document.createElement("button");
    open.type = "button";
    const desktopLabel = document.createElement("span");
    desktopLabel.className = "desktop-open-label";
    desktopLabel.textContent = "Open update";
    const mobileName = document.createElement("span");
    mobileName.className = "mobile-person-name";
    mobileName.textContent = personName;
    open.append(desktopLabel, mobileName);
    open.setAttribute("aria-label", `Open ${personName}'s update`);
    open.addEventListener("click", () => selectMeetingPerson(personName));
    header.append(title, open);
    card.append(header);
    const preview = document.createElement("p");
    preview.className = "mobile-update-preview";
    const text = document.createElement("div");
    text.innerHTML = sanitizeRichText(entry?.today || entry?.yesterday || "");
    preview.textContent = (text.querySelector("li, p, div")?.textContent || text.textContent).trim() || "No update submitted yet";
    open.append(preview);
    const avatar = document.createElement("span");
    avatar.className = "mobile-member-avatar";
    avatar.textContent = personName[0];
    avatar.setAttribute("aria-hidden", "true");
    open.prepend(avatar);
    open.dataset.mobilePerson = personName;
    if (entry) {
      for (const [field, label] of [["yesterday", "Yesterday"], ["today", "Today"], ["blockers", "Blockers"], ["notes", "Notes"]]) {
        if (entry[field]?.trim()) card.append(renderSection(label, entry[field]));
      }
    } else card.append(renderRosterEmpty("No update submitted yet."));
    return card;
  });
  list.replaceChildren(...cards);
}

function getToolbarEditor(button) {
  return button.closest(".rich-field")?.querySelector(".rich-editor") || activePersonEditor;
}

function setPersonEditingEnabled(enabled) {
  personEditingAvailable = enabled;
  document.querySelector(".today-panel").setAttribute("aria-busy", String(!enabled));
  document.querySelector("#generalPanel").setAttribute("aria-busy", String(!enabled));
  personEditors.forEach((editor) => {
    editor.contentEditable = String(enabled && !spotlightMode && !isGeneralView());
    editor.setAttribute("aria-readonly", String(spotlightMode));
    editor.setAttribute("aria-disabled", String(!enabled));
  });
  document.querySelectorAll("#documentToolbar button, .today-panel [data-copy-editor]").forEach((button) => { button.disabled = !enabled || isGeneralView(); });
  document.querySelector("#spotlightToggle").disabled = !enabled || isGeneralView();
  document.querySelector("#startStandup").disabled = !enabled || !isGeneralView();
  document.querySelector("#copyPlan").disabled = !enabled || !activePrevious?.today || spotlightMode;
  document.querySelector("#chooseComparison").disabled = !enabled || isGeneralView();
  document.querySelector("#resetComparison").disabled = !enabled || isGeneralView();
  document.querySelector("#editorContext").textContent = enabled
    ? `Editing ${COMMENT_FIELD_LABELS[activePersonEditor.id].split(" /")[0]} · select text to format or comment`
    : els.personName.value ? "Loading update…" : "Choose a team member to start writing";
  DaybookPlan.refresh();
}

function updateToolbarState() {
  const selection = window.getSelection();
  document.querySelectorAll(".editor-toolbar").forEach((toolbar) => {
    const editor = getToolbarEditor(toolbar);
    const hasSelection = editorContainsSelection(editor, selection);
    toolbar.querySelectorAll("[data-command][aria-pressed]").forEach((button) => {
      const command = button.dataset.command;
      let pressed = false;
      if (hasSelection) {
        const checklist = isChecklistItem(getCurrentListItem());
        pressed = command === "toggleChecklist" ? checklist
          : command === "insertUnorderedList" ? !checklist && document.queryCommandState(command)
          : document.queryCommandState(command);
      }
      button.setAttribute("aria-pressed", String(pressed));
    });
  });
  if (activePersonEditor.isContentEditable) {
    document.querySelector("#editorContext").textContent = `Editing ${COMMENT_FIELD_LABELS[activePersonEditor.id].split(" /")[0]} · select text to format or comment`;
  }
}

function configureEditorTools() {
  document.querySelectorAll(".editor-toolbar button").forEach((button) => {
    if (!button.hasAttribute("aria-label")) button.setAttribute("aria-label", button.textContent.trim() === "Comment" || button.hasAttribute("data-copy-editor") ? button.textContent.trim() : button.title || button.textContent);
  });
  document.querySelectorAll("[data-link-editor]").forEach((button) => {
    button.addEventListener("click", () => openLinkDialog(getToolbarEditor(button)));
  });
  document.querySelectorAll(".editor-toolbar").forEach((toolbar) => {
    toolbar.setAttribute("role", "toolbar");
    toolbar.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const buttons = [...toolbar.querySelectorAll("button:not(:disabled)")];
      const index = buttons.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
        : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    });
  });
  const dialog = document.querySelector("#linkDialog");
  document.querySelector("#linkCancel").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { if (linkEditor) restoreEditorSelection(linkEditor); });
  document.querySelector("#linkForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const url = document.querySelector("#linkUrl").value.trim();
    if (!/^https?:\/\//i.test(url)) {
      document.querySelector("#linkError").textContent = "Use a web address starting with https:// or http://.";
      return;
    }
    dialog.close();
    restoreEditorSelection(linkEditor);
    if (window.getSelection()?.isCollapsed) {
      document.execCommand("insertHTML", false, `<a href="${escapeHtml(url).replace(/"/g, "&quot;")}">${escapeHtml(url)}</a>`);
    } else {
      document.execCommand("createLink", false, url);
    }
    rememberEditorSelection();
    queueEditorAutosave(linkEditor);
  });
}

function openLinkDialog(editor) {
  if (!editor.isContentEditable) return;
  rememberEditorSelection();
  linkEditor = editor;
  const node = window.getSelection()?.anchorNode;
  const anchor = (node?.nodeType === Node.TEXT_NODE ? node.parentElement : node)?.closest?.("a");
  document.querySelector("#linkUrl").value = anchor?.getAttribute("href") || "";
  document.querySelector("#linkError").textContent = "";
  document.querySelector("#linkDialog").showModal();
  document.querySelector("#linkUrl").focus();
}

function handleEditorPaste(event) {
  const data = event.clipboardData;
  if (!data) return;
  event.preventDefault();
  const html = data.getData("text/html");
  const text = data.getData("text/plain");
  if (html) document.execCommand("insertHTML", false, sanitizeRichText(html));
  else document.execCommand("insertText", false, text);
  normalizeChecklists(event.currentTarget);
  rememberEditorSelection();
  queueEditorAutosave(event.currentTarget);
  scheduleCommentLayout();
}

function configureRichTextCommands() {
  try {
    document.execCommand("styleWithCSS", false, false);
    document.execCommand("defaultParagraphSeparator", false, "div");
  } catch (error) {
    // Browser support varies; the editor still works without these hints.
  }
}

function setAuthState(state, message = "") {
  els.accessGate.dataset.state = state;
  els.authBody.hidden = state === "error";
  els.authBody.setAttribute("aria-busy", String(state === "loading" || state === "verifying"));
  els.authLoading.hidden = state !== "loading" && state !== "verifying";
  els.authStatus.hidden = false;
  els.authStatus.textContent = message;
  els.authRetry.hidden = state !== "error" || Boolean(window.Clerk?.isSignedIn);
}


async function initializeClerk() {
  let observer;
  let mountTimeout;
  try {
    await window.SiteAuth.load({
      localization: { signIn: { start: { title: "Sign in", titleCombined: "Sign in" } } },
    });

    if (window.Clerk.isSignedIn) {
      await unlockApp();
      window.SiteAuth.finishOpening();
      return;
    }

    const revealSignIn = () => {
      if (!els.clerkSignIn.querySelector("input, button, [role='alert']")) return;
      observer.disconnect();
      clearTimeout(mountTimeout);
      setAuthState("ready");
    };
    observer = new MutationObserver(revealSignIn);
    observer.observe(els.clerkSignIn, { childList: true, subtree: true });
    mountTimeout = window.setTimeout(() => {
      observer.disconnect();
      showAuthError(new Error("Sign-in did not become ready."));
    }, 20000);
    window.Clerk.mountSignIn(els.clerkSignIn, {
      routing: "hash",
      withSignUp: true,
      forceRedirectUrl: window.location.href.split("#")[0],
      signUpForceRedirectUrl: window.location.href.split("#")[0],
      appearance: {
        variables: {
          colorPrimary: "#126a5c",
          colorBackground: "#ffffff",
          colorText: "#202124",
          colorInputBackground: "#ffffff",
          colorInputText: "#202124",
          borderRadius: "8px",
          fontFamily: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        },
      },
    });
    revealSignIn();
  } catch (error) {
    observer?.disconnect();
    clearTimeout(mountTimeout);
    console.error(error);
    showAuthError(error);
  }
}

async function unlockApp() {
  setAuthState("verifying", "Opening your workspace…");
  try {
    const session = window.Clerk.session;
    const viewer = await convexQuery("standups:verify", {});
    if (!session || !window.Clerk.session || window.Clerk.session.id !== session.id) {
      location.reload();
      return;
    }
    DaybookRecovery.start(viewer.email, TEAM_ID);
    TeamNotesRecovery.start(viewer.email, TEAM_ID);
    viewerEmail = viewer.email || "";
    els.accessGate.setAttribute("hidden", "");
    els.app.removeAttribute("hidden");
    els.lockButton.textContent = "Sign out";
    els.lockButton.title = viewer.email ? `Signed in as ${viewer.email}` : "Sign out";
    els.lockButton.setAttribute("aria-label", viewer.email ? `Sign out ${viewer.email}` : "Sign out");
    initStandups();
  } catch (error) {
    console.error(error);
    showAuthError(error);
  }
}

async function signOut() {
  if (revenueController && !await revenueController.flush()) return;
  if (!await flushAutosave() || !await flushDailyNotesAutosave()) return;
  closeAllCommentThreads();
  if (window.Clerk?.isSignedIn) await window.Clerk.signOut();
  window.location.assign(window.location.href.split("#")[0]);
}

function showAuthError(error) {
  const message = String(error?.message || error || "");
  els.app.setAttribute("hidden", "");
  els.accessGate.removeAttribute("hidden");
  setAuthState("error", /not authorized/i.test(message)
    ? "This email doesn't have access to standups. Try a different email."
    : "We couldn't open secure sign-in. Check your connection and try again.");
  els.authSignOut.hidden = !window.Clerk?.isSignedIn;
}

function handleDateChange() {
  return navigateStandup(loadSelectedDate);
}

async function loadSelectedDate() {
  const version = ++dateLoadVersion;
  ++personLoadVersion;
  setPersonEditingEnabled(false);
  activateCommentThread(null);
  const saved = await flushAutosave();
  const dailySaved = await flushDailyNotesAutosave();
  const revenueSaved = await revenueController.flush();
  if (version !== dateLoadVersion) return;
  if (!saved || !dailySaved || !revenueSaved) { restoreDocumentContext(); return; }
  closeAllCommentThreads();
  clearForm();
  clearItemComments();
  updateDateShortcuts();
  await Promise.all([refreshDailyList(), loadDailyNotes(), loadFathomNotes(), loadCommentsForDate()]);
  if (version !== dateLoadVersion) return;
  updateTodayHeading();
  if (els.personName.value.trim()) await loadPersonContext({ scrollToUpdate: true });
}

async function refreshDailyList() {
  const requestedDate = els.date.value;
  document.querySelector("#generalUpdatesList").replaceChildren(renderRosterEmpty("Loading everyone’s updates…"));
  els.rosterDate.textContent = formatDate(els.date.value);
  setEntriesState("Loading submitted updates...");
  try {
    const entries = await convexQuery("standups:listForDate", {
      teamId: TEAM_ID,
      standupDate: requestedDate,
    });
    if (requestedDate !== els.date.value) return;
    entriesForDate = entries;
    renderEntries(entriesForDate);
    renderGeneralUpdates();
  } catch (error) {
    console.error(error);
    if (requestedDate !== els.date.value) return;
    setEntriesState("Could not load Convex data. Check that the standup functions are deployed.");
    document.querySelector("#generalUpdatesList").replaceChildren(renderRosterEmpty("Could not load everyone’s updates. Try refreshing."));
  }
}

function loadPersonContext(options) {
  return navigateStandup(() => loadSelectedPerson(options));
}

async function loadSelectedPerson({ scrollToUpdate = false } = {}) {
  if (spotlightMode) setSpotlightCommentsVisible(false);
  const version = ++personLoadVersion;
  const personName = els.personName.value.trim();
  const standupDate = els.date.value;
  setPersonEditingEnabled(false);
  activateCommentThread(null);
  const saved = await flushAutosave();
  const dailySaved = await flushDailyNotesAutosave();
  const revenueSaved = await revenueController.flush();
  if (version !== personLoadVersion) return;
  if (!saved || !dailySaved || !revenueSaved) { restoreDocumentContext(); return; }
  if (spotlightMode && personName === GENERAL_VIEW) await toggleSpotlight();
  activateCommentThread(null);
  personPicker.sync();
  if (personName !== GENERAL_VIEW) { mobileLastPerson = personName; mobileTab = "updates"; revenueController.setMode("summary",{route:false}); }
  else if (mobileTab !== "discussions") mobileTab = "general";
  mobilePersonTab = "update";
  if (planVisibility === "open") planVisibility = null;
  updatePlanDisclosure();
  document.querySelector("#comparisonDialog").close();
  if (comparisonDate && comparisonDate >= standupDate) comparisonDate = null;
  updateTodayHeading();
  if (personName === GENERAL_VIEW) {
    clearForm();
    activeEntryContext = null;
    activeViewContext = { personName, standupDate };
    localStorage.setItem(LOCAL_NAME_KEY, personName);
    await Promise.all([refreshDailyList(), loadCommentsForDate(), revenueController.load(standupDate)]);
    if (version !== personLoadVersion || personName !== els.personName.value || standupDate !== els.date.value) return;
    editingCommentsVisible = true;
    setPersonEditingEnabled(true);
    setSpotlightCommentsVisible(false);
    renderGeneralUpdates();
    if (scrollToUpdate) scrollToSubmission();
    return;
  }
  if (!personName) {
    clearForm();
    activeEntryContext = null;
    els.previousTitle.textContent = "No person selected";
    els.previousContent.className = "previous-content empty-state";
    els.previousContent.textContent = "Choose a team member to view their previous update.";
    return;
  }

  clearTimeout(autosaveTimer);
  localStorage.setItem(LOCAL_NAME_KEY, personName);
  // The prior context has been saved. Never show one person's draft under another name.
  activePrevious = null;
  clearForm();
  els.previousTitle.textContent = "Loading previous update";
  els.previousContent.className = "previous-content empty-state";
  els.previousContent.textContent = "Looking for the most recent prior submission...";
  els.saveStatus.textContent = "Loading update…";

  try {
    const [current, comparison] = await Promise.all([
      convexQuery("standups:getForPersonAndDate", {
        teamId: TEAM_ID,
        standupDate: els.date.value,
        personName,
      }),
      readComparison(personName, standupDate, comparisonDate),
    ]);

    if (version !== personLoadVersion || personName !== els.personName.value || standupDate !== els.date.value) return;
    activeEntryContext = { personName, standupDate };
    activeViewContext = { personName, standupDate };
    setPersonEditingEnabled(true);
    standupComments = commentsForDate.filter((comment) => comment.personName === personName);
    fillCurrent(current);
    DaybookRecovery.load(activeEntryContext);
    renderPrevious(comparison.entry, personName, comparison.error);
    renderItemComments();
    renderGlobalComments();
    updateMeetingNavigation();
    if (scrollToUpdate) scrollToSubmission();
  } catch (error) {
    if (version !== personLoadVersion || personName !== els.personName.value || standupDate !== els.date.value) return;
    console.error(error);
    els.previousTitle.textContent = "Convex unavailable";
    els.saveStatus.textContent = "Update unavailable. Refresh to try again.";
    els.previousContent.className = "previous-content empty-state";
    els.previousContent.textContent = "I could not load the comparison yet.";
    clearItemComments();
  }
}

async function saveStandup({ silent = false } = {}) {
  if (!activeEntryContext) return true;
  const context = { ...activeEntryContext };
  const revision = standupRevision;
  const payload = {
    teamId: TEAM_ID, ...context,
    yesterday: getEditorHtml(els.yesterday), today: getEditorHtml(els.today),
    blockers: getEditorHtml(els.blockers), notes: getEditorHtml(els.notes),
  };
  if (!silent) els.saveStatus.textContent = "Saving…";
  pendingStandupSave = pendingStandupSave.then(async () => {
    try {
      await convexMutation("standups:save", payload);
      DaybookRecovery.saved(context, payload);
      if (revision === standupRevision) {
        standupDirty = false;
        els.saveStatus.textContent = `Last saved ${formatTime(Date.now())}`;
        document.querySelector("#saveRetry").hidden = true;
      }
      await refreshDailyList();
      DaybookPlan.refresh();
      return true;
    } catch (error) {
      console.error(error);
      els.saveStatus.textContent = "Couldn't save. Your edits are still here.";
      document.querySelector("#saveRetry").hidden = false;
      return false;
    }
  });
  return pendingStandupSave;
}

async function loadDailyNotes() {
  const standupDate = els.date.value;
  activeDailyNotesDate = standupDate;
  TeamNotesRecovery.clearView();
  els.dailyNotes.contentEditable = "false";
  els.dailyNotes.replaceChildren();
  document.querySelector('[data-copy-editor][aria-controls="dailyNotes"]').disabled = true;
  els.dailyNotesDate.textContent = formatDate(els.date.value);
  els.dailyNotesStatus.textContent = "Loading daily notes...";

  try {
    const entry = await convexQuery("standups:getDayNotes", {
      teamId: TEAM_ID,
      standupDate: els.date.value,
    });

    if (standupDate !== els.date.value) return;
    dailyNotesDirty = false;
    dailyNotesRevision++;
    els.dailyNotes.contentEditable = "true";
    isHydrating = true;
    setEditorHtml(els.dailyNotes, entry?.notes || "");
    TeamNotesRecovery.load({ personName: GENERAL_VIEW, standupDate });
    document.querySelector('[data-copy-editor][aria-controls="dailyNotes"]').disabled = false;
    isHydrating = false;
    els.dailyNotesStatus.textContent = entry ? `Last saved ${formatTime(entry.updatedAt)}` : "Daily notes ready";
  } catch (error) {
    console.error(error);
    isHydrating = false;
    els.dailyNotesStatus.textContent = getConvexMissingFunctionMessage(error) || "Could not load daily notes.";
  }
}

async function loadFathomNotes() {
  const version = ++fathomNotesLoadVersion;
  const standupDate = els.date.value;
  fathomNotesForDate = [];
  fathomNotesError = "";
  closeNotetakerModal();
  els.notetakerDate.textContent = formatDate(standupDate);
  els.notetakerModalDate.textContent = formatDate(standupDate);
  els.notetakerSummary.textContent = "Loading meeting notes...";
  els.notetakerStatus.textContent = "Loading notetaker notes...";
  els.notetakerViewButton.disabled = true;
  els.notetakerViewButton.setAttribute("aria-busy", "true");

  try {
    const notes = await convexQuery("standups:listFathomNotesForDate", {
      teamId: TEAM_ID,
      standupDate,
    });
    if (version !== fathomNotesLoadVersion || standupDate !== els.date.value) return;
    fathomNotesForDate = notes || [];
    renderFathomNotesSummary();
  } catch (error) {
    if (version !== fathomNotesLoadVersion || standupDate !== els.date.value) return;
    console.error(error);
    fathomNotesForDate = [];
    fathomNotesError = "Couldn't load meeting notes. Choose this date again to retry.";
    els.notetakerSummary.textContent = "Could not load meeting notes.";
    els.notetakerStatus.textContent = getConvexMissingFunctionMessage(error) || "Notetaker notes unavailable.";
  } finally {
    if (version === fathomNotesLoadVersion) {
      if (!els.notetakerModal.hidden) renderFathomNotesModal();
      els.notetakerViewButton.disabled = false;
      els.notetakerViewButton.setAttribute("aria-busy", "false");
    }
  }
}

function renderFathomNotesSummary() {
  const count = fathomNotesForDate.length;
  els.notetakerSummary.textContent = count
    ? `${count} Affilignment meeting${count === 1 ? "" : "s"} imported for this date.`
    : "No Affilignment meeting notes imported for this date.";
  els.notetakerStatus.textContent = "";
}

async function saveDailyNotes({ silent = false } = {}) {
  const standupDate = activeDailyNotesDate || els.date.value;
  if (!standupDate) return true;
  const revision = dailyNotesRevision;
  const payload = { teamId: TEAM_ID, standupDate, notes: getEditorHtml(els.dailyNotes) };
  if (!silent) els.dailyNotesStatus.textContent = "Saving team notes…";
  pendingDailyNotesSave = pendingDailyNotesSave.then(async () => {
    try {
      await convexMutation("standups:saveDayNotes", payload);
      TeamNotesRecovery.saved({ personName: GENERAL_VIEW, standupDate }, { dailyNotes: payload.notes });
      if (revision === dailyNotesRevision) {
        dailyNotesDirty = false;
        els.dailyNotesStatus.textContent = `Last saved ${formatTime(Date.now())}`;
      }
      return true;
    } catch (error) {
      console.error(error);
      els.dailyNotesStatus.textContent = "Couldn't save team notes. Edit again to retry.";
      return false;
    }
  });
  return pendingDailyNotesSave;
}

function openNotetakerModal() {
  renderFathomNotesModal();
  els.notetakerModal.removeAttribute("hidden");
  els.notetakerCloseButton.focus();
}

function closeNotetakerModal() {
  const wasOpen = !els.notetakerModal.hidden;
  els.notetakerModal.setAttribute("hidden", "");
  if (wasOpen) els.notetakerViewButton.focus({ preventScroll: true });
}

function renderFathomNotesModal() {
  if (!fathomNotesForDate.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = fathomNotesError || "No meeting notes imported for this date yet.";
    els.notetakerModalContent.replaceChildren(empty);
    return;
  }

  els.notetakerModalContent.replaceChildren(...fathomNotesForDate.map(renderFathomNoteCard));
}

function renderFathomNoteCard(note) {
  const card = document.createElement("article");
  const header = document.createElement("div");
  const headerText = document.createElement("div");
  const headerActions = document.createElement("div");
  const title = document.createElement("h3");
  const meta = document.createElement("p");

  card.className = "notetaker-note-card";
  header.className = "notetaker-note-header";
  headerText.className = "notetaker-note-header-text";
  headerActions.className = "notetaker-note-actions";
  title.textContent = note.title || note.meetingTitle || "Affilignment";
  meta.textContent = [note.startedAt ? formatMeetingTimestamp(note.startedAt) : "", note.recordingId?.startsWith("wispr:") ? "Imported from Wispr Flow" : "Imported from Fathom"]
    .filter(Boolean)
    .join(" · ");

  headerText.append(title, meta);
  if (note.shareUrl || note.meetingUrl) {
    const link = document.createElement("a");
    link.href = note.shareUrl || note.meetingUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open recording";
    headerActions.append(link);
  }

  header.append(headerText, headerActions);
  card.append(header, buildNotetakerContent(note));
  return card;
}

function buildNotetakerContent(note) {
  const content = document.createElement("div");
  content.className = "notetaker-note-body";

  if (!note.html?.trim()) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Imported before note content was stored. Future scheduled syncs will store the full summary here.";
    content.append(empty);
    return content;
  }

  const actionItems = normalizeFathomActionItems(note.actionItems);
  if (actionItems.length) content.append(renderFathomActionItems(actionItems));

  const template = document.createElement("template");
  template.innerHTML = sanitizeRichText(note.html);
  removeGeneratedFathomHeader(template.content);
  if (!note.recordingId?.startsWith("wispr:")) removeActionItemsSection(template.content);
  const sections = sectionizeNotetakerBlocks(extractNotetakerBlocks(template.content));
  if (!sections.length) {
    if (!actionItems.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No readable notetaker notes were found for this meeting.";
      content.append(empty);
    }
    return content;
  }

  content.append(...sections.map(renderNotetakerSection));
  return content;
}

function removeGeneratedFathomHeader(fragment) {
  const firstElement = [...fragment.childNodes].find((node) => node.nodeType === Node.ELEMENT_NODE);
  if (!firstElement) return;
  if (/^Fathom:/i.test(firstElement.textContent.trim())) firstElement.remove();
}

function removeActionItemsSection(fragment) {
  const children = [...fragment.childNodes];
  const actionHeadingIndex = children.findIndex((node) => /^Action items$/i.test(node.textContent?.trim() || ""));
  if (actionHeadingIndex === -1) return;

  children.slice(actionHeadingIndex).forEach((node) => node.remove());
}

function normalizeFathomActionItems(value) {
  return Array.isArray(value)
    ? value
        .map((item) => ({
          description: cleanNotetakerTextValue(item?.description || ""),
          completed: Boolean(item?.completed),
          playbackUrl: item?.playbackUrl || "",
          assigneeName: item?.assigneeName || "",
          assigneeEmail: item?.assigneeEmail || "",
        }))
        .filter((item) => item.description)
    : [];
}

function renderFathomActionItems(items) {
  const section = document.createElement("section");
  const header = document.createElement("div");
  const title = document.createElement("h3");
  const count = document.createElement("span");
  const list = document.createElement("div");

  section.className = "notetaker-action-panel";
  header.className = "notetaker-action-header";
  title.textContent = "Action Items";
  count.textContent = `${items.length} to confirm`;
  list.className = "notetaker-action-list";
  list.append(...items.map(renderFathomActionItem));
  header.append(title, count);
  section.append(header, list);
  return section;
}

function renderFathomActionItem(item) {
  const row = document.createElement("article");
  const check = document.createElement("span");
  const body = document.createElement("div");
  const text = document.createElement("p");
  const meta = document.createElement("div");

  row.className = `notetaker-action-item${item.completed ? " is-complete" : ""}`;
  check.className = "notetaker-action-check";
  check.textContent = item.completed ? "✓" : "";
  body.className = "notetaker-action-body";
  appendInlineNotetakerText(text, item.description);
  meta.className = "notetaker-action-meta";

  if (item.assigneeName || item.assigneeEmail) {
    const assignee = document.createElement("span");
    assignee.textContent = item.assigneeName || item.assigneeEmail;
    meta.append(assignee);
  }
  if (item.playbackUrl) {
    const link = document.createElement("a");
    link.href = item.playbackUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Jump to moment";
    meta.append(link);
  }

  body.append(text);
  if (meta.childElementCount) body.append(meta);
  row.append(check, body);
  return row;
}

function extractNotetakerBlocks(root) {
  const blocks = [];
  root.childNodes.forEach((node) => {
    if (!node.textContent?.trim()) return;

    if (node.nodeType !== Node.ELEMENT_NODE) {
      pushNotetakerTextBlock(blocks, node.textContent || "");
      return;
    }

    const element = node;
    const tagName = element.tagName;
    if (tagName === "UL" || tagName === "OL") {
      element.querySelectorAll("li").forEach((item) => {
        pushNotetakerTextBlock(blocks, item.textContent || "", { preferListItem: true });
      });
      return;
    }

    const heading = getNotetakerHeading(element);
    if (heading) {
      blocks.push({ type: "heading", text: heading });
      return;
    }

    pushNotetakerTextBlock(blocks, element.textContent || "");
  });
  return blocks;
}

function pushNotetakerTextBlock(blocks, value, options = {}) {
  const lines = String(value)
    .split(/\n+/)
    .map(cleanNotetakerTextValue)
    .filter(Boolean);

  lines.forEach((line) => {
    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    if (options.preferListItem || bullet || numbered) {
      blocks.push({ type: "listItem", text: bullet?.[1] || numbered?.[1] || line });
    } else {
      blocks.push({ type: "paragraph", text: line });
    }
  });
}

function cleanNotetakerTextValue(value) {
  return value
    .replace(/\[\s*\d{1,2}:\d{2}(?::\d{2})?\s*\]/g, "")
    .replace(/(^|\s)\d{1,2}:\d{2}(?::\d{2})?\s*[-–—]\s*/g, "$1")
    .replace(/\((?:https?:\/\/)?fathom\.video\/[^)]*(?:timestamp|tab=summary)[^)]*\)/gi, "")
    .replace(/\[([^\]]+)\]\((?:https?:\/\/)?fathom\.video\/[^)]*\)/gi, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "**$1**")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function sectionizeNotetakerBlocks(blocks) {
  const sections = [];
  let current = null;

  blocks.forEach((block) => {
    if (block.type === "heading") {
      current = { title: block.text, blocks: [] };
      sections.push(current);
      return;
    }

    if (!current) {
      current = { title: "Summary", blocks: [] };
      sections.push(current);
    }
    current.blocks.push(block);
  });

  return sections.filter((section) => section.blocks.length);
}

function getNotetakerHeading(node) {
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const element = node;
  const text = element.textContent.trim();
  if (!text || text.length > 80) return "";
  const strong = element.querySelector("strong, b");
  const onlyStrongText = strong?.textContent?.trim() === text;
  return onlyStrongText ? text.replace(/:$/, "") : "";
}

function renderNotetakerSection(section) {
  const wrapper = document.createElement("section");
  const title = document.createElement("h3");
  const body = document.createElement("div");
  const isActionSection = /action|follow.?up|next step/i.test(section.title);

  wrapper.className = `notetaker-section${isActionSection ? " notetaker-section-actions" : ""}`;
  title.className = "notetaker-section-title";
  title.textContent = section.title;
  body.className = "notetaker-section-body";
  appendNotetakerBlocks(body, section.blocks);
  wrapper.append(title, body);
  return wrapper;
}

function appendNotetakerBlocks(container, blocks) {
  let list = null;
  const closeList = () => {
    if (!list) return;
    container.append(list);
    list = null;
  };

  blocks.forEach((block) => {
    if (block.type === "listItem") {
      if (!list) list = document.createElement("ul");
      const item = document.createElement("li");
      appendInlineNotetakerText(item, block.text);
      list.append(item);
      return;
    }

    closeList();
    const paragraph = document.createElement("p");
    appendInlineNotetakerText(paragraph, block.text);
    container.append(paragraph);
  });
  closeList();
}

function appendInlineNotetakerText(parent, value) {
  const tokens = parseInlineNotetakerTokens(value);
  if (!tokens.length) {
    parent.textContent = value;
    return;
  }

  tokens.forEach((token) => {
    if (token.type === "text") {
      parent.append(document.createTextNode(token.value));
      return;
    }
    if (token.type === "strong") {
      const strong = document.createElement("strong");
      strong.textContent = token.value;
      parent.append(strong);
      return;
    }
    if (token.type === "link") {
      const link = document.createElement("a");
      link.href = token.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = token.value;
      parent.append(link);
    }
  });
}

function parseInlineNotetakerTokens(value) {
  const tokens = [];
  const pattern = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)|\*\*([^*]+)\*\*/g;
  let cursor = 0;
  let match;

  while ((match = pattern.exec(value))) {
    if (match.index > cursor) tokens.push({ type: "text", value: value.slice(cursor, match.index) });
    if (match[1]) {
      tokens.push({ type: "link", value: match[1], href: match[2] });
    } else {
      tokens.push({ type: "strong", value: match[3] });
    }
    cursor = pattern.lastIndex;
  }

  if (cursor < value.length) tokens.push({ type: "text", value: value.slice(cursor) });
  return tokens;
}

function getConvexMissingFunctionMessage(error) {
  if (!String(error?.message || "").includes("Could not find public function")) return "";
  return "Daily notes need Convex deploy.";
}

function fillCurrent(entry) {
  standupDirty = false;
  standupRevision++;
  document.querySelector("#saveRetry").hidden = true;
  isHydrating = true;
  setEditorHtml(els.yesterday, entry?.yesterday || "");
  setEditorHtml(els.today, entry?.today || "");
  setEditorHtml(els.blockers, entry?.blockers || "");
  setEditorHtml(els.notes, entry?.notes || "");
  isHydrating = false;
  updateSpotlightSections();
  if (entry) {
    els.saveStatus.textContent = `Last saved ${formatTime(entry.updatedAt)}`;
  } else {
    els.saveStatus.textContent = "Autosave ready";
  }
}

async function reloadItemComments() {
  await loadCommentsForDate();
}

function renderItemComments() {
  clearEditorCommentMarkers();
  COMMENT_FIELDS.forEach((fieldName) => {
    const editor = els[fieldName];
    const groups = groupComments(standupComments.filter((comment) => comment.fieldName === fieldName));
    groups.forEach((group) => addCommentMarker(editor, group));
  });
  renderCommentHighlights();
}

function clearItemComments() {
  standupComments = [];
  clearEditorCommentMarkers();
}

async function loadCommentsForDate() {
  const requestedDate = els.date.value;
  els.commentsDate.textContent = formatDate(els.date.value);
  document.querySelector("#addGeneralComment").disabled = true;
  els.commentsSummary.textContent = "Loading comments...";
  els.commentsOverview.replaceChildren();

  try {
    const results = await Promise.all(
      [GENERAL_VIEW, ...TEAM_MEMBERS].map((personName) =>
        convexQuery("standups:listItemComments", {
          teamId: TEAM_ID,
          standupDate: requestedDate,
          personName,
        }),
      ),
    );
    if (els.date.value !== requestedDate) return;
    commentsForDate = results.flat().sort((a, b) => a.createdAt - b.createdAt);
    document.querySelector("#addGeneralComment").disabled = false;
    const selectedPerson = els.personName.value.trim();
    standupComments = selectedPerson && selectedPerson !== GENERAL_VIEW
      ? commentsForDate.filter((comment) => comment.personName === selectedPerson)
      : [];
    renderGlobalComments();
    renderItemComments();
  } catch (error) {
    if (els.date.value !== requestedDate) return;
    console.error(error);
    commentsForDate = [];
    standupComments = [];
    els.commentsCount.textContent = "0";
    els.commentsSummary.textContent = "Could not load comments.";
    clearEditorCommentMarkers();
  }
}

function renderGlobalComments() {
  const visibleComments = isGeneralView() ? commentsForDate : commentsForDate.filter((comment) => comment.personName === els.personName.value);
  const groups = groupComments(visibleComments);
  const pending = new Map(commentDrafts(els.date.value));
  for (const thread of openCommentThreads.values()) {
    if (thread.date === els.date.value) pending.set(thread.target.key, thread);
  }
  for (const group of groups) pending.delete(group.key);
  const drafts = [...pending.values()].map(draft => draft.target)
    .filter(target => isGeneralView() || target.personName === els.personName.value);
  els.commentsCount.textContent = String(groups.length);
  els.commentsCount.setAttribute("aria-label", `${groups.length} comment thread${groups.length === 1 ? "" : "s"}`);
  els.commentsSummary.textContent = !isGeneralView()
    ? groups.length ? `${groups.length} thread${groups.length === 1 ? "" : "s"} for ${els.personName.value}.` : `No comments for ${els.personName.value} yet.`
    : groups.length ? `${groups.length} comment thread${groups.length === 1 ? "" : "s"} across today’s discussions and updates.` : "No comments for this date yet.";
  els.commentsOverview.replaceChildren(...[...drafts, ...groups].map(renderGlobalCommentButton));
  document.querySelector("#mobileCommentCount").textContent = String(groups.length);
  document.querySelector("#headerCommentCount").textContent = String(groups.length);
}

function renderGlobalCommentButton(group) {
  const button = document.createElement("button");
  const marker = document.createElement("span");
  const copy = document.createElement("span");
  const meta = document.createElement("span");
  const excerpt = document.createElement("span");

  button.type = "button";
  button.className = "comment-overview-item";
  marker.className = "comment-overview-marker";
  marker.textContent = group.comments.length ? String(group.comments.length) : "＋";
  copy.className = "comment-overview-copy";
  meta.className = "comment-overview-meta";
  meta.textContent = group.personName === GENERAL_VIEW ? "General discussion" : `${group.personName} · ${COMMENT_FIELD_LABELS[group.fieldName] || group.fieldName}`;
  excerpt.className = "comment-overview-excerpt";
  const hasDraft = commentDrafts(els.date.value).has(group.key);
  excerpt.textContent = (hasDraft ? "Draft · " : "") + (group.comments[0]?.comment || "New comment");
  copy.append(meta, excerpt);
  button.append(marker, copy);
  if (activeCommentKey === group.key) {
    button.classList.add("is-active");
    button.setAttribute("aria-current", "true");
  }
  button.addEventListener("click", () => openCommentThread(group, { opener: button }));
  return button;
}

function groupComments(comments) {
  const grouped = new Map();
  comments.forEach((comment) => {
    const key = `${comment.personKey}:${comment.fieldName}:${comment.itemKey}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        key,
        personKey: comment.personKey,
        personName: comment.personName,
        fieldName: comment.fieldName,
        itemKey: comment.itemKey,
        itemText: comment.itemText,
        comments: [],
      });
    }
    grouped.get(key).comments.push(comment);
  });
  return [...grouped.values()].sort((a, b) => {
    const latestA = a.comments.at(-1)?.createdAt || 0;
    const latestB = b.comments.at(-1)?.createdAt || 0;
    return latestB - latestA;
  });
}

function addCommentMarker(editor, group) {
  const block = findCommentTargetBlock(editor, group);
  if (!block) return;

  const marker = document.createElement("button");
  marker.type = "button";
  marker.className = "comment-marker";
  marker.contentEditable = "false";
  marker.dataset.count = String(group.comments.length);
  marker.setAttribute(
    "aria-label",
    `View ${group.comments.length} comment${group.comments.length === 1 ? "" : "s"} on this item`,
  );
  marker.setAttribute("title", "View comments");
  marker.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openCommentThread(group, { opener: marker });
  });
  block.classList.add("has-comment-marker");
  block.append(marker);
}

// Build a text-to-DOM map without inserting wrappers into the editable content.
// Spaces between blocks and <br>s let selections span formatting and list items.
function commentTextIndex(editor) {
  const chars = [];
  const append = (value, start, end) => {
    const char = /\s/.test(value) ? " " : value;
    if (char === " " && !chars.length) return;
    if (char === " " && chars.at(-1)?.char === " ") chars.at(-1).end = end;
    else chars.push({ char, start, end });
  };
  const visit = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      for (let offset = 0; offset < node.length; offset++) {
        append(node.data[offset], { node, offset }, { node, offset: offset + 1 });
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches(".comment-marker")) return;
    [...node.childNodes].forEach((child, offset) => {
      const isBlock = child.nodeType === Node.ELEMENT_NODE && /^(LI|P|DIV|BR)$/.test(child.tagName);
      if (isBlock) append(" ", { node, offset }, { node, offset });
      visit(child);
      if (isBlock) append(" ", { node, offset: offset + 1 }, { node, offset: offset + 1 });
    });
  };
  visit(editor);
  if (chars.at(-1)?.char === " ") chars.pop();
  return { text: chars.map((entry) => entry.char).join(""), chars };
}

function indexedCommentRange(index, start, end) {
  if (start < 0 || end <= start || !index.chars[start] || !index.chars[end - 1]) return null;
  const range = document.createRange();
  const first = index.chars[start].start;
  const last = index.chars[end - 1].end;
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset);
  return range;
}

function resolveCommentRange(editor, target) {
  const index = commentTextIndex(editor);
  const quote = normalizeItemText(target.itemText);
  if (!quote) return null;
  let anchor;
  // Keep existing threads compatible; new keys carry selection context alongside
  // their unique thread ID using the backend's existing opaque itemKey field.
  const encoded = target.itemKey.split(":range-v1:")[1];
  if (encoded) {
    try { anchor = JSON.parse(decodeURIComponent(encoded)); } catch { return null; }
    if (!Number.isInteger(anchor?.start) || !Number.isInteger(anchor?.end) ||
        typeof anchor.prefix !== "string" || typeof anchor.suffix !== "string") return null;
  }
  const matches = [];
  for (let start = index.text.indexOf(quote); start !== -1; start = index.text.indexOf(quote, start + 1)) {
    matches.push(start);
  }
  let start;
  if (anchor) {
    const scores = matches.map((offset) => ({ offset, score:
      Number(anchor.prefix ? index.text.slice(0, offset).endsWith(anchor.prefix) : offset === 0) +
      Number(anchor.suffix ? index.text.slice(offset + quote.length).startsWith(anchor.suffix) : offset + quote.length === index.text.length),
    }));
    const best = Math.max(0, ...scores.map((entry) => entry.score));
    const contextual = scores.filter((entry) => best > 0 && entry.score === best).map((entry) => entry.offset);
    start = contextual.includes(anchor.start) ? anchor.start : contextual.length === 1 ? contextual[0] : undefined;
  }
  if (start === undefined && !anchor && matches.length === 1) start = matches[0];
  // An old or edited ambiguous quote has no trustworthy location. It remains
  // available in the overview instead of highlighting unrelated text.
  return start === undefined ? null : indexedCommentRange(index, start, start + quote.length);
}

function findCommentTargetBlock(editor, group) {
  const range = resolveCommentRange(editor, group);
  if (!range) return null;
  const node = range.startContainer.nodeType === Node.TEXT_NODE ? range.startContainer.parentElement : range.startContainer;
  const block = node.closest("li, p, div");
  return block && editor.contains(block) ? block : editor;
}

function renderCommentHighlights() {
  commentHitTargets.clear();
  if (spotlightMode ? !spotlightCommentsVisible : !editingCommentsVisible) {
    window.CSS?.highlights?.delete("standup-comments");
    window.CSS?.highlights?.delete("standup-active-comment");
    return;
  }
  const targets = new Map(groupComments(standupComments).map((group) => [group.key, group]));
  const active = openCommentThreads.get(activeCommentKey);
  if (!isGeneralView() && active?.target.personName === els.personName.value) targets.set(activeCommentKey, active.target);
  const ranges = [];
  const activeRanges = [];
  targets.forEach((target, key) => {
    const editor = els[target.fieldName];
    if (isGeneralView() || !editor || target.personName !== els.personName.value) return;
    const range = resolveCommentRange(editor, target);
    if (!range) return;
    ranges.push(range);
    if (key === activeCommentKey) activeRanges.push(range);
    commentHitTargets.set(key, { target, range, editor });
  });
  if (window.CSS?.highlights && window.Highlight) {
    CSS.highlights.set("standup-comments", new Highlight(...ranges));
    const focused = new Highlight(...activeRanges);
    focused.priority = 1;
    CSS.highlights.set("standup-active-comment", focused);
  }
}

function handleCommentHighlightClick(event) {
  if (event.defaultPrevented || event.target.closest("button") || !window.getSelection()?.isCollapsed) return;
  const hits = [...commentHitTargets.values()].filter(({ editor, range }) =>
    editor === event.currentTarget && [...range.getClientRects()].some((rect) =>
      event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom));
  // For overlapping selections, prefer the most specific (shortest) quote.
  hits.sort((a, b) => a.target.itemText.length - b.target.itemText.length);
  if (hits[0]) openCommentThread(hits[0].target, { opener: hits[0].editor });
}

function clearEditorCommentMarkers() {
  commentHitTargets.clear();
  window.CSS?.highlights?.delete("standup-comments");
  window.CSS?.highlights?.delete("standup-active-comment");
  personEditors.forEach((editor) => {
    editor.querySelectorAll(".comment-marker").forEach((marker) => marker.remove());
    editor.classList.remove("has-comment-marker");
    editor.querySelectorAll(".has-comment-marker").forEach((block) => block.classList.remove("has-comment-marker"));
  });
}

function addCommentForEditor(source) {
  if (spotlightMode) return;
  const editor = source.classList.contains("rich-editor") ? source : getToolbarEditor(source);
  if (!personEditors.includes(editor)) return;
  const personName = els.personName.value.trim();
  if (!personName) {
    els.saveStatus.textContent = "Select a person before commenting.";
    return;
  }

  if (source !== editor) restoreEditorSelection(editor);
  const target = getCommentTarget(editor);
  if (!target.itemText) {
    els.saveStatus.textContent = "Put your cursor in an item before commenting.";
    editor.focus();
    return;
  }

  // Each new comment gets its own thread; replies reuse that thread's item key.
  const itemKey = `${target.itemKey}:${crypto.randomUUID()}:range-v1:${encodeURIComponent(JSON.stringify(target.anchor))}`;
  openCommentThread({
    key: `${normalizePersonKey(personName)}:${editor.id}:${itemKey}`,
    personKey: normalizePersonKey(personName),
    personName,
    fieldName: editor.id,
    itemKey,
    itemText: target.itemText,
    comments: [],
  }, { opener: editor, focusReply: true, anchor: getCurrentTextBlock() });
}

async function deleteItemComment(commentId) {
  try {
    await convexMutation("standups:deleteItemComment", { commentId });
    els.saveStatus.textContent = `Comment removed ${formatTime(Date.now())}`;
    await reloadItemComments();
    refreshOpenCommentThreads();
  } catch (error) {
    console.error(error);
    els.saveStatus.textContent = "Comment remove failed.";
  }
}

// Unsent text is private to this signed-in tab. Never put it into a shared
// thread or a copied link until the author submits it.
function commentDraftKey(date) {
  return "standups:replies:v1:" + JSON.stringify([viewerEmail, TEAM_ID, date]);
}

function commentDrafts(date) {
  if (!commentDraftsByDay.has(date)) {
    const drafts = new Map();
    try {
      const stored = viewerEmail && sessionStorage.getItem(commentDraftKey(date));
      for (const draft of JSON.parse(stored || "[]")) {
        if (draft?.target?.key && typeof draft.text === "string") drafts.set(draft.target.key, draft);
      }
    } catch { /* The in-memory copy still works if storage is blocked. */ }
    commentDraftsByDay.set(date, drafts);
  }
  return commentDraftsByDay.get(date);
}

function rememberCommentDraft({ date, target, refs }) {
  const drafts = commentDrafts(date);
  const text = refs.commentReply.value;
  if (text.trim()) drafts.set(target.key, { target: { ...target, comments: [] }, text });
  else drafts.delete(target.key);
  if (!viewerEmail) return;
  try {
    if (drafts.size) sessionStorage.setItem(commentDraftKey(date), JSON.stringify([...drafts.values()]));
    else sessionStorage.removeItem(commentDraftKey(date));
  } catch {
    refs.commentReplyStatus.textContent = "Draft backup unavailable. Keep this tab open until you post.";
  }
}

function openCommentThread(target, { opener, focusReply = false, anchor } = {}) {
  if (!isGeneralView() && target.personName !== els.personName.value) return;
  if (spotlightMode && !spotlightCommentsVisible) return;
  if (!spotlightMode && !editingCommentsVisible) {
    editingCommentsVisible = true;
    setSpotlightCommentsVisible(false);
  }
  let thread = openCommentThreads.get(target.key);
  if (!thread) {
    const panel = els.commentThreadTemplate.content.firstElementChild.cloneNode(true);
    const refs = {};
    const suffix = crypto.randomUUID();
    [panel, ...panel.querySelectorAll("[id]")].forEach((element) => {
      refs[element.id] = element;
      element.id += `-${suffix}`;
    });
    panel.setAttribute("aria-labelledby", refs.commentPanelTitle.id);
    refs.commentReplyLabel.htmlFor = refs.commentReply.id;
    thread = { target: { ...target }, panel, refs, opener, anchor,
      date: els.date.value, saving: false };
    openCommentThreads.set(target.key, thread);
    refs.commentReply.value = commentDrafts(thread.date).get(target.key)?.text || "";
    refs.commentPanelContext.textContent = `${target.personName} · ${COMMENT_FIELD_LABELS[target.fieldName] || target.fieldName}`;
    refs.commentHighlight.textContent = target.itemText;
    refs.commentCloseButton.addEventListener("click", () => closeCommentThread(target.key));
    refs.commentReplyForm.addEventListener("submit", (event) => saveCommentReply(event, thread));
    refs.commentReply.addEventListener("input", () => {
      rememberCommentDraft(thread);
      refs.commentReplyButton.disabled = thread.saving || !refs.commentReply.value.trim();
    });
    refs.commentReply.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        refs.commentReplyForm.requestSubmit();
      }
    });
    panel.addEventListener("keydown", event => {
      if (!isMobileBrief() || event.key !== "Tab") return;
      const controls = [...panel.querySelectorAll("button:not(:disabled), textarea, a[href]")].filter(element => element.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
    panel.addEventListener("focusin", () => activateCommentThread(target.key));
    panel.addEventListener("pointerdown", () => activateCommentThread(target.key));
    els.app.append(panel);
    thread.observer = new ResizeObserver(scheduleCommentLayout);
    thread.observer.observe(panel);
    renderCommentThread(thread);
  }
  activateCommentThread(target.key);
  positionCommentThreads();
  if (window.innerWidth > 760) {
    thread.panel.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  if (focusReply || !thread.panel.contains(document.activeElement)) {
    thread.refs.commentReply.focus({ preventScroll: true });
  }
}

function activateCommentThread(key) {
  activeCommentKey = key;
  openCommentThreads.forEach((thread, threadKey) => {
    thread.panel.hidden = key !== threadKey;
    thread.panel.classList.toggle("is-active", key === threadKey);
  });
  document.querySelector("#mobileCommentBackdrop").hidden = !key || !isMobileBrief();
  syncStandupUrl();
  renderGlobalComments();
  scheduleCommentLayout();
}

function closeCommentThread(key, { restoreFocus = true } = {}) {
  const thread = openCommentThreads.get(key);
  if (!thread) return;
  if (thread.refs.commentReply.value.trim() || thread.saving) {
    activateCommentThread(null);
    if (restoreFocus && thread.opener?.isConnected) thread.opener.focus({ preventScroll: true });
    return;
  }
  thread.observer.disconnect();
  thread.panel.remove();
  openCommentThreads.delete(key);
  if (activeCommentKey === key) {
    activeCommentKey = null;
  }
  activateCommentThread(activeCommentKey);
  if (restoreFocus) {
    const next = openCommentThreads.get(activeCommentKey);
    (next?.refs.commentReply || (thread.opener?.isConnected && thread.opener) || els[thread.target.fieldName])?.focus({ preventScroll: true });
  }
  scheduleCommentLayout();
}

function closeAllCommentThreads() {
  openCommentThreads.forEach(thread => { thread.observer.disconnect(); thread.panel.remove(); });
  openCommentThreads.clear();
  activateCommentThread(null);
}

function scheduleCommentLayout() {
  cancelAnimationFrame(commentLayoutFrame);
  commentLayoutFrame = requestAnimationFrame(positionCommentThreads);
}

function positionCommentThreads() {
  const viewport = window.visualViewport;
  document.body.classList.toggle("is-keyboard-open", window.innerWidth <= 760 &&
    Boolean(viewport && window.innerHeight - viewport.height > 120));
  renderCommentHighlights();
  openCommentThreads.forEach((thread) => {
    if (thread.panel.hidden) return;
    if (isMobileBrief()) thread.panel.setAttribute("aria-modal", "true");
    else thread.panel.removeAttribute("aria-modal");
    const editor = !isGeneralView() && thread.target.personName === els.personName.value ? els[thread.target.fieldName] : null;
    const anchor = thread.anchor?.isConnected ? thread.anchor
      : editor && findCommentTargetBlock(editor, thread.target);

    if (window.innerWidth <= 760) {
      thread.panel.style.removeProperty("left");
      const visibleHeight = viewport?.height || window.innerHeight;
      thread.panel.style.maxHeight = `${Math.max(120, visibleHeight - 24)}px`;
      thread.panel.style.bottom = "auto";
      thread.panel.style.top = `${(viewport?.offsetTop || 0) + Math.max(12, visibleHeight - thread.panel.offsetHeight - 12)}px`;
      return;
    }
    thread.panel.style.removeProperty("max-height");
    thread.panel.style.removeProperty("bottom");
    const range = commentHitTargets.get(thread.target.key)?.range;
    const rect = range?.getClientRects()[0] || (anchor || thread.opener?.isConnected && thread.opener || els.commentsOverview).getBoundingClientRect();
    const edge = editor?.getBoundingClientRect() || rect;
    const width = thread.panel.offsetWidth;
    let left = edge.right + 16;
    const sidebar = document.querySelector(".daily-list").getBoundingClientRect();
    const coversSidebar = sidebar.width > 0 && sidebar.left >= edge.right && left < sidebar.right && left + width > sidebar.left;
    if (left + width > window.innerWidth - 16 || coversSidebar) {
      left = edge.left - width - 16;
    }
    left = Math.max(16, Math.min(left, window.innerWidth - width - 16));
    const controlsBottom = document.querySelector("#meetingControls").getBoundingClientRect().bottom;
    const inset = controlsBottom + 12;
    const height = thread.panel.offsetHeight;
    let y = Math.max(inset, Math.min(window.innerHeight - height - 12, rect.top - 12));
    // Keep the other threads clickable when the popup shares the left page.
    if (editor && sidebar.left < edge.left) {
      const list = els.commentsOverview.getBoundingClientRect();
      if (y + height > list.top && y < list.bottom) {
        if (list.top - height - 12 >= inset) y = list.top - height - 12;
        else if (list.bottom + height + 12 < window.innerHeight) y = list.bottom + 12;
        else left = Math.min(window.innerWidth - width - 16, list.right + 12);
      }
    }
    thread.panel.style.left = `${left + window.scrollX}px`;
    thread.panel.style.top = `${window.scrollY + y}px`;
  });
}

function renderCommentThread(thread) {
  const { refs, target } = thread;
  const isNew = !target.comments.length;
  refs.commentPanelTitle.textContent = isNew ? "New comment" : "Comment thread";
  refs.commentReplyLabel.textContent = isNew ? "Comment" : "Reply";
  refs.commentReply.placeholder = isNew ? "Add a comment…" : "Reply to this thread…";
  refs.commentReplyButton.textContent = thread.saving ? "Saving…" : isNew ? "Comment" : "Reply";
  refs.commentReplyButton.disabled = thread.saving || !refs.commentReply.value.trim();
  refs.commentThread.hidden = isNew;
  refs.commentThread.replaceChildren(...target.comments.map(renderCommentMessage));
  scheduleCommentLayout();
}

function renderCommentMessage(comment) {
  const message = document.createElement("article");
  const header = document.createElement("div");
  const author = document.createElement("strong");
  const time = document.createElement("span");
  const body = document.createElement("p");
  const remove = document.createElement("button");

  message.className = "comment-message";
  header.className = "comment-message-header";
  author.textContent = comment.authorEmail || "Standup comment";
  time.textContent = formatTime(comment.createdAt);
  body.textContent = comment.comment;
  remove.type = "button";
  remove.textContent = "Remove";
  remove.addEventListener("click", () => deleteItemComment(comment._id));
  header.append(author, time, remove);
  message.append(header, body);
  return message;
}

async function saveCommentReply(event, thread) {
  event.preventDefault();
  const { refs, target, date } = thread;
  const comment = refs.commentReply.value.trim();
  if (!comment || thread.saving) return;

  thread.saving = true;
  refs.commentReply.readOnly = true;
  refs.commentReplyStatus.textContent = "Saving comment…";
  renderCommentThread(thread);
  try {
    if (!await flushAutosave()) throw new Error("Save the update before posting a comment.");
    await convexMutation("standups:saveItemComment", {
      teamId: TEAM_ID,
      standupDate: date,
      personName: target.personName,
      fieldName: target.fieldName,
      itemKey: target.itemKey,
      itemText: target.itemText,
      comment,
    });
    refs.commentReply.value = "";
    rememberCommentDraft(thread);
    if (els.date.value === date) {
      els.saveStatus.textContent = `Comment saved ${formatTime(Date.now())}`;
      await reloadItemComments();
      refreshOpenCommentThreads();
    }
    refs.commentReplyStatus.textContent = "Comment added";
  } catch (error) {
    console.error(error);
    refs.commentReplyStatus.textContent = "Comment could not be saved. Try again.";
  } finally {
    thread.saving = false;
    refs.commentReply.readOnly = false;
    renderCommentThread(thread);
  }
}

function refreshOpenCommentThreads() {
  const groups = groupComments(commentsForDate);
  openCommentThreads.forEach((thread) => {
    const refreshed = groups.find((group) => group.key === thread.target.key);
    thread.target = refreshed || { ...thread.target, comments: [] };
    renderCommentThread(thread);
  });
  renderGlobalComments();
}

function detailsHidden() {
  return isGeneralView() && window.innerWidth > 1100 && els.app.classList.contains("details-closed");
}

function setSidebar(name, closed) {
  els.app.classList.toggle(name + "-closed", closed);
  const button = document.getElementById(name + "Toggle");
  button.setAttribute("aria-expanded", String(!closed));
  button.title = (closed ? "Expand " : "Collapse ") + name + " sidebar";
  button.setAttribute("aria-label", button.title);
}

function updatePlanDisclosure() {
  const expanded = planVisibility ? planVisibility === "open" : !isMobileBrief();
  els.app.classList.toggle("plan-collapsed", !expanded);
  const toggle = document.querySelector("#previousToggle");
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.title = expanded ? "Collapse previous plan" : "Expand previous plan";
  document.querySelector("#previousPanel").hidden = !expanded;
  scheduleCommentLayout();
}

function configureDaybookPanels() {
  setSidebar("team", initialStandupRoute.teamClosed);
  setSidebar("details", initialStandupRoute.detailsClosed);
  updatePlanDisclosure();
  window.matchMedia("(max-width: 760px)").addEventListener("change", updatePlanDisclosure);
  for (const name of ["team", "details"]) {
    const button = document.getElementById(name + "Toggle");
    button.addEventListener("click", () => {
      setSidebar(name, button.getAttribute("aria-expanded") === "true");
      if (name === "team") updateGeneralView();
      else setSpotlightCommentsVisible(false);
      scheduleCommentLayout();
    });
  }
  const toggle = document.querySelector("#previousToggle");
  toggle.addEventListener("click", () => {
    const collapse = toggle.getAttribute("aria-expanded") === "true";
    planVisibility = collapse ? "closed" : "open";
    if (collapse) els.previousContent.querySelector("details")?.removeAttribute("open");
    updatePlanDisclosure();
    syncStandupUrl();
  });

  const dialog = document.querySelector("#comparisonDialog");
  document.querySelector("#chooseComparison").addEventListener("click", openComparisonPicker);
  document.querySelector("#resetComparison").addEventListener("click", () => selectComparison(null));
  document.querySelector("#closePicker").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (!document.querySelector("dialog[open]")) document.querySelector("#chooseComparison").focus({ preventScroll: true });
  });
  document.querySelector("#comparisonDate").addEventListener("click", openDatePicker);
  document.querySelector("#comparisonForm").addEventListener("submit", event => {
    event.preventDefault();
    selectComparison(document.querySelector("#comparisonDate").value);
  });
}

// Only request recent submission dates when the picker is opened. The indexed
// prior-entry query skips weekends and other gaps without guessing work days.
async function openComparisonPicker() {
  const context = activeEntryContext;
  if (!context || !personEditingAvailable) return;
  const version = ++pickerVersion;
  const dialog = document.querySelector("#comparisonDialog");
  const field = document.querySelector("#comparisonDate");
  const list = document.querySelector("#recentPlans");
  const { personName, standupDate } = context;
  document.querySelector("#comparisonContext").textContent = `${personName}’s update for ${formatDate(standupDate)} stays open.`;
  field.max = toDateInputValue(addDays(new Date(standupDate + "T12:00:00"), -1));
  field.value = comparisonDate || activePrevious?.standupDate || field.max;
  list.replaceChildren();
  const option = (date, label, note) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.setAttribute("aria-pressed", String(date === comparisonDate));
    const detail = document.createElement("span");
    detail.textContent = note;
    button.append(detail);
    button.addEventListener("click", () => selectComparison(date));
    list.append(button);
    return detail;
  };
  const latest = option(null, "Latest plan", "Automatic");
  dialog.showModal();
  let beforeDate = standupDate;
  try {
    for (let i = 0; i < 4; i++) {
      const entry = i === 0 && !comparisonDate && activePrevious ? activePrevious
        : await convexQuery("standups:getPreviousForPerson", { teamId: TEAM_ID, personName, beforeDate });
      if (!dialog.open || version !== pickerVersion || context !== activeEntryContext) return;
      if (!entry || !entry.standupDate || entry.standupDate >= beforeDate) break;
      beforeDate = entry.standupDate;
      if (!i) latest.textContent = formatShortDate(beforeDate);
      else option(beforeDate, pageDate(beforeDate), beforeDate === comparisonDate ? "Selected" : "");
    }
  } catch {
    if (dialog.open && version === pickerVersion) list.append("Recent plans unavailable. Choose a date below.");
  }
}

async function readComparison(personName, standupDate, date) {
  try {
    const entry = date
      ? await convexQuery("standups:getForPersonAndDate", { teamId: TEAM_ID, personName, standupDate: date })
      : await convexQuery("standups:getPreviousForPerson", { teamId: TEAM_ID, personName, beforeDate: standupDate });
    return { entry };
  } catch (error) {
    // A historical read must never make today's document unavailable.
    return { entry: null, error };
  }
}

async function selectComparison(date) {
  const context = activeEntryContext;
  if (!context || !personEditingAvailable || (date && date >= context.standupDate)) return;
  document.querySelector("#comparisonDialog").close();
  const version = ++comparisonVersion;
  const { personName, standupDate } = context;
  comparisonDate = date;
  activePrevious = null;
  document.querySelector("#copyPlan").disabled = true;
  document.querySelector("#resetComparison").hidden = !date;
  els.previousContent.textContent = "Loading plan…";
  els.previousTitle.textContent = date ? pageDate(date) : "Latest plan";
  syncStandupUrl();
  const comparison = await readComparison(personName, standupDate, date);
  if (version !== comparisonVersion || context !== activeEntryContext) return;
  renderPrevious(comparison.entry, personName, comparison.error);
  scheduleCommentLayout();
}

function renderPrevious(entry, personName, error) {
  activePrevious = entry;
  document.querySelector("#resetComparison").hidden = !comparisonDate;
  document.querySelector("#copyPlan").disabled = spotlightMode || !entry?.today;
  const date = entry?.standupDate || comparisonDate;
  document.querySelector("#previousDate").textContent = date ? formatShortDate(date) : "";
  els.previousTitle.textContent = date ? pageDate(date) : "Choose a date";
  document.querySelector("#chooseComparison").setAttribute("aria-label",
    date ? `Change comparison date, ${formatDate(date)}` : "Choose comparison date");
  if (!entry) {
    els.previousContent.className = "previous-content empty-state";
    els.previousContent.textContent = error ? "Couldn’t load this plan. Choose the date again to retry."
      : date ? `No standup for ${personName} on ${formatDate(date)}.` : "No earlier submission found yet.";
    return;
  }

  els.previousContent.className = "previous-content";
  const tasks = document.createElement("div");
  tasks.id = "daybookTasks";
  els.previousContent.replaceChildren(tasks, renderPreviousDetails(entry));
  DaybookPlan.render(entry);
}

function pageDate(date) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long", month: "short", day: "numeric",
    year: date.slice(0, 4) !== String(new Date().getFullYear()) ? "numeric" : undefined,
  }).format(new Date(`${date}T12:00:00`));
}

function renderSection(title, value, options = {}) {
  const section = document.createElement("section");
  const heading = document.createElement("h3");
  const content = document.createElement("div");
  if (options.className) section.className = options.className;
  heading.textContent = title;
  content.className = "rendered-rich-text";
  content.innerHTML = value?.trim() ? sanitizeRichText(value) : "Nothing entered.";
  section.append(heading);
  if (options.note) {
    const note = document.createElement("p");
    note.className = "section-note";
    note.textContent = options.note;
    section.append(note);
  }
  section.append(content);
  return section;
}

function renderPreviousDetails(entry) {
  const details = document.createElement("details");
  details.className = "previous-details";
  details.addEventListener("toggle", () => { if (details.isConnected) syncStandupUrl(); });
  const summary = document.createElement("summary");
  summary.textContent = "Earlier work, blockers and notes";
  details.append(
    summary,
    renderSection(`Previous day completion`, entry.yesterday, {
      className: "completion-card",
      note: `Already completed before ${formatDate(entry.standupDate)}`,
    }),
    renderSection("Blockers", entry.blockers, { className: "support-card" }),
    renderSection("Notes", entry.notes, { className: "support-card" }),
  );
  return details;
}

function renderEntries(entries) {
  updateMeetingNavigation();
  const sorted = [...entries].sort((a, b) => a.personName.localeCompare(b.personName));
  const submittedNames = new Set(sorted.map((entry) => entry.personName));
  const unsubmitted = TEAM_MEMBERS.filter((name) => !submittedNames.has(name));

  if (sorted.length) {
    els.entriesList.replaceChildren(
      ...sorted.map((entry) => renderRosterButton(entry.personName, `Updated ${formatTime(entry.updatedAt)}`, "submitted")),
    );
  } else {
    els.entriesList.replaceChildren(renderRosterEmpty("No one has submitted for this date yet."));
  }

  if (unsubmitted.length) {
    els.unsubmittedList.replaceChildren(
      ...unsubmitted.map((name) => renderRosterButton(name, "No update yet", "unsubmitted")),
    );
  } else {
    els.unsubmittedList.replaceChildren(renderRosterEmpty("Everyone has submitted."));
  }
}

function renderRosterButton(name, meta, status) {
  const row = els.entryTemplate.content.firstElementChild.cloneNode(true);
  row.classList.add(`entry-row-${status}`);
  row.classList.toggle("is-selected", name === els.personName.value);
  row.setAttribute("aria-pressed", String(name === els.personName.value));
  row.querySelector(".entry-name").textContent = name;
  row.querySelector(".entry-time").textContent = meta;
  row.addEventListener("click", () => {
    els.personName.value = name;
    personPicker.sync();
    loadPersonContext({ scrollToUpdate: true });
  });
  return row;
}

function renderRosterEmpty(message) {
  const p = document.createElement("p");
  p.className = "empty-state";
  p.textContent = message;
  return p;
}

function setEntriesState(message) {
  els.entriesList.replaceChildren(renderRosterEmpty(message));
  els.unsubmittedList.replaceChildren(renderRosterEmpty("Loading roster..."));
}

function clearForm() {
  DaybookRecovery.clearView();
  personEditors.forEach((editor) => setEditorHtml(editor, ""));
  els.saveStatus.textContent = "";
  clearItemComments();
}

function queueEditorAutosave(editor) {
  if (editor === els.dailyNotes) {
    queueDailyNotesAutosave();
    return;
  }

  queueAutosave();
}

function queueAutosave() {
  if (isHydrating) return;
  DaybookPlan.refresh();
  clearTimeout(autosaveTimer);
  const personName = activeEntryContext?.personName;
  if (!personName) {
    els.saveStatus.textContent = "Select a person to autosave";
    return;
  }
  standupDirty = true;
  standupRevision++;
  DaybookRecovery.update(activeEntryContext);
  document.querySelector("#saveRetry").hidden = true;
  els.saveStatus.textContent = "Saving soon...";
  autosaveTimer = window.setTimeout(() => {
    autosaveTimer = null;
    saveStandup({ silent: true });
  }, 800);
}

async function flushAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  await pendingStandupSave;
  if (activeEntryContext && standupDirty) return saveStandup();
  return true;
}

function queueDailyNotesAutosave() {
  if (isHydrating) return;
  TeamNotesRecovery.update();
  clearTimeout(dailyNotesAutosaveTimer);
  dailyNotesDirty = true;
  dailyNotesRevision++;
  els.dailyNotesStatus.textContent = "Saving daily notes soon...";
  dailyNotesAutosaveTimer = window.setTimeout(() => {
    dailyNotesAutosaveTimer = null;
    saveDailyNotes({ silent: true });
  }, 800);
}

async function flushDailyNotesAutosave() {
  clearTimeout(dailyNotesAutosaveTimer);
  dailyNotesAutosaveTimer = null;
  await pendingDailyNotesSave;
  if (dailyNotesDirty) return saveDailyNotes();
  return true;
}

function restoreDocumentContext() {
  const context = activeEntryContext || activeViewContext;
  if (context) {
    els.personName.value = context.personName;
    els.date.value = context.standupDate;
    personPicker.sync();
    updateTodayHeading();
    updateDateShortcuts();
    setPersonEditingEnabled(true);
  }
}

async function jumpToRelativeDate(offsetDays) {
  if (!await flushAutosave() || !await flushDailyNotesAutosave()) return;
  const date = new Date(`${toDateInputValue(new Date())}T12:00:00`);
  date.setDate(date.getDate() + offsetDays);
  els.date.value = toDateInputValue(date);
  handleDateChange();
}

function scheduleMidnightDateReset() {
  clearTimeout(midnightResetTimer);
  const scheduledToday = toDateInputValue(new Date());
  const now = new Date();
  const nextMidnight = new Date(now);
  nextMidnight.setHours(24, 0, 2, 0);
  midnightResetTimer = window.setTimeout(() => {
    resetDateAfterMidnight(scheduledToday);
  }, nextMidnight.getTime() - now.getTime());
}

async function resetDateAfterMidnight(previousToday) {
  const currentToday = toDateInputValue(new Date());
  if (currentToday !== previousToday && els.date.value === previousToday) {
    await flushAutosave();
    await flushDailyNotesAutosave();
    els.date.value = currentToday;
    await handleDateChange();
  } else {
    updateDateShortcuts();
  }
  scheduleMidnightDateReset();
}

function updateDateShortcuts() {
  const today = new Date();
  els.dateJumpButtons.forEach((button) => {
    const shortcutDate = toDateInputValue(addDays(today, Number(button.dataset.dateJump)));
    const isActive = shortcutDate === els.date.value;
    button.classList.toggle("is-active", isActive);
    if (isActive) {
      button.setAttribute("aria-current", "date");
    } else {
      button.removeAttribute("aria-current");
    }
  });
}

function openDatePicker(event) {
  const field = event.currentTarget;
  if (event.type === "focus" && field.dataset.pickerOpening === "true") return;
  if (typeof field.showPicker !== "function") return;

  try {
    field.dataset.pickerOpening = "true";
    field.showPicker();
  } catch (error) {
    // Some browsers only allow showPicker from direct user gestures.
  } finally {
    window.setTimeout(() => {
      delete field.dataset.pickerOpening;
    }, 0);
  }
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function updateTodayHeading() {
  const personName = els.personName.value.trim();
  els.todayEyebrow.textContent = pageDate(els.date.value);
  els.todayTitle.textContent = isGeneralView() ? "General" : personName ? `${personName}'s updates` : "Select a person";
  updateGeneralView();
  renderGlobalComments();
  updateMeetingNavigation();
  document.querySelectorAll(".entry-row").forEach((row) => {
    const selected = row.querySelector(".entry-name").textContent === personName;
    row.classList.toggle("is-selected", selected);
    row.setAttribute("aria-pressed", String(selected));
  });
}

function rememberEditorSelection() {
  const selection = window.getSelection();
  const editor = allEditors.find((candidate) => editorContainsSelection(candidate, selection));
  if (editor) {
    savedEditorSelections.set(editor, selection.getRangeAt(0).cloneRange());
    if (personEditors.includes(editor)) activePersonEditor = editor;
    updateToolbarState();
  }
}

function restoreEditorSelection(editor) {
  const range = savedEditorSelections.get(editor)?.cloneRange();
  editor.focus({ preventScroll: true });
  if (!range || !editor.contains(range.commonAncestorContainer)) return;
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function runEditorCommand(button) {
  const editor = getToolbarEditor(button);
  restoreEditorSelection(editor);
  if (applyEditorCommand(button.dataset.command) === false) return;
  normalizeChecklists(editor);
  rememberEditorSelection();
  updateToolbarState();
  queueEditorAutosave(editor);
  scheduleCommentLayout();
}

function copyEditorContents(button) {
  const editor = getToolbarEditor(button);
  return copyRichText(button, getEditorHtml(editor), getEditorText(editor));
}

async function copyRichText(button, html, text) {
  try {
    if (navigator.clipboard?.write && window.ClipboardItem) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      copyTextFallback(text);
    }

    flashCopyButton(button, "Copied");
  } catch (error) {
    try {
      copyTextFallback(text);
      flashCopyButton(button, "Copied");
    } catch (fallbackError) {
      flashCopyButton(button, "Failed");
    }
  }
}

function flashCopyButton(button, label) {
  const originalLabel = button.dataset.originalLabel || button.textContent;
  button.dataset.originalLabel = originalLabel;
  const status = button.querySelector(".copy-button-status");
  if (status) status.textContent = label;
  else button.textContent = label;
  button.classList.toggle("is-copied", label === "Copied");
  window.clearTimeout(button.copyResetTimer);
  button.copyResetTimer = window.setTimeout(() => {
    if (status) status.textContent = "";
    else button.textContent = originalLabel;
    button.classList.remove("is-copied");
  }, 1300);
}

function copyTextFallback(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function handleEditorKeydown(event) {
  if (spotlightMode && personEditors.includes(event.currentTarget)) return;
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.code === "KeyK") {
    event.preventDefault();
    openLinkDialog(event.currentTarget);
    return;
  }
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.code === "KeyS") {
    event.preventDefault();
    queueEditorAutosave(event.currentTarget);
    event.currentTarget === els.dailyNotes ? flushDailyNotesAutosave() : flushAutosave();
    return;
  }
  if (event.key === "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey && getCurrentListItem()) {
    event.preventDefault();
    if (applyEditorCommand(event.shiftKey ? "outdent" : "indent") === false) return;
    normalizeChecklists(event.currentTarget);
    rememberEditorSelection();
    queueEditorAutosave(event.currentTarget);
    scheduleCommentLayout();
    return;
  }
  if (event.key === "Enter") {
    const item = getCurrentListItem();
    shouldResetNewChecklistItem = isChecklistItem(item) && item.dataset.checked === "true";
  }

  if ((event.metaKey || event.ctrlKey) && event.altKey && event.code === "KeyM") {
    event.preventDefault();
    addCommentForEditor(event.currentTarget);
    return;
  }

  const commandKey = event.metaKey || event.ctrlKey;
  if (!commandKey || !event.shiftKey) return;

  if (event.code === "Digit8") {
    event.preventDefault();
    applyEditorCommand("insertUnorderedList");
  }

  if (event.code === "Digit7") {
    event.preventDefault();
    applyEditorCommand("insertOrderedList");
  }
}

function handleEditorKeyup(event) {
  normalizeChecklists(event.currentTarget);
  updateToolbarState();
  if (event.key === "Enter" && shouldResetNewChecklistItem) {
    setCurrentChecklistItemChecked(false);
    shouldResetNewChecklistItem = false;
    queueEditorAutosave(event.currentTarget);
    return;
  }
  if (event.key !== "Enter") shouldResetNewChecklistItem = false;
  if (event.key !== " ") return;

  const block = getCurrentTextBlock();
  if (!block) return;

  const text = block.textContent || "";
  if (/^\[( |x)\]\s$/i.test(text)) {
    const checked = /^\[x\]\s$/i.test(text);
    block.textContent = "";
    applyEditorCommand("toggleChecklist");
    setCurrentChecklistItemChecked(checked);
    return;
  }

  if (/^[-*]\s$/.test(text)) {
    block.textContent = "";
    applyEditorCommand("insertUnorderedList");
  }

  if (/^1[.)]\s$/.test(text)) {
    block.textContent = "";
    applyEditorCommand("insertOrderedList");
  }
}

function selectedEditorLists() {
  const selection = window.getSelection();
  const editor = allEditors.find(candidate => editorContainsSelection(candidate, selection));
  if (!editor) return [];
  const item = getCurrentListItem();
  if (selection.isCollapsed) return item ? [item.parentElement] : [];
  const range = selection.getRangeAt(0);
  // Use each item's own content so selecting a subtask doesn't select its parent list.
  const lists = [...editor.querySelectorAll("li")].filter(li =>
    [...li.childNodes].some(node => !["UL", "OL"].includes(node.nodeName) && range.intersectsNode(node))
  ).map(li => li.parentElement);
  return [...new Set(lists)];
}

function setListChecklist(list, enabled) {
  if (list.tagName !== "UL") return;
  list.classList.toggle("check-list", enabled);
  if (enabled) list.dataset.list = "checklist";
  else delete list.dataset.list;
  [...list.children].filter(item => item.tagName === "LI").forEach(item => {
    if (enabled) item.dataset.checked = item.dataset.checked === "true" ? "true" : "false";
    else delete item.dataset.checked;
  });
}

function isChecklistItem(item) {
  return Boolean(item?.parentElement?.matches("ul.check-list, ul[data-list='checklist']"));
}

function prepareListEditing(editor) {
  // Chromium/WebKit edit nested lists as siblings of their parent LI. Flatten
  // saved semantic nesting before native indent/outdent so they don't emit LI > LI.
  // Keep the same text nodes and selection; serialization restores LI > UL/OL.
  const selection = window.getSelection();
  const anchor = selection.anchorNode, focus = selection.focusNode;
  const anchorOffset = selection.anchorOffset, focusOffset = selection.focusOffset;
  [...editor.querySelectorAll("li > ul, li > ol")].reverse().forEach(list => list.parentElement.after(list));
  if (editor.contains(anchor) && editor.contains(focus)) selection.setBaseAndExtent(anchor, anchorOffset, focus, focusOffset);
}

function applyEditorCommand(command) {
  if (command === "indent" || command === "outdent") {
    const item = getCurrentListItem();
    if (!item) return false;
    // A first item has no parent task to nest beneath; don't create a blank parent.
    if (command === "indent" && !item.previousElementSibling) return false;
    const checklist = isChecklistItem(item);
    const editor = item.closest(".rich-editor");
    // Native outdent on the outermost list turns its item into ordinary text.
    const parentList = item.parentElement.parentElement.closest("ul, ol");
    if (command === "outdent" && !editor.contains(parentList)) return false;
    const checkedStates = [...editor.querySelectorAll("li")].map(li => li.dataset.checked);
    prepareListEditing(editor);
    document.execCommand(command, false, null);
    if (checklist && command === "indent") {
      const list = getCurrentListItem()?.parentElement;
      if (list?.tagName === "UL") setListChecklist(list, true);
    }
    // Outdent can replace LI nodes and drop their attributes. Nesting preserves
    // item order, so carry completion state over to the resulting list items.
    const items = [...editor.querySelectorAll("li")];
    if (items.length === checkedStates.length) items.forEach((li, index) => {
      if (isChecklistItem(li)) li.dataset.checked = checkedStates[index] === "true" ? "true" : "false";
    });
    return;
  }
  if (command === "toggleChecklist") {
    let lists = selectedEditorLists();
    // An existing bullet list is already the right structure. Toggling the browser's
    // unordered-list command here would REMOVE it before we could add checkboxes.
    const createList = !lists.length || lists.some(list => list.tagName !== "UL");
    if (createList) {
      document.execCommand("insertUnorderedList", false, null);
      lists = selectedEditorLists();
    }
    const enabled = createList || !lists.every(list => list.classList.contains("check-list"));
    lists.forEach(list => setListChecklist(list, enabled));
    return;
  }
  if (command === "insertUnorderedList") {
    const lists = selectedEditorLists();
    if (lists.length && lists.every(list => list.classList.contains("check-list"))) {
      lists.forEach(list => setListChecklist(list, false));
      return;
    }
  }
  document.execCommand(command, false, null);
}

function handleChecklistClick(event) {
  if (spotlightMode && personEditors.includes(event.currentTarget)) return;
  const item = event.target.closest("li");
  if (!isChecklistItem(item)) return;

  const rect = item.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.left + 28 || event.clientY > rect.top + 28) return;

  event.preventDefault();
  toggleChecklistItem(item);
}

function normalizeChecklists(editor) {
  editor.querySelectorAll("ul.check-list, ul[data-list='checklist']").forEach(list => setListChecklist(list, true));
}

function setCurrentChecklistItemChecked(checked) {
  const item = getCurrentListItem();
  if (isChecklistItem(item)) {
    item.dataset.checked = checked ? "true" : "false";
  }
}

function toggleChecklistItem(item) {
  item.dataset.checked = item.dataset.checked === "true" ? "false" : "true";
  const editor = item.closest(".rich-editor");
  if (editor) queueEditorAutosave(editor);
}

function getCurrentListItem() {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;

  let node = selection.anchorNode;
  if (node?.nodeType === Node.TEXT_NODE) node = node.parentElement;

  while (node && node.nodeType === Node.ELEMENT_NODE && !node.classList?.contains("rich-editor")) {
    if (node.nodeName === "LI") return node;
    node = node.parentElement;
  }

  return null;
}

function getCurrentTextBlock() {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;

  let node = selection.anchorNode;
  if (node?.nodeType === Node.TEXT_NODE) node = node.parentElement;

  while (node && node.nodeType === Node.ELEMENT_NODE && !node.classList?.contains("rich-editor")) {
    if (["DIV", "P", "LI"].includes(node.nodeName)) return node;
    node = node.parentElement;
  }

  return node?.classList?.contains("rich-editor") ? node : null;
}

function getCommentTarget(editor) {
  const selection = window.getSelection();
  if (!editorContainsSelection(editor, selection)) return { itemText: "" };
  const range = selection.getRangeAt(0).cloneRange();
  if (range.collapsed) {
    const block = getCurrentTextBlock();
    if (!block || !editor.contains(block)) return { itemText: "" };
    range.selectNodeContents(block);
  }
  const index = commentTextIndex(editor);
  const selected = index.chars.map((entry, offset) => ({ ...entry, offset })).filter((entry) =>
    range.comparePoint(entry.start.node, entry.start.offset) === 0 &&
    range.comparePoint(entry.end.node, entry.end.offset) === 0);
  while (selected[0]?.char === " ") selected.shift();
  while (selected.at(-1)?.char === " ") selected.pop();
  if (!selected.length) return { itemText: "" };
  const start = selected[0].offset;
  const end = selected.at(-1).offset + 1;
  const itemText = index.text.slice(start, end);
  return {
    itemText,
    itemKey: hashCommentTarget(itemText),
    anchor: { start, end, prefix: index.text.slice(Math.max(0, start - 32), start), suffix: index.text.slice(end, end + 32) },
  };
}

function editorContainsSelection(editor, selection) {
  if (!selection?.rangeCount) return false;
  const anchor = selection.anchorNode;
  const focus = selection.focusNode;
  return Boolean(anchor && focus && editor.contains(anchor) && editor.contains(focus));
}

function normalizeItemText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizePersonKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function hashCommentTarget(value) {
  let hash = 2166136261;
  const normalized = normalizeItemText(value).toLowerCase();
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `item-${(hash >>> 0).toString(36)}`;
}

function validateRequiredEditors() {
  const requiredEditors = [els.yesterday, els.today];
  const missing = requiredEditors.filter((editor) => !editor.textContent.trim());
  requiredEditors.forEach((editor) => editor.classList.toggle("is-invalid", missing.includes(editor)));
  if (missing.length) {
    els.saveStatus.textContent = "Add yesterday and today updates before saving.";
    missing[0].focus();
    return false;
  }
  return true;
}

function getEditorHtml(editor) {
  return sanitizeRichText(editor.innerHTML);
}

function getEditorText(editor) {
  return editor.innerText.trim();
}

function setEditorHtml(editor, html) {
  savedEditorSelections.delete(editor);
  editor.innerHTML = sanitizeRichText(html);
  normalizeChecklists(editor);
  editor.classList.remove("is-invalid");
}

function sanitizeRichText(html) {
  if (!html?.trim()) return "";
  if (!/<[a-z][\s\S]*>/i.test(html)) {
    return html
      .split(/\n+/)
      .map((line) => `<div>${escapeHtml(line)}</div>`)
      .join("");
  }

  const template = document.createElement("template");
  template.innerHTML = html;
  const allowedTags = new Set(["A", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "UL", "OL", "LI", "DIV", "P", "BR"]);
  template.content.querySelectorAll("script, style, iframe, object, embed, svg, img, input, button").forEach((node) => node.remove());
  template.content.querySelectorAll("b[style], strong[style]").forEach((node) => {
    if (node.style.fontWeight === "normal" || node.style.fontWeight === "400") node.replaceWith(...node.childNodes);
  });
  template.content.querySelectorAll("span").forEach((node) => {
    const weight = node.style.fontWeight;
    const tags = [];
    if (weight === "bold" || Number(weight) >= 600) tags.push("strong");
    if (node.style.fontStyle === "italic") tags.push("em");
    if (node.style.textDecoration.includes("underline")) tags.push("u");
    if (node.style.textDecoration.includes("line-through")) tags.push("s");
    for (const tag of tags) {
      const wrapper = document.createElement(tag);
      wrapper.append(...node.childNodes);
      node.append(wrapper);
    }
    node.replaceWith(...node.childNodes);
  });
  template.content.querySelectorAll("*").forEach((node) => {
    if (!allowedTags.has(node.tagName)) {
      node.replaceWith(...node.childNodes);
      return;
    }

    const isChecklist = node.tagName === "UL" && (node.classList.contains("check-list") || node.dataset.list === "checklist");
    const checklistItem = node.tagName === "LI" && isChecklistItem(node);
    const origin = node.tagName === "LI" && node.dataset.planOrigin;
    const wasChecked = node.dataset.checked === "true";
    const href = node.tagName === "A" ? node.getAttribute("href") || "" : "";
    [...node.attributes].forEach((attribute) => node.removeAttribute(attribute.name));
    if (node.tagName === "A" && /^https?:\/\//i.test(href)) {
      node.setAttribute("href", href);
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
    }
    if (isChecklist) {
      node.classList.add("check-list");
      node.dataset.list = "checklist";
    }
    if (origin && /^\d{4}-\d{2}-\d{2}:item-[a-z0-9]{1,7}:\d{1,6}$/.test(origin)) {
      node.dataset.planOrigin = origin;
    }
    if (checklistItem) {
      node.dataset.checked = wasChecked ? "true" : "false";
    }
  });
  template.content.querySelectorAll("ul > ul, ul > ol, ol > ul, ol > ol").forEach(list => {
    const parentItem = list.previousElementSibling;
    if (parentItem?.tagName === "LI") parentItem.append(list);
  });
  return template.innerHTML;
}

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}

async function convexQuery(path, args) {
  return convexCall("query", path, args);
}

async function convexMutation(path, args) {
  return convexCall("mutation", path, args);
}

async function convexAction(path, args) {
  return convexCall("action", path, args);
}

async function convexCall(kind, path, args) {
  const token = await getConvexToken();
  if (!token) throw new Error("Not authenticated with Clerk.");
  const response = await fetch(`${CONVEX_URL}/api/${kind}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ path, args }),
  });
  const result = await response.json();
  if (!response.ok || result.status !== "success") {
    throw new Error(result.errorMessage || `Convex ${kind} failed`);
  }
  return result.value;
}

async function getConvexToken() {
  const session = window.Clerk?.session;
  if (!session) return null;

  const sessionToken = await session.getToken();
  const audience = readJwtPayload(sessionToken)?.aud;
  if (audience === "convex" || (Array.isArray(audience) && audience.includes("convex"))) {
    return sessionToken;
  }

  try {
    return await session.getToken({ template: "convex" });
  } catch {
    return sessionToken;
  }
}

function readJwtPayload(token) {
  if (!token) return null;
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(decodeURIComponent(escape(atob(encoded))));
  } catch {
    return null;
  }
}

function toDateInputValue(date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60 * 1000).toISOString().slice(0, 10);
}

function formatDate(value) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${value}T12:00:00`));
}

function formatShortDate(value) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(new Date(`${value}T12:00:00`));
}

function formatTime(timestamp) {
  return new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

function formatMeetingTimestamp(value) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function routeDate(raw) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parsed = new Date(raw + "T12:00:00Z");
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === raw ? raw : null;
}

function readStandupRoute() {
  const p=new URLSearchParams(location.search),view=p.get('view');
  const person=view?.toLowerCase()==='general'?GENERAL_VIEW:TEAM_MEMBERS.includes(view)?view:null;
  const date = routeDate(p.get("date"));
  const compare = routeDate(p.get("compare"));
  return {
    person, date, tab: p.get("tab"),
    revenue: ["summary", "edit", "history", "annual"].includes(p.get("revenue")) ? p.get("revenue") : "summary",
    spotlight: p.get("spotlight") === "1", dialog: p.get("dialog"), comment: p.get("comment"),
    plan: ["open", "closed"].includes(p.get("plan")) ? p.get("plan") : null,
    teamClosed: p.get("sidebar") === "closed", detailsClosed: p.get("details") === "closed",
    compare: compare && compare < (date || toDateInputValue(new Date())) ? compare : null,
    comments: p.get("comments"), prior: p.has("prior"), ledger: p.has("ledger"),
  };
}
function standupRevenueUrl(date,mode='summary') {
  const url=new URL(location.href);url.searchParams.set('view','general');url.searchParams.set('date',date);if(mode==='summary')url.searchParams.delete('revenue');else url.searchParams.set('revenue',mode);
  ['tab','spotlight','comment','dialog','plan','comments','prior','ledger'].forEach(key=>url.searchParams.delete(key));url.hash='standupRevenue';return url.pathname+url.search+url.hash;
}
function syncStandupUrl({replace=false}={}) {
  if(!navigationReady||restoringNavigation||pendingNavigations)return;
  const url=new URL(location.href),p=url.searchParams,person=els.personName.value;
  if (p.has('view') && p.get('view') !== (isGeneralView() ? 'general' : person) ||
      p.has('date') && p.get('date') !== els.date.value) url.hash = '';
  if (els.app.classList.contains("team-closed")) p.set("sidebar", "closed");
  else p.delete("sidebar");
  if (els.app.classList.contains("details-closed")) p.set("details", "closed");
  else p.delete("details");
  if (comparisonDate) p.set("compare", comparisonDate);
  else p.delete("compare");
  if (planVisibility) p.set("plan", planVisibility);
  else p.delete('plan');
  if (!isGeneralView() && document.querySelector('.previous-details')?.open) p.set('prior','open');
  else p.delete('prior');
  if (isGeneralView() && document.querySelector('.rf-acquisitions').open) p.set('ledger','open');
  else p.delete('ledger');
  if(spotlightMode && spotlightCommentsVisible) p.set('comments','show');
  else if(!spotlightMode && !editingCommentsVisible) p.set('comments','hide');
  else p.delete('comments');
  p.set('view',isGeneralView()?'general':person);p.set('date',els.date.value);
  const tab=isGeneralView()?mobileTab==='discussions'?'discussions':null:mobilePersonTab==='comments'?'comments':null;
  tab?p.set('tab',tab):p.delete('tab');
  if(isGeneralView()&&revenueController?.mode!=='summary')p.set('revenue',revenueController.mode);else p.delete('revenue');
  spotlightMode?p.set('spotlight','1'):p.delete('spotlight');
  const dialog=document.querySelector('#shortcutDialog[open]')?'shortcuts':!els.notetakerModal.hidden?'meeting-notes':null;
  dialog?p.set('dialog',dialog):p.delete('dialog');
  const thread=openCommentThreads.get(activeCommentKey),comment=thread?.target.comments?.[0]?._id;
  comment?p.set('comment',comment):p.delete('comment');
  const path=url.pathname+url.search+url.hash;if(path!==location.pathname+location.search+location.hash)history[replace?'replaceState':'pushState']({},'',path);
}
async function applyStandupSubview(route) {
  if(isGeneralView()){mobileTab=route.tab==='discussions'?'discussions':'general';revenueController.setMode(route.revenue,{route:false});}
  else mobilePersonTab=route.tab==='comments'?'comments':'update';
  updateMobileBrief();
  if(route.spotlight!==spotlightMode&&!isGeneralView())await toggleSpotlight();
  setSidebar("team", route.teamClosed);
  setSidebar("details", route.detailsClosed);
  planVisibility = route.prior ? "open" : route.plan;
  updatePlanDisclosure();
  updateGeneralView();
  const previousDetails = document.querySelector(".previous-details");
  if (previousDetails) previousDetails.open = route.prior;
  document.querySelector(".rf-acquisitions").open = route.ledger;
  editingCommentsVisible = isMobileBrief() || route.comments!=='hide' || Boolean(route.comment);
  if (isMobileBrief() && spotlightMode && (route.tab === "comments" || route.comments === "show" || route.comment)) {
    mobilePersonTab = "comments";
    updateMobileBrief();
  }
  setSpotlightCommentsVisible(spotlightMode && (route.comments === "show" || route.tab === "comments"));
  if(route.comment){const group=groupComments(commentsForDate).find(group=>group.comments.some(comment=>comment._id===route.comment));if(group&&(isGeneralView()||group.personName===els.personName.value)){if(spotlightMode)setSpotlightCommentsVisible(true);openCommentThread(group);}}
  const settings=document.querySelector('#shortcutDialog');if(route.dialog==='shortcuts'&&!settings.open)settings.showModal();else if(route.dialog!=='shortcuts'&&settings.open)settings.close();
  if(route.dialog==='meeting-notes'&&els.notetakerModal.hidden)await openNotetakerModal();else if(route.dialog!=='meeting-notes'&&!els.notetakerModal.hidden)closeNotetakerModal();
}
function configureStandupRouting() {
  document.querySelector(".rf-acquisitions").addEventListener("toggle", () => syncStandupUrl());
  window.addEventListener('popstate',async()=>{
    const route=readStandupRoute();restoringNavigation=true;
    try {
      if(!await flushAutosave()||!await flushDailyNotesAutosave()||!await revenueController.flush()){restoreDocumentContext();return;}
      document.querySelector("#comparisonDialog").close();
      activateCommentThread(null);
      const sameEntry = personEditingAvailable && route.person === activeViewContext?.personName &&
        route.date === activeViewContext?.standupDate && !isGeneralView();
      if (sameEntry) {
        if (comparisonDate !== route.compare) await selectComparison(route.compare);
      } else {
        comparisonDate = route.compare;
        els.personName.value=route.person||GENERAL_VIEW;personPicker.sync();
        if(route.date&&route.date!==els.date.value){els.date.value=route.date;await handleDateChange();}else await loadPersonContext();
      }
      await applyStandupSubview(route);
      if(!isGeneralView() && personEditors.some(editor=>editor.id===location.hash.slice(1))) scrollToSubmission(document.getElementById(location.hash.slice(1)));
    } finally {restoringNavigation=false;syncStandupUrl({replace:true});}
  });
  const observer=new MutationObserver(()=>syncStandupUrl());observer.observe(document.querySelector('#shortcutDialog'),{attributes:true,attributeFilter:['open']});observer.observe(els.notetakerModal,{attributes:true,attributeFilter:['hidden']});
}
