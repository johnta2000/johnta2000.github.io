/* Live groups use server-authorized summaries; sample histories never enter API calls. */
let pendingSleepInvite = null;
let liveGroup = null;
let activeGroupId = null;
let groupFormMode = null;
let groupFormOpener = null;
let groupsRequest = 0;
let groupPoll;
const GROUP_COLORS = ['#397967', '#b66b3d', '#7c6da7', '#367ea0', '#a65375', '#79702f', '#6754a1', '#277f82', '#976444', '#577545'];
function captureSleepInvite() {
  const token = new URLSearchParams(location.hash.slice(1)).get('invite');
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    sessionStorage.setItem('daylightInvite', token);
    history.replaceState({}, '', location.pathname + location.search);
  }
  pendingSleepInvite = sessionStorage.getItem('daylightInvite');
}
function currentGroupTab() {
  const q = new URLSearchParams(location.search);
  if (['sharing','invitations'].includes(q.get('dialog'))) return 'members';
  if (q.get('dialog') === 'standings') return 'standings';
  if (['trends','standings','members','scorecard'].includes(q.get('tab'))) return q.get('tab');
  return ['metric','chart','memberStats','lines'].some(k=>q.has(k)) ? 'trends' : 'scorecard';
}
function syncGroupTabs() {
  const tab=currentGroupTab();
  const ready=!!(liveGroup || isDemo);
  $('#groupNav').hidden=!ready;
  $('#groupsPage').dataset.tab=tab;
  $('#groupPlaceholder').textContent=isDemo?'Sample group':'Groups';
  $('#groupPlaceholder').hidden=!isDemo && !$('#groupToolbar').hidden && !$('#groupSelect').disabled;
  $('#groupToolbarHome').hidden=isDemo || $('#groupSelect').disabled;
  $('#groupRange').hidden=!ready || !['trends','standings'].includes(tab);
  for(const link of $('#groupNav').querySelectorAll('a')){
    const target=link.dataset.tab;
    const url=new URL(location.pathname,location.origin);
    if(isDemo)url.searchParams.set('demo','1');
    url.searchParams.set('view','groups');
    if(!isDemo && activeGroupId)url.searchParams.set('group',activeGroupId);
    if(target!=='scorecard')url.searchParams.set('tab',target);
    const q=new URLSearchParams(location.search);
    if(q.has('theme'))url.searchParams.set('theme',q.get('theme'));
    if(['trends','standings'].includes(target)&&q.has('range'))url.searchParams.set('range',q.get('range'));
    link.href=url.pathname+url.search;
    if(tab===target)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  $('#sampleMembers').hidden=!isDemo || tab!=='members';
  if(isDemo && tab==='members' && groupSample){
    $('#sampleMembers').innerHTML='<h2>Members</h2><p>Sign in to invite friends and manage sharing.</p>'+groupSample.map(p=>'<div class="group-member-row">'+escapeHtml(p.name)+'</div>').join('');
  }
  return tab;
}
// Scope unsent labels to this tab, signed-in user, group and replacement.
function invitationDraftKey(){
  return ['sleepington-invite',window.Clerk?.user?.id,invitationFormGroup,replacingInvitation||'new'].join(':');
}
function bindGroupTabs(){
  $('#invitationLabel').addEventListener('input',()=>{
    try{sessionStorage.setItem(invitationDraftKey(),$('#invitationLabel').value);}
    catch{$('#invitationError').textContent="Keep this window open. Your browser could not hold this draft.";}
  });
  $('#groupNav').addEventListener('click',e=>{
    const link=e.target.closest('a');
    if(!link||e.metaKey||e.shiftKey||e.ctrlKey||e.altKey||e.button)return;
    e.preventDefault();
    if(link.getAttribute('aria-current'))return;
    history.pushState({},'',link.href);
    restoreGroupRoute();
    syncNavigation();
    renderDashboard();
    window.scrollTo(0,0);
  });
  for(const [id,name] of [['invitationDialog','invitations'],['standingsDialog','standings'],['importDialog','import']]){
    const dialog=document.getElementById(id);
    let outside=false;
    function backdrop(event){
      const r=dialog.getBoundingClientRect();
      return event.target===dialog && (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom);
    }
    dialog.addEventListener('pointerdown',event=>outside=backdrop(event));
    dialog.addEventListener('click',event=>{
      if(outside && backdrop(event))dialog.close();
      outside=false;
    });
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      if(new URLSearchParams(location.search).get('dialog')===name)setGroupRoute({dialog:null,inviteFilter:null,replaceInvite:null},true);
      const opener=id==='invitationDialog'?$('#inviteFriend'):id==='standingsDialog'?$('#customizeStandings'):importOpener;
      if(opener?.getClientRects().length)opener.focus({preventScroll:true});
    });
  }
}
function bindGroupEvents() {
  $('#groupMetric').innerHTML = Object.entries(Daylight.metrics).map(([key, item]) => `<option value="${key}">${item.label}</option>`).join('');
  SearchableSelect.enhance($('#groupMetric')).sync();
  bindStandingsControls();
  $('#groupSharingOptions').innerHTML = '<legend>Share with this group</legend><p>Only checked metrics are shared. Your notes stay private.</p>' + [
    ['Sleep', ['durationMinutes','score','efficiency','deepMinutes','remMinutes','consistency']],
    ['Recovery', ['recovery','hrv','restingHeartRate']], ['Activity', ['strain','workoutMinutes','workoutCount']],
  ].map(([title,keys]) => `<div class="sharing-category"><h3>${title}</h3><div>${keys.map(key => `<label><input type="checkbox" name="sharedMetric" value="${key}"> <span data-sharing-label="${key}">${Daylight.metrics[key].label}</span></label>`).join('')}</div></div>`).join('');

  bindGroupSharingState();
  $('#createFirstGroup').addEventListener('click', () => openGroupForm('create'));
  $('#inviteFriend').addEventListener('click', () => openInvitationForm());
  $('#cancelInvitation').addEventListener('click', () => $('#invitationDialog').close());
  $('#cancelReplaceInvitation').addEventListener('click', () => openInvitationForm());
  $('#invitationForm').addEventListener('submit', createGroupInvitation);
  $('#reviewInviteButton').addEventListener('click', reviewSleepInvite);
  $('#cancelGroupDialog').addEventListener('click', () => $('#groupDialog').close());
  $('#groupForm').addEventListener('submit', saveGroupForm);
  $('#groupSelect').addEventListener('change', () => {
    if ($('#groupSelect').value === '__create__') {
      $('#groupSelect').value = activeGroupId || '';
      SearchableSelect.enhance($('#groupSelect')).sync();
      openGroupForm('create');
      return;
    }
    activeGroupId = $('#groupSelect').value;
    setGroupRoute({group:activeGroupId,dialog:null,memberStats:null,member:null,lines:null,vs:null,pick:null,detail:null});
    clearLiveGroup();
    sessionStorage.setItem('daylightActiveGroup', activeGroupId);
    $('#newInvite').hidden = true;
    refreshLiveGroup();
  });
  $('#copyInvite').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('#inviteLink').value); $('#copyInviteStatus').textContent = 'Copied. Send this link to your friend.'; }
    catch { $('#inviteLink').focus(); $('#inviteLink').select(); $('#copyInviteStatus').textContent = 'Select and copy the link above.'; }
  });
  $('#leaveGroup').addEventListener('click', async () => {
    if (!liveGroup) return;
    const close = liveGroup.owner;
    if (!confirm(close ? 'Close this group? Members will lose access to its shared view. Everyone keeps their own private records.' : 'Leave this group? Its members will no longer be able to read your shared history.')) return;
    await groupOperation(async () => {
      await convexMutation(close ? 'sleepGroups:close' : 'sleepGroups:leave', {groupId: activeGroupId});
      activeGroupId = null; sessionStorage.removeItem('daylightActiveGroup');
      await initializeGroups();
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !isDemo && activeGroupId && activeView === 'friends') refreshLiveGroup();
  });
}
async function reviewSleepInvite() {
  els.authStatus.hidden = false;
  els.authSignOut.hidden = false;
  els.authStatus.textContent = 'Checking your group invitation…';
  try {
    const session = window.Clerk?.session;
    const invite = await convexQuery('sleepGroups:previewInvite', {token: pendingSleepInvite});
    if (!currentSession(session)) return;
    if (invite.alreadyMember) {
      sessionStorage.removeItem('daylightInvite'); pendingSleepInvite = null;
      $('#reviewInviteButton').hidden = true;
      await unlockDashboard(); return;
    }
    $('#reviewInviteButton').hidden = false;
    els.authStatus.textContent = `You’re invited to ${invite.name}. Review what you want to share before joining.`;
    openGroupForm('join', invite);
  } catch (error) {
    if (isDemo || signingOut) return;
    els.authStatus.textContent = groupError(error);
    if (/invalid|used|expired|no longer available/i.test(String(error.message))) {
      $('#reviewInviteButton').hidden = true;
      sessionStorage.removeItem('daylightInvite'); pendingSleepInvite = null;
    } else $('#reviewInviteButton').hidden = false;
  }
}
function openGroupForm(mode, invite, fromUrl = false) {
  groupFormOpener = document.activeElement;
  groupFormMode = mode;
  $('#groupForm').reset();
  $('#groupFormError').textContent = '';
  $('#groupNameLabel').hidden = mode !== 'create';
  $('#groupNameInput').required = mode === 'create';
  $('#groupDisplayName').value = mode === 'sharing' ? liveGroup.own.name : (window.Clerk?.user?.firstName || '');
  $('#groupDialogTitle').textContent = mode === 'create' ? 'Create a private group' : mode === 'join' ? `Join ${invite.name}` : 'Your sharing';
  $('#groupDialogIntro').textContent = mode === 'join' ? `${invite.count} ${invite.count === 1 ? 'person' : 'people'} in this group. You can connect WHOOP or Garmin after joining.` : mode === 'sharing' ? `Choose what members of ${liveGroup.name} can see. Uncheck all metrics to stop sharing.` : 'Give your group a name and choose what you want to share.';
  $('#saveGroupForm').textContent = mode === 'create' ? 'Create group' : mode === 'join' ? 'Join group' : 'Save sharing';
  $('#groupShareDays').value = String(mode === 'sharing' ? liveGroup.own.shareDays : 90);
  if (mode === 'sharing') $('#groupForm').querySelectorAll('[name="sharedMetric"]').forEach(input => { input.checked = liveGroup.own.metrics.includes(input.value); });
  $('#groupShareProvider').value = mode === 'sharing' ? liveGroup.own.provider || 'whoop' : 'whoop';
  restoreGroupDraft();
  updateSharingProvider();
  SearchableSelect.enhance($('#groupShareDays')).sync();
  if (!fromUrl && mode !== 'join') setGroupRoute({dialog:mode === 'sharing' ? 'sharing' : 'new-group'});
  $('#groupDialog').showModal();
}
async function saveGroupForm(event) {
  event.preventDefault();
  const button = $('#saveGroupForm'); button.disabled = true;
  const args = {provider: $('#groupShareProvider').value, name: $('#groupDisplayName').value.trim(), metrics: [...$('#groupForm').querySelectorAll('[name="sharedMetric"]:checked:not(:disabled)')].map(input => input.value), shareDays: Number($('#groupShareDays').value)};
  try {
    const joining = groupFormMode === 'join';
    if (joining) {
      activeGroupId = await convexMutation('sleepGroups:acceptInvite', {...args, token: pendingSleepInvite});
      pendingSleepInvite = null; sessionStorage.removeItem('daylightInvite');
      $('#reviewInviteButton').hidden = true;
    } else if (groupFormMode === 'create') activeGroupId = await convexMutation('sleepGroups:create', {...args, groupName: $('#groupNameInput').value.trim()});
    else await convexMutation('sleepGroups:updateSharing', {...args, groupId: activeGroupId});
    sessionStorage.setItem('daylightActiveGroup', activeGroupId);
    try { localStorage.removeItem(groupDraftKey()); } catch {}
    if (!joining) setGroupRoute({dialog:null},true);
    $('#groupDialog').close();
    if (joining) {
      await unlockDashboard();
      switchView('connections');
      els.whoopMessage.textContent = 'You joined the group. Connect your selected provider to import your sleep history.';
    } else { await initializeGroups(); switchView('friends'); }
  } catch (error) { $('#groupFormError').textContent = groupError(error); }
  finally { button.disabled = false; }
}
// A remembered group can load alongside the list on repeat visits. The history
// endpoint enforces membership too. Never apply it until the fresh list agrees.
function requestGroupIndex() {
  const remembered = sessionStorage.getItem('daylightActiveGroup');
  const id = activeGroupId || new URLSearchParams(location.search).get('group') || remembered;
  const list = convexQuery('sleepGroups:list', {});
  const history = id && id === remembered
    ? convexQuery('sleepGroups:history', {groupId:id}).then(data=>({data}),error=>({error}))
    : null;
  return {list, id, history};
}
let groupIndexRequest = 0;
async function initializeGroups(authorizedList, pending) {
  if (isDemo || signingOut) return;
  const session = window.Clerk?.session;
  const indexRequest = ++groupIndexRequest;
  const stale = () => !currentSession(session) || indexRequest !== groupIndexRequest;
  groupsStarted = true;
  if (!liveGroup) $('#groupMessage').textContent = 'Loading groups…';
  $('#groupToolbar').hidden = !authorizedList && !liveGroup;
  $('.group-preview-label').hidden = true;
  $('#groupsPreviewBadge').hidden = true;
  $('.group-onboarding').hidden = false;
  try {
    const request = pending || (authorizedList ? null : requestGroupIndex());
    const groups = authorizedList ?? await request.list;
    if (stale()) return;
    $('#groupMessage').textContent = '';
    const requestedGroup = new URLSearchParams(location.search).get('group');
    const unavailableLink = !activeGroupId && requestedGroup && !groups.some(group => group.id === requestedGroup);
    activeGroupId = unavailableLink ? null : activeGroupId || requestedGroup || sessionStorage.getItem('daylightActiveGroup');
    if (!unavailableLink && !groups.some(group => group.id === activeGroupId)) activeGroupId = groups[0]?.id || null;
    $('#groupToolbar').hidden = false;
    const select = $('#groupSelect');
    select.innerHTML = (unavailableLink ? '<option value="" disabled>Choose a group</option>' : '') + groups.map(group => `<option value="${escapeHtml(group.id)}">${escapeHtml(group.name)}</option>`).join('') + '<option value="__create__">＋ New group</option>';
    select.disabled = !groups.length;
    select.value = activeGroupId || '';
    SearchableSelect.enhance(select).sync();
    $('#groupEmptyState').hidden = groups.length > 0;
    await refreshLiveGroup(request?.id === activeGroupId ? request.history : null);
    if (stale()) return;
    if (unavailableLink) $('#groupMessage').textContent = 'This group is not available to your account. Choose one of your groups or ask its owner for an invitation.';
    clearInterval(groupPoll);
    groupPoll = setInterval(() => { if (!document.hidden && activeView === 'friends' && activeGroupId) refreshLiveGroup(); }, 5 * 60 * 1000);
  } catch (error) {
    if (stale()) return;
    groupsStarted = false;
    clearLiveGroup();
    $('#groupMessage').textContent = groupError(error);
  }
}
function updateGroupPageIdentity() {
  if (activeView !== 'friends') return;
  const name = isDemo ? 'Sample group' : liveGroup?.name || 'Groups';
  $('#pageTitle').textContent = name;
  document.title = `${name} · Sleepington`;
  if (!isDemo && liveGroup) {
    const url = new URL(location.href);
    url.searchParams.set('view', 'groups');
    url.searchParams.set('group', liveGroup.id);
    url.searchParams.delete('release');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    sessionStorage.setItem('daylightActiveGroup', liveGroup.id);
  }
}
function clearLiveGroup() {
  $('#invitationDialog').close();
  liveGroup = null; groupSample = null; groupHistory = null;
  renderGroupScorecard(null);
  syncGroupTabs();
  updateGroupPageIdentity();
  $('#friendSample').hidden = true; $('#groupStandings').hidden = true; $('#groupManagement').hidden = true;
  $('#invitationManager').hidden = true; $('#newInvite').hidden = true;
  $('#inviteFriend').hidden = true;
  $('#groupPlot').replaceChildren(); $('#groupSummaryRows').replaceChildren(); $('#groupMembers').replaceChildren();
}
async function refreshLiveGroup(prefetch = null) {
  if (isDemo || signingOut) return;
  const session = window.Clerk?.session;
  const request = ++groupsRequest, id = activeGroupId;
  if (!id) { clearLiveGroup(); restoreGroupRoute(); return; }
  if (liveGroup?.id !== id) {
    clearLiveGroup();
    $('#groupMessage').textContent = 'Loading your group…';
  }
  try {
    const early = prefetch && await prefetch;
    if (early?.error) throw early.error;
    const data = early ? early.data : await convexQuery('sleepGroups:history', {groupId: id});
    if (request !== groupsRequest || activeGroupId !== id || !currentSession(session)) return;
    const oldIds = new Set(groupSample?.map(member => member.id) || []);
    liveGroup = data;
    updateGroupPageIdentity();
    groupSample = data.members.map((member, index) => ({...member, color: GROUP_COLORS[index % GROUP_COLORS.length], dash: ['', '7 4', '2 5'][index % 3]}));
    for (const member of groupSample) if (!oldIds.has(member.id)) visibleGroupMembers.add(member.id);
    $('#groupMembers').replaceChildren();
    $('#groupMessage').textContent = data.members.length === 1 ? 'Your group is ready. Invite a friend to start comparing.' : '';
    $('#inviteFriend').hidden = !data.owner;
    $('#friendSample').hidden = false;
    $('#groupManagement').hidden = false;
    $('#groupMemberList').innerHTML = data.members.map(member => `<div class="group-member-row${member.self ? ' is-self' : ''}"><div class="group-member-details"><strong>${escapeHtml(member.name)}${member.self ? ' <span class="member-you">You</span>' : ''}${providerBadge(member)}</strong><small>${member.metrics.length ? `Last ${member.shareDays} days · ${member.metrics.length} ${member.metrics.length === 1 ? 'metric' : 'metrics'}` : 'Not sharing data'}</small><p class="member-shared-metrics">${member.metrics.length ? member.metrics.map(key => escapeHtml(key === 'score' ? (member.provider === 'garmin' ? 'Garmin sleep score' : 'WHOOP sleep performance') : Daylight.metrics[key]?.label || key)).join(' · ') : member.self ? 'Choose the metrics you want others to see.' : 'This person has not shared any metrics.'}</p></div>${member.self ? '<button type="button" id="editSharing" class="secondary-button">Edit sharing</button>' : data.owner ? `<button type="button" class="text-button" data-remove-member="${escapeHtml(member.id)}">Remove</button>` : ''}</div>`).join('');
    $('#editSharing')?.addEventListener('click', () => openGroupForm('sharing'));
    $('#groupMemberList').querySelectorAll('[data-remove-member]').forEach(button => button.addEventListener('click', () => {
      if (confirm('Remove this person from the group? Their private records will remain in their account.')) groupOperation(async () => { await convexMutation('sleepGroups:removeMember', {groupId: id, memberId: button.dataset.removeMember}); await refreshLiveGroup(); });
    }));
    renderInvitations();
    $('#leaveGroup').textContent = data.owner ? 'Close group' : 'Leave group';
    restoreGroupRoute();
    drawGroupChart();
  } catch (error) {
    if (request !== groupsRequest || activeGroupId !== id || !currentSession(session)) return;
    clearLiveGroup(); $('#newInvite').hidden = true;
    $('#groupMessage').textContent = groupError(error);
  }
}
let invitationFilter = 'all';
let invitationFormGroup = null;
let replacingInvitation = null;
let shownInvitationId = null;
let invitationLinks = {};
try { invitationLinks = JSON.parse(sessionStorage.getItem('daylightInviteLinks') || '{}'); } catch {}
if (!invitationLinks || typeof invitationLinks !== 'object' || Array.isArray(invitationLinks)) invitationLinks = {};
function persistInvitationLinks() {
  try { sessionStorage.setItem('daylightInviteLinks', JSON.stringify(invitationLinks)); } catch {}
}
function inviteTimestamp(value) {
  return new Date(value).toLocaleString('en-US', {month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
}
function openInvitationForm(invite = null) {
  if (!liveGroup?.owner) return;
  invitationFormGroup = liveGroup.id;
  replacingInvitation = invite?.id || null;
  $('#newInvite').hidden = true;
  $('#invitationLabel').value = invite && invite.label !== 'Unlabeled invitation' ? invite.label : '';
  $('#invitationError').textContent = '';
  $('#invitationGroupName').textContent = liveGroup.name;
  try{ $('#invitationLabel').value=sessionStorage.getItem(invitationDraftKey()) ?? $('#invitationLabel').value; }catch{}
  setGroupRoute({dialog:'invitations',replaceInvite:replacingInvitation||null});
  $('#invitationFormTitle').textContent = invite ? 'Replace invitation link' : 'New invitation';
  $('#cancelReplaceInvitation').hidden = !invite;
  $('#saveInvitation').textContent = invite ? 'Replace link' : 'Create link';
  $('#invitationExplanation').textContent = invite ? 'This creates a new 7-day link and disables the old one. Send the new link to your friend. The old invitation stays in your history.' : 'A label for your records. Anyone you send the link to can use it once. No email is sent.';
  renderInvitations();
  if (!$('#invitationDialog').open) {
    $('#newInvite').hidden = true;
    $('#invitationMessage').textContent = '';
    $('#invitationDialog').showModal();
    $('#invitationDialog').scrollTop = 0;
  }
  if (invite) {
    $('#invitationForm').scrollIntoView({block:'nearest'});
    $('#invitationLabel').focus();
  }
}
function displayInvitation(invite, token) {
  if (!/^[a-f0-9]{64}$/.test(token)) return;
  const link = new URL(location.pathname, location.origin); link.searchParams.set('view', 'groups'); link.hash = `invite=${token}`;
  shownInvitationId = invite.id;
  $('#inviteLink').value = link.toString();
  $('#newInvite h3').textContent = `Invitation for ${invite.label || 'your friend'}`;
  $('#newInvite > p').textContent = `One person can use this link. Expires ${inviteTimestamp(invite.expiresAt)}. No email has been sent.`;
  $('#newInvite').hidden = false; $('#copyInviteStatus').textContent = '';
}
async function createGroupInvitation(event) {
  event.preventDefault();
  if (!liveGroup?.owner || invitationFormGroup !== activeGroupId) { $('#invitationError').textContent = 'The selected group changed. Close this form and try again.'; return; }
  const groupId = invitationFormGroup, label = $('#invitationLabel').value.trim();
  if (!label) { $('#invitationError').textContent = 'Add a name or label so you can identify this invitation.'; return; }
  const button = $('#saveInvitation'); button.disabled = true;
  try {
    const invite = await convexAction('sleepGroups:createInvite', {groupId, label, ...(replacingInvitation ? {replaceInviteId: replacingInvitation} : {})});
    invitationLinks[invite.id] = invite.token;
    if (replacingInvitation) delete invitationLinks[replacingInvitation];
    persistInvitationLinks();
    if (groupId !== activeGroupId) return;
    try{sessionStorage.removeItem(invitationDraftKey());}catch{}
    invitationFilter = 'pending';
    setGroupRoute({inviteFilter:'pending',replaceInvite:null},true);
    openInvitationForm();
    displayInvitation({...invite, label}, invite.token);
    await refreshLiveGroup();
    if ($('#invitationDialog').open) {
      $('#copyInvite').focus({preventScroll:true});
      $('#newInvite').scrollIntoView({block:'nearest',behavior:'smooth'});
    }
  } catch (error) { $('#invitationError').textContent = groupError(error); }
  finally { button.disabled = false; }
}
function renderInvitations() {
  const manager = $('#invitationManager'); manager.hidden = !liveGroup?.owner;
  if (manager.hidden) return;
  const invites = liveGroup.invitationHistory || [];
  const states = {pending:'Pending',accepted:'Accepted',expired:'Expired',revoked:'Revoked'};
  $('#invitationFilters').innerHTML = [['all','All'], ...Object.entries(states)].map(([key,label]) => `<button type="button" data-invite-filter="${key}" aria-pressed="${invitationFilter === key}">${label}<span>${key === 'all' ? invites.length : invites.filter(i => i.status === key).length}</span></button>`).join('');
  $('#invitationFilters').querySelectorAll('button').forEach(button => button.onclick = () => { invitationFilter = button.dataset.inviteFilter; setGroupRoute({inviteFilter:invitationFilter}); renderInvitations(); $('#invitationFilters').querySelector(`[data-invite-filter="${invitationFilter}"]`).focus(); });
  for (const invite of invites) if (invite.status !== 'pending') delete invitationLinks[invite.id];
  persistInvitationLinks();
  if (shownInvitationId && !invites.some(i => i.id === shownInvitationId && i.status === 'pending')) { $('#newInvite').hidden = true; $('#inviteLink').value = ''; shownInvitationId = null; }
  const filtered = invites.filter(i => invitationFilter === 'all' || i.status === invitationFilter);
  $('#invitationRows').innerHTML = filtered.length ? filtered.map(invite => {
    const state = invite.status, copyable = /^[a-f0-9]{64}$/.test(invitationLinks[invite.id] || '');
    const detail = state === 'accepted' ? `${invite.acceptedName ? `Accepted by ${escapeHtml(invite.acceptedName)}` : 'Accepted · name not recorded for this older invitation'} · ${inviteTimestamp(invite.usedAt)}` : state === 'revoked' ? `${invite.replaced ? 'Replaced with a new link' : 'Revoked'} · ${inviteTimestamp(invite.revokedAt)}` : `${state === 'expired' ? 'Expired' : 'Expires'} ${inviteTimestamp(invite.expiresAt)}`;
    return `<div class="invitation-row"><div class="invitation-identity"><strong>${escapeHtml(invite.label)}</strong><small>Created ${inviteTimestamp(invite.createdAt)}</small><p>${detail}</p>${state === 'pending' && !copyable ? '<small>Original link unavailable in this tab. Replace it to get a new link.</small>' : ''}</div><span class="invitation-status invitation-status-${state}">${states[state]}</span><div class="invitation-actions">${state === 'pending' && copyable ? `<button class="secondary-button" type="button" data-copy-invitation="${escapeHtml(invite.id)}">Copy link</button>` : ''}${state !== 'accepted' && !invite.replaced ? `<button class="text-button" type="button" data-replace-invitation="${escapeHtml(invite.id)}">Replace link</button>` : ''}${state === 'pending' ? `<button class="text-button" type="button" data-revoke-invitation="${escapeHtml(invite.id)}">Revoke</button>` : ''}</div></div>`;
  }).join('') : `<p class="invitation-empty">${invites.length ? 'No ' + (invitationFilter === 'all' ? '' : invitationFilter + ' ') + 'invitations.' : 'No invitations yet. Create a labeled link for each friend.'}</p>`;
  $('#invitationRows').querySelectorAll('[data-copy-invitation]').forEach(button => button.onclick = async () => {
    const invite = invites.find(i => i.id === button.dataset.copyInvitation);
    displayInvitation(invite, invitationLinks[invite.id]);
    try { await navigator.clipboard.writeText($('#inviteLink').value); $('#invitationMessage').textContent = `Link for ${invite.label} copied.`; }
    catch { $('#inviteLink').focus(); $('#inviteLink').select(); $('#invitationMessage').textContent = 'Select and copy the invitation link above.'; }
  });
  $('#invitationRows').querySelectorAll('[data-replace-invitation]').forEach(button => button.onclick = () => openInvitationForm(invites.find(i => i.id === button.dataset.replaceInvitation)));
  $('#invitationRows').querySelectorAll('[data-revoke-invitation]').forEach(button => button.onclick = async () => {
    button.disabled = true;
    try { await convexMutation('sleepGroups:revokeInvite', {inviteId:button.dataset.revokeInvitation}); $('#invitationMessage').textContent = 'Invitation revoked. Its link no longer works.'; await refreshLiveGroup(); }
    catch(error) { $('#invitationMessage').textContent = groupError(error); button.disabled = false; }
  });
}
function groupError(error) {
  const message = String(error?.message || 'Could not finish. Please try again.');
  return message.split('Uncaught Error: ').at(-1).split('\n')[0].replace(/^Error: /, '');
}
async function groupOperation(work) {
  $('#groupMessage').textContent = '';
  try { await work(); } catch (error) { $('#groupMessage').textContent = groupError(error); }
}

function resetGroupsPreview() {
  $('#invitationDialog').close();
  clearInterval(groupPoll);
  liveGroup = null;
  groupSample = null;
  groupHistory = null;
  visibleGroupMembers.clear();
  ['you', 'alex', 'morgan'].forEach(id => visibleGroupMembers.add(id));
  $('#groupMembers').replaceChildren();
  $('#groupManagement').hidden = true;
  $('#invitationManager').hidden = true;
  $('#groupEmptyState').hidden = true;
  $('#newInvite').hidden = true;
  $('#groupsPreviewBadge').hidden = false;
}

const DEFAULT_STANDINGS = ['durationMinutes', 'score', 'recovery', 'workoutMinutes'];
let selectedStandings = [...DEFAULT_STANDINGS];
try {
  const saved = JSON.parse(localStorage.getItem('daylightStandingsMetrics'));
  if (Array.isArray(saved)) {
    const valid = [...new Set(saved.map(key => key === 'garminScore' ? 'score' : key).filter(key => Object.hasOwn(Daylight.competitions, key)))];
    if (valid.length) selectedStandings = valid;
  }
} catch {}
let pendingStandings=null;
function bindStandingsControls() {
  $('#standingsDialog').addEventListener('close',()=>{
    if(new URLSearchParams(location.search).get('dialog')!=='standings' && !$('#standingsDialog').open)$('#standingsSearch').value='';
  });
  $('#customizeStandings').addEventListener('click', () => {
    $('#standingsOptions').innerHTML = Object.entries(Daylight.competitions).map(([key, rule]) => `<label class="standings-option"><input type="checkbox" name="standingMetric" value="${key}" ${(pendingStandings||selectedStandings).includes(key) ? 'checked' : ''}><span><strong>${rule.label}</strong><small>${Daylight.standings(groupSample || [], key, todayPacific(), selectedRange).rule.description}</small></span></label>`).join('');
    $('#standingsSearch').value = '';
    $('#standingsSearchEmpty').hidden = true;
    $('#standingsError').textContent = '';
    updateStandingsSelection();
    setGroupRoute({dialog:'standings'});
    $('#standingsDialog').showModal();
  });
  $('#cancelStandings').addEventListener('click', () => $('#standingsDialog').close());
  $('#standingsOptions').addEventListener('change', () => {
    pendingStandings=[...$('#standingsOptions').querySelectorAll('input:checked')].map(input=>input.value);
    updateStandingsSelection();
  });
  $('#standingsSearch').addEventListener('input', filterStandingsOptions);
  $('#resetStandings').addEventListener('click', () => {
    $('#standingsOptions').querySelectorAll('input').forEach(input => input.checked = DEFAULT_STANDINGS.includes(input.value));
    pendingStandings = [...DEFAULT_STANDINGS];
    $('#standingsSearch').value = '';
    filterStandingsOptions();
    updateStandingsSelection();
  });
  $('#standingsForm').addEventListener('submit', event => {
    event.preventDefault();
    const selected = [...$('#standingsOptions').querySelectorAll('input:checked')].map(input => input.value);
    if (!selected.length) { $('#standingsError').textContent = 'Choose at least one metric.'; return; }
    try { if (!isDemo) localStorage.setItem('daylightStandingsMetrics', JSON.stringify(selected)); }
    catch { $('#standingsError').textContent='Your browser could not save this selection. Please try again.'; return; }
    // Persist the closed view in the same step as the selection. The dialog's
    // close event can fire after a reload or a navigation has already started.
    setGroupRoute({tab:'standings',boards:selected.join(','),dialog:null},true);
    selectedStandings = selected;
    pendingStandings=null;
    renderStandings();
    $('#standingsDialog').close();
  });
}
function updateStandingsSelection() {
  const count = $('#standingsOptions').querySelectorAll('input:checked').length;
  $('#standingsSelection').textContent = `${count} ${count === 1 ? 'comparison' : 'comparisons'} selected`;
  $('#standingsError').textContent = '';
}
function filterStandingsOptions() {
  const query = $('#standingsSearch').value.trim().toLowerCase();
  const options = [...$('#standingsOptions').querySelectorAll('label')];
  options.forEach(option => option.hidden = !option.textContent.toLowerCase().includes(query));
  $('#standingsSearchEmpty').hidden = options.some(option => !option.hidden);
}
function renderStandings() {
  const panel = $('#groupStandings');
  panel.hidden = !groupSample || (!isDemo && !liveGroup);
  if (panel.hidden) return;
  const params = new URLSearchParams(location.search);
  const requested=[...new Set((params.get('boards')||'').split(',').filter(key=>Object.hasOwn(Daylight.competitions,key)))];
  if(requested.length)selectedStandings=requested;
  const boards = selectedStandings.map(key => ({key, ...Daylight.standings(groupSample, key, todayPacific(), selectedRange)}));
  $('#standingsPeriod').textContent = `${formatRangeDate(boards[0].start)} – ${formatRangeDate(boards[0].end)} · ${selectedRange === 'all' ? 'ALL SHARED HISTORY · THROUGH YESTERDAY' : `LAST ${boards[0].days} COMPLETE DAYS`}`;
  $('#standingsBoards').innerHTML = boards.map(board => {
    const baseline = ['delta','percentChange'].includes(board.rule.mode);
    const rows = board.entries.map(member => {
      const value = !member.eligible ? '—' : board.key === 'score' ? `${member.result.toFixed(1)} / 100` : baseline ? `${member.result > 0 ? '+' : ''}${member.result.toFixed(1)}${board.rule.mode === 'percentChange' ? '%' : ' pts'}` : board.rule.mode === 'total' ? formatDuration(member.result) : formatMetricValue(member.result, board.rule.metric);
      return `<li class="standing-row${member.rank === 1 ? ' standing-leader' : ''}"><span class="standing-rank" aria-label="${member.rank ? `Rank ${member.rank}` : 'Unranked'}">${member.rank || '—'}</span><span class="standing-name"><span><i class="group-person-marker" style="background:${member.color}"></i>${escapeHtml(member.name.replace(' (sample)', ''))}${providerBadge(member)}</span><small>${member.eligible ? `${member.count}/${board.days} ${board.rule.metric === 'durationMinutes' ? 'nights' : 'days'}${baseline ? ` · ${member.previousCount}/${board.days} previous days` : ''}` : `${member.reason}${['Not shared','WHOOP only','Garmin only'].includes(member.reason) ? '' : ` · ${member.count}/${board.days} days`}`}</small></span><strong>${value}</strong></li>`;
    }).join('');
    return `<article class="standings-card" aria-labelledby="standingTitle-${board.key}"><div class="standings-card-heading"><h3 id="standingTitle-${board.key}">${board.rule.label}</h3><p>${board.rule.description}</p></div><ol class="standings-rows">${rows}</ol></article>`;
  }).join('');
}
function formatMetricValue(value, metric) {
  if (!Number.isFinite(value)) return 'No data';
  const unit = Daylight.metrics[metric].unit;
  return unit === 'min' ? formatDuration(value) : unit === '%' ? `${value.toFixed(1)}%` : unit === '/21' ? `${value.toFixed(1)} / 21` : `${Number.isInteger(value) ? value : value.toFixed(1)} ${unit}`;
}


function providerName(member) { return member.provider === 'garmin' ? 'Garmin' : 'WHOOP'; }
function providerBadge(member) { return `<span class="group-provider">${providerName(member)}</span>`; }
const GARMIN_SHARED_METRICS = ['durationMinutes','score','deepMinutes','remMinutes','hrv','restingHeartRate','workoutMinutes','workoutCount'];
function updateSharingProvider() {
  const garmin = $('#groupShareProvider').value === 'garmin';
  $('#groupForm').querySelectorAll('[name="sharedMetric"]').forEach(input => {
    input.disabled = garmin && !GARMIN_SHARED_METRICS.includes(input.value);
    input.closest('label').hidden = input.disabled;
  });
  $('#groupForm').querySelectorAll('.sharing-category').forEach(section => section.hidden = !section.querySelector('input:not(:disabled)'));
  $('[data-sharing-label="score"]').textContent = garmin ? 'Garmin sleep score' : 'WHOOP sleep performance';
  $('#groupProviderHelp').textContent = garmin ? 'Share selected Garmin readings only. WHOOP data stays out of this group view. Connect Garmin in Connections to add readings.' : 'Share selected WHOOP readings only. Choose Garmin to share that provider instead.';
  SearchableSelect.enhance($('#groupShareProvider')).sync();
}
function groupDraftKey() { return 'daylightSharingDraft:'+ (window.Clerk?.user?.id || 'preview') + ':' + (groupFormMode === 'sharing' ? activeGroupId : groupFormMode); }
function saveGroupDraft() {
  if (!$('#groupDialog').open) return;
  const draft={name:$('#groupDisplayName').value,groupName:$('#groupNameInput').value,provider:$('#groupShareProvider').value,days:$('#groupShareDays').value,metrics:[...$('#groupForm').querySelectorAll('[name="sharedMetric"]:checked')].map(x=>x.value)};
  try { localStorage.setItem(groupDraftKey(),JSON.stringify(draft)); } catch { $('#groupFormError').textContent='This browser could not save your unfinished changes. Keep this page open until you save sharing.'; }
}
function restoreGroupDraft() {
  try { const draft=JSON.parse(localStorage.getItem(groupDraftKey()));if(!draft)return;
    $('#groupDisplayName').value=draft.name;$('#groupNameInput').value=draft.groupName;$('#groupShareProvider').value=draft.provider;$('#groupShareDays').value=draft.days;
    $('#groupForm').querySelectorAll('[name="sharedMetric"]').forEach(x=>x.checked=draft.metrics.includes(x.value));
  } catch {}
}
function setGroupRoute(values, replace=false) {
  const url=new URL(location.href);for(const [key,value] of Object.entries(values))value===null?url.searchParams.delete(key):url.searchParams.set(key,value);
  if(url.href!==location.href)history[replace?'replaceState':'pushState']({},'',url.pathname+url.search+url.hash);
}
function restoreWorkspaceDialogs(dialog=new URLSearchParams(location.search).get('dialog')){
  if(els.app.hidden)return;
  if(activeView==='friends' && dialog==='invitations' && liveGroup?.owner){
    const q=new URLSearchParams(location.search);
    const filter=q.get('inviteFilter')||'all';
    const invite=liveGroup.invitationHistory?.find(i=>i.id===q.get('replaceInvite') && i.status==='pending');
    const changed=filter!==invitationFilter;
    invitationFilter=['accepted','pending','revoked','expired'].includes(filter)?filter:'all';
    if(!$('#invitationDialog').open || replacingInvitation!==(invite?.id||null))openInvitationForm(invite);
    else if(changed)renderInvitations();
  } else $('#invitationDialog').close();
  if(activeView==='friends' && dialog==='standings' && groupSample && (isDemo||liveGroup)){
    if(!$('#standingsDialog').open)$('#customizeStandings').click();
  } else $('#standingsDialog').close();
  if(dialog==='import' && activeView!=='friends'){
    if(!els.importDialog.open)openImportDialog();
  } else els.importDialog.close();
}
function restoreGroupRoute() {
  const params=new URLSearchParams(location.search),metric=params.get('metric') || 'durationMinutes',mode=params.get('chart') || 'values';
  if(metric && Daylight.metrics[metric]){$('#groupMetric').value=metric;SearchableSelect.enhance($('#groupMetric')).sync();}
  if(['values','changes','whiplash'].includes(mode)){
    groupChartMode=mode;$('#groupChartView').value=mode;SearchableSelect.enhance($('#groupChartView')).sync();
    document.querySelectorAll('[data-group-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.groupMode===mode)));
  }
  const dialog=params.get('dialog');
  restoreWorkspaceDialogs(dialog);
  if(!isDemo && activeView==='friends' && ['sharing','new-group'].includes(dialog) && !$('#groupDialog').open && (dialog!=='sharing'||liveGroup))openGroupForm(dialog==='sharing'?'sharing':'create',undefined,true);
  if(!dialog && $('#groupDialog').open && groupFormMode!=='join')$('#groupDialog').close();
}
function bindGroupSharingState() {
  $('#groupShareProvider').addEventListener('change',()=>{updateSharingProvider();saveGroupDraft();});
  $('#groupForm').addEventListener('input',saveGroupDraft);$('#groupForm').addEventListener('change',saveGroupDraft);
  const dialog=$('#groupDialog');let outside=false;
  dialog.addEventListener('pointerdown',event=>outside=event.target===dialog);
  dialog.addEventListener('click',event=>{if(outside&&event.target===dialog)dialog.close();outside=false;});
  dialog.addEventListener('close',()=>{if(groupFormMode!=='join')setGroupRoute({dialog:null},true);(groupFormMode === 'sharing' ? $('#editSharing') : groupFormOpener)?.focus();});
  $('#groupMetric').addEventListener('change',()=>setGroupRoute({metric:$('#groupMetric').value}));
  $('#groupChartView').addEventListener('change',()=>setGroupRoute({chart:$('#groupChartView').value}));
  document.querySelectorAll('[data-group-mode]').forEach(button=>button.addEventListener('click',()=>setGroupRoute({chart:button.dataset.groupMode})));
}
