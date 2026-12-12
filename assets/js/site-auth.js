// Share one Clerk initialization per document. Access and private data always come
// from the current session's authenticated requests, never from browser storage.
(() => {
  const origin = 'https://clerk.john-ta.com/npm/@clerk/';
  const bootstrap = document.currentScript;
  let core = document.querySelector('script[data-clerk-publishable-key]');
  const opening = document.querySelector('[data-session-opening]');
  let initialization, widget, resolveUI;
  const uiReady = new Promise(resolve => { resolveUI = resolve; });

  // Never trap a slow connection or an app error behind the opening placeholder.
  const fallback = opening && setTimeout(finishOpening, 8000);
  function finishOpening() {
    if (opening) {
      clearTimeout(fallback);
      opening.removeAttribute('data-session-opening');
    }
  }

  function loadScript(name, existing) {
    return new Promise((resolve, reject) => {
      const script = existing || document.createElement('script');
      const done = () => { cleanup(); resolve(); };
      const failed = () => {
        cleanup();
        if (existing) core = null;
        script.remove();
        reject(new Error('Sign-in components could not load. Check your connection and retry.'));
      };
      const timer = setTimeout(failed, 20000);
      function cleanup() {
        clearTimeout(timer);
        script.removeEventListener('load', done);
        script.removeEventListener('error', failed);
        if (existing) window.removeEventListener('load', failed);
      }
      script.addEventListener('load', done);
      script.addEventListener('error', failed);
      if (existing) {
        // An async script can fail before this deferred helper runs. The load
        // event is the last chance for the original script to have executed.
        if (document.readyState === 'complete') failed();
        else window.addEventListener('load', failed);
        return;
      }
      script.fetchPriority = 'high';
      script.crossOrigin = 'anonymous';
      script.src = origin + name;
      if (name.startsWith('clerk-js')) script.dataset.clerkPublishableKey = 'pk_live_Y2xlcmsuam9obi10YS5jb20k';
      document.head.append(script);
    });
  }

  async function loadUI() {
    if (!window.__internal_ClerkUICtor) {
      widget ??= loadScript('ui@1/dist/ui.browser.js').catch(error => { widget = null; throw error; });
      await widget;
    }
    if (!window.__internal_ClerkUICtor) throw new Error('Sign-in components could not load. Reload to try again.');
    resolveUI(window.__internal_ClerkUICtor);
  }

  async function initialize(options) {
    if (!window.Clerk) await loadScript('clerk-js@6/dist/clerk.browser.js', core);
    const clerk = window.Clerk;
    const headless = options?.runtimeEnvironment === 'headless';
    if (!clerk) throw new Error('Sign-in unavailable. Reload to try again.');
    // Clerk v6 accepts a promise for its UI constructor. A returning user can
    // finish the session handshake without downloading or parsing the form.
    let timer;
    try {
      await Promise.race([
        clerk.load(headless ? options : { ...options, ui: { ClerkUI: window.__internal_ClerkUICtor || uiReady } }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Sign-in timed out. Please retry.')), 20000); }),
      ]);
    } finally { clearTimeout(timer); }
    if (headless) return clerk;
    if (!clerk.session || clerk.isSignedIn === false) {
      await loadUI();
      finishOpening();
    } else if (!window.__internal_ClerkUICtor) {
      // Sign-out can happen in another tab. Let the app clear its data at once
      // and supply the widget for any subsequent mount on this same document.
      clerk.addListener?.(({ session }) => {
        if (session !== null || window.__internal_ClerkUICtor) return;
        finishOpening();
        loadUI().catch(() => {
          if (!clerk.session) location.reload();
        });
      });
    }
    return clerk;
  }

  function load(options) {
    return initialization ??= initialize(options).catch(error => {
      initialization = null;
      finishOpening();
      throw error;
    });
  }

  async function connect(onSession, options) {
    try {
      const clerk = await load(options);
      // Subscribe before waiting for the first data request. A sign-out or
      // account switch must invalidate that request even while it is pending.
      const first = onSession({ session: clerk.session || null, user: clerk.user });
      clerk.addListener(onSession);
      await first;
    } finally { finishOpening(); }
  }

  window.SiteAuth = { load, connect, finishOpening };
  if (bootstrap?.hasAttribute('data-start')) {
    // The app awaits this same promise and handles its own error/retry state.
    load().catch(() => {});
  }
})();
