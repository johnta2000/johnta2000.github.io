(() => {
  const endpoints = {
    rally: 'https://dashing-heron-837.convex.cloud',
    tools: 'https://rapid-shark-565.convex.cloud',
    exchange: 'https://dusty-rooster-363.convex.cloud',
    jobs: 'https://brilliant-ibex-653.convex.cloud',
  };
  const el = Object.fromEntries(['title', 'intro', 'status', 'sign-in', 'retry', 'directory', 'apps', 'empty', 'account', 'email', 'sign-out'].map(id => [id, document.getElementById(id)]));
  let activeSession;
  let revision = 0;
  let mounted = false;
  let retryChecks = [];

  function status(message) {
    el.status.textContent = message;
    el.status.hidden = !message;
  }

  function resetDirectory() {
    retryChecks = [];
    el.directory.hidden = true;
    el.apps.replaceChildren();
    el.empty.hidden = true;
    el.account.hidden = true;
    el.email.textContent = '';
    el.retry.hidden = true;
  }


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

  async function query(endpoint, path, token) {
    const response = await fetch(endpoint + '/api/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ path, args: {} }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (result.status === 'error' && /not authorized|verified email|not been invited/i.test(result.errorMessage || '')) return null;
    if (!response.ok || result.status !== 'success') throw new Error('Access check unavailable.');
    return result.value;
  }

  // Directory order is independent of the order in which services respond.
  // Each row lists only the links covered by that server's access check.
  const checks = [
    [endpoints.rally, 'rally:listEvents',
      ['Raveington', '../tools/rally/?event=', 'Trips and festivals with your crew.']],
    [endpoints.tools, 'standups:verify',
      ['Standups', '../tools/standups/', 'Team updates.']],
    [endpoints.tools, 'sleep:verify',
      ['Sleep', '../tools/sleep/', 'Your sleep dashboard.']],
    [endpoints.tools, 'monitoring:verify',
      ['Monitoring', '../tools/monitoring/', 'Your monitors and updates.']],
    [endpoints.jobs, 'dining:verify',
      ['Dining watch', '../tools/dining/', 'Dinner dates, openings, and reservation checks.']],
    [endpoints.tools, 'cardPayments:verify',
      ['Card payments', '../tools/payments/', 'Your monthly payment checklist.'],
      ['Statement splits', '../tools/payments/statements/', 'Review and split charges with your parents.']],
    [endpoints.tools, 'paymentQuestions:verify',
      ['Payment questions', '../tools/payment/questions/', 'Notes and screenshots for charges and reimbursements.']],
    [endpoints.tools, 'costco:verify',
      ['Costco archive', '../tools/costco/', 'Search orders, items, and private receipt images.']],
    [endpoints.tools, 'packing:verify',
      ['Packing', '../tools/packing/', 'A fresh packing checklist for every trip.']],
    [endpoints.exchange, 'exchange:verify',
      ['Tradeington City', '../tradeington/', 'Share offers, request deals, and reply privately.']],
    [endpoints.tools, 'andrew:verify',
      ['Andrew Mission Control', '../tools/andrew/', 'Article progress, updates, and social account performance.']],
    [endpoints.tools, 'nextcardLaunches:verify',
      ['NextCard Launches', '../tools/launches/', 'Plan a launch, choose channels, and track distribution.']],
    [endpoints.tools, 'rent:verify',
      ['Rent', '../tools/rent/', 'Monthly rent splits and shared payment history.'],
      ['PG&E bills', '../tools/rent/#rent-records', 'Shared utility bills and payment records.']],
    [endpoints.tools, 'pdpApprovals:verify',
      ['PDP approvals', '../tools/pdp-approvals/', 'Live pages, approved mockups, and approval emails in one place.']],
    [endpoints.tools, 'accessOverview:verify',
      ['Recurring jobs', '../tools/jobs/', 'Schedules and management links for your Codex jobs.'],
      ['Site access', '../tools/access/', 'Owner overview of accounts, permissions, and areas to review.']],
  ];

  async function checkAccess(check, token, currentRevision) {
    const [endpoint, path, ...apps] = check;
    const value = await query(endpoint, path, token);
    if (currentRevision !== revision || value === null) return;
    let suffix = '';
    if (path === 'rally:listEvents') {
      if (!Array.isArray(value)) throw Error('Unexpected event list.');
      if (!value.length) return;
      if (!value[0]?.id) throw Error('Missing event ID.');
      suffix = encodeURIComponent(value[0].id);
    } else if (!value || (path === 'dining:verify' && value !== true)) return;

    // Insert new rows without rebuilding a link someone may already be using.
    const order = checks.indexOf(check);
    const next = [...el.apps.children].find(item => Number(item.dataset.order) > order);
    for (const [name, href, description] of apps) {
      const item = document.createElement('li');
      item.dataset.order = order;
      const link = document.createElement('a');
      link.textContent = name;
      link.href = href + suffix;
      const detail = document.createElement('span');
      detail.textContent = description;
      item.append(link, detail);
      el.apps.insertBefore(item, next || null);
    }
    status('');
  }

  async function showApps(session, user, currentRevision, pending = checks) {
    el['sign-in'].hidden = true;
    if (mounted) { window.Clerk.unmountSignIn(el['sign-in']); mounted = false; }
    el.title.textContent = 'Your apps';
    el.intro.textContent = 'Apps and tools linked to your account.';
    el.account.hidden = false;
    el.email.textContent = user?.primaryEmailAddress?.emailAddress || '';
    el.directory.hidden = false;
    el.empty.hidden = true;
    el.retry.hidden = true;
    status('');
    const loading = setTimeout(() => {
      if (currentRevision === revision && !el.apps.children.length) status('Loading apps…');
    }, 450);
    try {
      const token = await withTimeout(tokenFor(session));
      if (currentRevision !== revision) return;
      if (!token) throw new Error('No session token.');
      const results = await Promise.allSettled(pending.map(check => checkAccess(check, token, currentRevision)));
      if (currentRevision !== revision) return;
      retryChecks = pending.filter((_, index) => results[index].status === 'rejected');
      el.empty.hidden = el.apps.children.length > 0 || retryChecks.length > 0;
      status(retryChecks.length ? 'Some apps could not be checked. Try again to load the rest.' : '');
      el.retry.hidden = !retryChecks.length;
    } catch {
      if (currentRevision !== revision) return;
      retryChecks = pending;
      status('We couldn’t check your apps. Check your connection and try again.');
      el.retry.hidden = false;
    } finally {
      clearTimeout(loading);
    }
  }

  function sessionChanged({ session, user }) {
    if (session === undefined) return;
    const id = session?.id || null;
    if (id === activeSession) return;
    activeSession = id;
    const currentRevision = ++revision;
    resetDirectory();
    if (session) { void showApps(session, user, currentRevision); return; }
    el.title.textContent = 'Log in';
    el.intro.textContent = 'Sign in with your invited email address.';
    status('');
    el['sign-in'].hidden = false;
    if (!mounted) {
      const returnUrl = location.origin + location.pathname;
      window.Clerk.mountSignIn(el['sign-in'], {
        routing: 'hash', withSignUp: false,
        forceRedirectUrl: returnUrl, signUpForceRedirectUrl: returnUrl,
        appearance: {
          variables: {
            colorPrimary: '#2349ce', colorBackground: '#ffffff', colorText: '#202329',
            borderRadius: '4px', fontFamily: '-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif',
          },
          elements: {
            cardBox: { boxShadow: 'none', border: '1px solid #d6dce6' },
            card: { boxShadow: 'none' },
            headerTitle: { fontSize: '18px', fontWeight: '500' },
            formButtonPrimary: { backgroundImage: 'none', boxShadow: 'none', textTransform: 'none' },
            footer: { background: '#ffffff', backgroundImage: 'none' },
          },
        },
      });
      mounted = true;
    }
  }

  el.retry.addEventListener('click', () => {
    if (!window.Clerk?.session) { location.reload(); return; }
    if (window.Clerk.session.id !== activeSession) { sessionChanged(window.Clerk); return; }
    void showApps(window.Clerk.session, window.Clerk.user, ++revision, retryChecks);
  });
  el['sign-out'].addEventListener('click', async () => {
    ++revision;
    resetDirectory();
    status('Signing out…');
    try { await window.Clerk.signOut(); location.replace(location.pathname); }
    catch { status('Sign-out failed. Please try again.'); el.account.hidden = false; }
  });
  // Recheck restored pages instead of leaving an old account's directory on screen.
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  async function start() {
    try {
      await window.SiteAuth.connect(sessionChanged, {
        localization: { signIn: { start: {
          title: 'Continue with email', titleCombined: 'Continue with email',
          subtitle: '', subtitleCombined: '',
        } } },
      });
    } catch (error) {
      console.error('Login initialization failed:', error?.message || 'Unknown error');
      resetDirectory();
      const localPreview = /Production Keys are only allowed/i.test(error?.message || '');
      status(localPreview
        ? 'Sign-in needs to run on john-ta.com. It isn’t available in this local preview.'
        : 'Sign-in couldn’t load. Check your connection and try again.');
      el.retry.hidden = localPreview;
    }
  }
  void start();
})();
