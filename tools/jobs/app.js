'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const endpoint = 'https://brilliant-ibex-653.convex.cloud/api/query';
  let sessionId, generation = 0, mounted = false, snapshot = null, searchStarted = false;


  async function withTimeout(promise) {
    let timer;
    try {
      return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Request timed out.')), 20000); })]);
    } finally { clearTimeout(timer); }
  }

  async function tokenFor(session) {
    const token = await session.getToken();
    try {
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.aud === 'convex' || (Array.isArray(payload.aud) && payload.aud.includes('convex'))) return token;
    } catch { /* Existing apps also support a named Convex token template. */ }
    try { return await session.getToken({ template: 'convex' }); } catch { return token; }
  }

  function reset(message) {
    ++generation;
    snapshot = null;
    planner.reset();
    $('inventory').hidden = true;
    $('rows').replaceChildren();
    $('count').textContent = '';
    renderUsage(null);
    $('updated').textContent = $('empty').textContent = $('search').value = '';
    $('gate').hidden = false;
    $('message').textContent = message;
    $('retry').hidden = true;
  }

  function route() {
    const url = new URL(location.href);
    const sort = /^(name|status|credits|runs|model|frequency|time)-(asc|desc)$/.exec(url.searchParams.get('sort'));
    const status = url.searchParams.get('status');
    return {
      status: ['paused', 'active'].includes(status) ? status : '',
      column: sort?.[1] || 'status', direction: sort?.[2] || 'asc',
      search: new URLSearchParams(url.hash.slice(1)).get('q') || ''
    };
  }
  function urlFor({ status, column, direction, search }) {
    const url = new URL(location.pathname, location.origin);
    if (status) url.searchParams.set('status', status);
    if (column !== 'status' || direction !== 'asc') url.searchParams.set('sort', column + '-' + direction);
    if (search) url.hash = new URLSearchParams({ q: search }).toString();
    planner.carry(url);
    return url;
  }
  function element(tag, value, className) {
    const el = document.createElement(tag);
    if (value) el.textContent = value;
    if (className) el.className = className;
    return el;
  }
  const collator = new Intl.Collator('en', { numeric:true, sensitivity:'base' });
  const effortLabels = new Map([['xhigh', 'Extra high']]);
  function tableJob(job) {
    const [cadence, ...details] = (job.schedule || "—").split(' · ');
    const clock = details.find(part => /^\d{1,2}:\d{2} [AP]M.* PT$/.test(part));
    const times = Array.from((clock || '').matchAll(/(\d+):(\d+) (AM|PM)/g),
      ([,hour,minute,period]) => (+hour % 12 + (period === 'PM' ? 12 : 0)) * 60 + Number(minute));
    const effort = job.reasoningEffort || '';
    const statusText = { ACTIVE:'Active', PAUSED:'Inactive', PAST:'Past job', UNKNOWN:'Unattributed' }[job.status];
    return { ...job, statusText,
      effortLabel:effortLabels.get(effort) || effort.charAt(0).toUpperCase() + effort.slice(1),
      cadence, details:details.filter(part => part !== clock), timeText:clock?.slice(0, -3) || '—',
      firstTime:times.length ? Math.min(...times) : null };
  }
  function compareJobs(a, b, {column, direction}) {
    let order;
    if (column === 'time') {
      // Interval-only jobs have no clock time and belong at the end in either direction.
      if ((a.firstTime === null) !== (b.firstTime === null)) return a.firstTime === null ? 1 : -1;
      order = (a.firstTime ?? 0) - (b.firstTime ?? 0);
    } else if (column === 'credits' || column === 'runs') {
      const field = column === 'credits' ? 'creditCents' : 'runCount';
      order = (a[field] ?? 0) - (b[field] ?? 0);
    } else if (column === 'model') {
      if (Boolean(a.model) !== Boolean(b.model)) return a.model ? -1 : 1;
      order = collator.compare(a.model || '', b.model || '');
    } else {
      const field = { status:'statusText', name:'name', frequency:'cadence' }[column];
      order = collator.compare(a[field], b[field]);
    }
    return (direction === 'desc' ? -order : order) || collator.compare(a.name, b.name) || collator.compare(a.id, b.id);
  }
  function jobRow(job) {
    const active = job.status === 'ACTIVE';
    const row = element('tr', '', active ? '' : 'inactive-job');
    const name = element('th', job.name, 'job-name');
    name.scope = 'row';
    const status = element('td', '', 'status');
    status.append(element('span', job.statusText, active ? 'active' : 'inactive'));
    const credits = element('td', job.creditCents === undefined ? '—' : JobsUsage.credits(job.creditCents), 'credits');
    const runs = element('td', job.runCount === undefined ? '—' : JobsUsage.runs(job.runCount), 'runs');
    const model = element('td', '', 'model');
    model.append(element('span', job.localRun ? 'Mac script' : job.model || (job.historical ? '—' : 'Unknown')));
    if (job.localRun) {
      const run=job.localRun;
      const stamp=ms=>new Date(ms).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
      model.append(element('small',run.result+' · '+stamp(run.last)+' PT'));
      model.append(element('small',run.count+' Mac runs'));
      if (run.result==='failed') model.append(element('small','Last success '+stamp(run.good),'intensive'));
      if (active) model.append(element('small',(run.next<Date.now()-600000?'Overdue · ':'Next · ')+stamp(run.next)+' PT'));
    }
    if (job.effortLabel) {
      const intensive = job.reasoningEffort === 'max' || job.reasoningEffort === 'ultra';
      model.append(element('small', job.effortLabel, intensive ? 'intensive' : ''));
    }
    const frequency = element('td', '', 'frequency');
    frequency.append(element('span', job.cadence));
    for (const detail of job.details) frequency.append(element('small', detail));
    const time = element('td', job.timeText, 'time');
    if (job.firstTime === null) time.setAttribute('aria-label', 'No fixed time listed');
    const links = element('td', '', 'link-cell');
    const actions = element('div', '', 'actions');
    if (!job.historical && !job.localRun) {
      const manage = element('a', 'Manage ↗');
      manage.href = 'codex://automations/' + encodeURIComponent(job.id) + '?automationSource=local&edit=true';
      manage.setAttribute('aria-label', 'Manage ' + job.name + ' in Codex');
      actions.append(manage);
    }
    if (job.localRun) {
      const reports=element('a','Reports ↗');
      reports.href='/tools/monitoring/';
      actions.append(reports);
    }
    if (job.thread) {
      const chat = element('a', 'Open chat ↗');
      chat.href = 'codex://threads/' + encodeURIComponent(job.thread);
      chat.setAttribute('aria-label', 'Open chat for ' + job.name);
      actions.append(chat);
    }
    links.append(actions);
    const {pick,cost,alert} = planner.cells(job,status);
    if (job.localRun) {
      const edit=element('button','Edit');
      edit.onclick=()=>{pick.querySelector('input').click();$('planner').scrollIntoView();};
      actions.prepend(edit);
    }
    row.append(pick,name, status, credits, runs,cost,alert, model, frequency, time, links);
    return row;
  }
  function inventoryJobs(jobs, usage) {
    if (!usage) return jobs;
    const byId = new Map(usage.rows.map(row => [row.id, row]));
    const result = jobs.map(job => {
      const entry = byId.get(job.id);
      byId.delete(job.id);
      return { ...entry, ...job, runCount:entry?.runCount ?? 0, creditCents:entry?.creditCents ?? 0 };
    });
    for (const entry of byId.values()) {
      result.push({ ...entry, historical:true, status:entry.id === '_unattributed' ? 'UNKNOWN' : 'PAST' });
    }
    return result;
  }

  function renderUsage(usage) {
    $('usage-figures').hidden = $('usage-note').hidden = !usage;
    if (!usage) {
      $('usage-period').textContent = 'Waiting for usage estimates from your Mac.';
      $('usage-credits').textContent = $('usage-runs').textContent = '';
      return;
    }
    const totals = JobsUsage.totals(usage);
    const missing = usage.unpricedCalls ? ' · missing rates for ' + JobsUsage.runs(usage.unpricedCalls) + ' model calls' : '';
    $('usage-period').textContent = JobsUsage.period(usage) + missing;
    $('usage-credits').textContent = JobsUsage.credits(totals.credits);
    $('usage-runs').textContent = JobsUsage.runs(totals.runs);
  }

  function render() {
    if (!snapshot) return;
    renderUsage(snapshot.usage);
    const jobs = inventoryJobs(snapshot.jobs, snapshot.usage);
    const state = route();
    const { status, search, column, direction } = state;
    for (const link of document.querySelectorAll('[data-sort]')) {
      const current = link.dataset.sort === column;
      const defaultDirection = ['credits', 'runs'].includes(link.dataset.sort) ? 'desc' : 'asc';
      const next = current ? (direction === 'asc' ? 'desc' : 'asc') : defaultDirection;
      link.href = urlFor({ ...state, column:link.dataset.sort, direction:next });
      if (current) link.parentElement.setAttribute('aria-sort', direction === 'asc' ? 'ascending' : 'descending');
      else link.parentElement.removeAttribute('aria-sort');
      link.querySelector('span').textContent = current ? (direction === 'asc' ? '↑' : '↓') : '↕';
    }
    for (const link of document.querySelectorAll('[data-status]')) {
      const selected = link.dataset.status;
      link.href = urlFor({ ...state, status:selected });
      if (selected === status) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if ($('search').value !== search) $('search').value = search;
    const query = search.trim().toLowerCase();
    const matches = jobs.map(tableJob).filter(job => {
      if (status && job.status.toLowerCase() !== status) return false;
      if (query === 'active' || query === 'inactive') return job.statusText.toLowerCase() === query;
      return [job.name, job.schedule, job.statusText, job.status, job.model, job.reasoningEffort, job.effortLabel]
        .join(' ').toLowerCase().includes(query);
    });
    matches.sort((a, b) => compareJobs(a, b, state));
    planner.render(snapshot,jobs,matches);
    $('rows').replaceChildren(...matches.map(jobRow));
    const total = jobs.length;
    $('count').textContent = (status || query ? matches.length + ' of ' + total : total) + (total === 1 ? ' job' : ' jobs');
    $('empty').hidden = matches.length > 0;
    $('empty').textContent = query || status ? 'No matching jobs.' : 'No recurring jobs.';
    const when = new Intl.DateTimeFormat('en-US', { timeZone:'America/Los_Angeles', month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit' });
    $('updated').textContent = snapshot.checkedAt ? 'Mac last synced ' + when.format(snapshot.checkedAt) + ' PT' : 'Waiting for the first Mac sync.';
    $('gate').hidden = true;
    $('inventory').hidden = false;
  }

  const planner = JobsPlanner(render, async args => {
    const session=window.Clerk.session;
    if (!session || session.id!==sessionId) throw Error('Sign in again.');
    const token=await withTimeout(tokenFor(session));
    if (!token || window.Clerk.session?.id!==session.id) throw Error('Sign in again.');
    const response=await fetch(endpoint.replace('/query','/mutation'),{method:'POST',cache:'no-store',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify({path:'jobs:change',args,format:'json'}),signal:AbortSignal.timeout(20000)});
    const result=await response.json();
    if (!response.ok || result.status!=='success') throw Error(typeof result.errorData==='string'?result.errorData:'Could not verify the save. Refresh before retrying.');
    return result.value;
  });
  async function load() {
    const session = window.Clerk.session;
    if (!session || session.id !== sessionId) return;
    reset('Checking owner access…');
    const current = generation;
    const valid = () => current === generation && window.Clerk.session?.id === session.id;
    try {
      const token = await withTimeout(tokenFor(session));
      if (!valid()) return;
      if (!token) throw Error();
      const response = await fetch(endpoint, { method:'POST', cache:'no-store', referrerPolicy:'no-referrer',
        headers:{ 'Content-Type':'application/json', Authorization:'Bearer ' + token },
        body:JSON.stringify({ path:'jobs:list', args:{}, format:'json' }), signal:AbortSignal.timeout(15000) });
      const result = await response.json();
      if (!valid()) return;
      if (result.errorData === 'Owner access required') {
        $('message').textContent = 'This account does not have access. Sign in with your owner account.';
        return;
      }
      if (!response.ok || result.status !== 'success') throw Error();
      snapshot = result.value ?? { jobs:[], checkedAt:0 };
      render();
      if (location.hash === '#usage') $('usage').scrollIntoView();
    } catch {
      if (!valid()) return;
      reset('Couldn’t load your jobs. Check your connection and try again.');
      $('retry').hidden = false;
    }
  }
  function sessionChanged({ session }) {
    if (session === undefined || sessionId === (session?.id ?? null)) return;
    sessionId = session?.id ?? null;
    reset('Sign in with your owner account to view recurring jobs.');
    $('signout').hidden = !session;
    if (session) {
      if (mounted) { window.Clerk.unmountSignIn($('signin')); mounted = false; }
      return load();
    } else if (!mounted) {
      window.Clerk.mountSignIn($('signin'), { routing:'virtual', withSignUp:false, forceRedirectUrl:location.href, signUpForceRedirectUrl:location.href });
      mounted = true;
    }
  }
  for (const link of document.querySelectorAll('[data-sort], [data-status]')) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (link.href === location.href) return;
      history.pushState(null, '', link.href);
      searchStarted = false;
      render();
    });
  }
  $('search').addEventListener('input', () => {
    const url = urlFor({ ...route(), search:$('search').value });
    history[searchStarted ? 'replaceState' : 'pushState'](null, '', url);
    searchStarted = true;
    render();
  });
  $('search').addEventListener('blur', () => { searchStarted = false; });
  window.addEventListener('popstate', () => { searchStarted = false; render(); });
  window.addEventListener('hashchange', render);
  $('refresh').addEventListener('click', load);
  $('retry').addEventListener('click', () => sessionId ? load() : location.reload());
  $('signout').addEventListener('click', async () => {
    reset('Signing out…');
    try { await window.Clerk.signOut({ redirectUrl:location.href }); }
    catch { $('message').textContent = 'Sign-out failed. Try signing out again.'; }
  });
  window.addEventListener('pagehide', () => reset('Checking access…'));
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  async function start() {
    try {
      await window.SiteAuth.connect(sessionChanged);
    } catch {
      reset('Sign-in could not load. Please try again.');
      $('retry').hidden = false;
    }
  }
  void start();
})();
