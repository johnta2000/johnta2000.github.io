(() => {
  "use strict";
  const key = document.body.dataset.tool;
  const status = document.querySelector("#access-status");
  const signIn = document.querySelector("#sign-in");
  const signOut = document.querySelector("#switch");
  const retry = document.querySelector("#retry");
  const redirect = new URL("https://www.john-ta.com");
  redirect.pathname = location.pathname;
  // Only navigation state belongs in a return URL.
  for (const [name, value] of new URLSearchParams(location.search)) {
    if (/^(token|password|code|email|redirect_url|__.*)$/i.test(name)) continue;
    if (/^[a-z][a-z0-9_-]{0,30}$/i.test(name) && /^[a-z0-9.,_~-]{0,250}$/i.test(value))
      redirect.searchParams.set(name, value);
  }
  if (/^#(trip|history|options|content)$/.test(location.hash)) redirect.hash = location.hash;
  signIn.href = "https://accounts.john-ta.com/sign-in?redirect_url=" + encodeURIComponent(redirect.href);
  retry.onclick = () => location.reload();
  signOut.onclick = async () => {
    try { await window.Clerk.signOut({redirectUrl: redirect.href}); }
    catch { status.textContent = "Couldn’t switch accounts. Please retry."; }
  };
  let sessionId;
  let suspended = false;
  let mounted = false;
  function hide(reload) {
    suspended = true;
    mounted = false;
    document.title = "Private tool · John Ta";
    document.body.replaceChildren();
    document.getElementById("private-styles")?.remove();
    if (reload) location.reload();
  }
  window.addEventListener("pagehide", () => hide(false));
  window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
  function current() {
    if (suspended || !sessionId || window.Clerk?.session?.id !== sessionId) throw Error("SESSION_CHANGED");
  }
  async function tokenFor(session) {
    const token = await session.getToken().catch(() => null);
    try {
      const {aud} = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (aud === "convex" || (Array.isArray(aud) && aud.includes("convex"))) return token;
    } catch { /* Some sessions need the site's Convex template. */ }
    return session.getToken({template: "convex"});
  }
  async function call(name, args) {
    current();
    const token = await tokenFor(window.Clerk.session);
    current();
    if (!token) throw Error("ACCESS_REQUIRED");
    const kind = name === "saveDraft" ? "mutation" : "query";
    const response = await fetch("https://merry-zebra-914.convex.cloud/api/" + kind, {
      method:"POST", cache:"no-store", signal:AbortSignal.timeout(20000),
      headers: {"Content-Type":"application/json", Authorization:"Bearer " + token},
      body: JSON.stringify({path:"privateTools:" + name, args})
    });
    const result = await response.json();
    current();
    if (response.status === 401 || result.errorData === "ACCESS_REQUIRED") {
      if (mounted) hide(true);
      throw Error("ACCESS_REQUIRED");
    }
    if (!response.ok || result.status !== "success") throw Error(result.errorData || "UNAVAILABLE");
    return result.value;
  }
  async function resource(key, version) {
    const result = await call("resource", {key, version});
    if (result.value !== null) {
      const packed = Uint8Array.from(atob(result.value), c => c.charCodeAt(0));
      const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
      result.value = await new Response(stream).json();
    }
    current();
    return result;
  }
  async function openTool() {
    const {value: page} = await resource(key);
    current();
    // Only the internal publisher can write these bundles. Editable drafts use
    // separate server functions and are never inserted into the page template.
    window.privateTools = Object.freeze({
      loadDraft: () => call("loadDraft", {key}),
      saveDraft: (value, expectedVersion) => call("saveDraft", {key, value, expectedVersion}),
      loadRates: version => resource("rates", version)
    });
    const style = document.createElement("style");
    style.id = "private-styles";
    style.textContent = page.styles;
    document.querySelector("#access-styles").replaceWith(style);
    document.title = page.title;
    document.body.className = page.classes;
    document.body.innerHTML = page.body;
    mounted = true;
    const app = document.createElement("script");
    app.type = "module";
    app.textContent = page.code;
    document.body.append(app);
    app.remove();
  }
  async function onSession({session}) {
    if (session === undefined || suspended) return;
    const next = session?.id ?? null;
    if (sessionId === next) return;
    if (sessionId !== undefined) return hide(true);
    sessionId = next;
    if (!next) {
      status.textContent = "Sign in with an approved account to continue.";
      signIn.hidden = false;
      return;
    }
    try {
      status.textContent = "Checking access…";
      await openTool();
    } catch (error) {
      if (suspended) return;
      status.textContent = error.message === "ACCESS_REQUIRED"
        ? "This account doesn’t have access. Use your owner account."
        : "This tool couldn’t load. Check your connection and retry.";
      retry.hidden = signOut.hidden = false;
    }
  }
  (async () => {
    try {
      await window.Clerk.load({runtimeEnvironment:"headless"});
      window.Clerk.addListener(onSession);
      await onSession({session: window.Clerk.session ?? null});
    } catch {
      status.textContent = "Sign-in couldn’t load. Check your connection and retry.";
      retry.hidden = false;
    }
  })();
})();
