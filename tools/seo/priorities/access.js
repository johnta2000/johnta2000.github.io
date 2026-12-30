// The public site contains only this access screen. The report, its handoffs
// and the shared checklist are returned by separate authenticated functions.
(() => {
  "use strict";
  const status = document.getElementById("access-status");
  const signIn = document.getElementById("sign-in");
  const signOut = document.getElementById("switch");
  const retry = document.getElementById("retry");
  const destination = new URL("https://www.john-ta.com/tools/seo/priorities/");
  const resume = new URLSearchParams(location.search).get("resume");
  if (resume && /^[a-f0-9-]{36}$/.test(resume)) {
    try {
      const key = "seo-return-" + resume;
      const hash = sessionStorage.getItem(key);
      if (!location.hash && hash?.startsWith("#")) destination.hash = hash;
      sessionStorage.removeItem(key);
      history.replaceState(null, "", location.pathname + (location.hash || destination.hash));
    } catch { /* A fragment in the original link also preserves the view. */ }
  }
  function returnUrl() {
    const url = new URL(destination);
    url.hash = location.hash;
    if (location.hash) {
      try {
        const key = crypto.randomUUID();
        sessionStorage.setItem("seo-return-" + key, location.hash);
        url.searchParams.set("resume", key);
        url.hash = "";
      } catch { /* use the original fragment */ }
    }
    return url.href;
  }
  function updateLink() {
    signIn.href = "https://accounts.john-ta.com/sign-in?redirect_url=" + encodeURIComponent(returnUrl());
  }
  retry.onclick = () => location.reload();
  let active, mounted = false, closed = false;
  function close(reload) {
    closed = true;
    document.body.replaceChildren();
    document.title = "SEO priorities · John Ta";
    document.getElementById("private-styles")?.remove();
    if (reload) location.reload();
  }
  function current() {
    if (closed || !active || window.Clerk?.session?.id !== active) throw Error("SESSION_CHANGED");
  }
  async function logout() {
    try { await window.Clerk.signOut({redirectUrl: location.href}); }
    catch { window.alert("Sign-out failed. Check your connection and try again."); }
  }
  signOut.onclick = logout;
  window.addEventListener("pagehide", () => close(false));
  window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
  window.addEventListener("hashchange", () => { if (!active) updateLink(); });
  async function tokenFor(session) {
    const token = await session.getToken().catch(() => null);
    try {
      const {aud} = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (aud === "convex" || (Array.isArray(aud) && aud.includes("convex"))) return token;
    } catch { /* Older sessions use the dedicated template. */ }
    return session.getToken({template:"convex"});
  }
  async function request(name, args) {
    current();
    const token = await tokenFor(window.Clerk.session);
    current();
    if (!token) { if (mounted) close(true); throw Error("ACCESS_REQUIRED"); }
    const kind = name === "change" ? "mutation" : "query";
    const res = await fetch("https://merry-zebra-914.convex.cloud/api/" + kind, {
      method: "POST", headers: {"Content-Type":"application/json", Authorization:"Bearer " + token},
      cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(20000),
      body: JSON.stringify({path:"seoPriorities:" + name, args})
    });
    const result = await res.json();
    current();
    if (res.status === 401 || res.status === 403 || result.errorData === "ACCESS_REQUIRED") {
      if (mounted) close(true);
      throw Error("ACCESS_REQUIRED");
    }
    if (!res.ok || result.status !== "success") throw Error("UNAVAILABLE");
    return result.value;
  }
  async function open() {
    const {page, ...state} = await request("open", {});
    const packed = Uint8Array.from(atob(page), c => c.charCodeAt(0));
    const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
    const report = await new Response(stream).json();
    current();
    // Only the internal publisher can write the template. Team edits never
    // reach these HTML, style or script fields.
    const style = document.createElement("style");
    style.id = "private-styles";
    style.textContent = report.styles;
    document.getElementById("access-styles").replaceWith(style);
    document.title = report.title;
    document.body.innerHTML = report.body;
    mounted = true;
    window.seoTeam = Object.freeze({
      initial:state, db:report.db, files:report.files, logout,
      refresh: version => request("updates",{version}),
      save: args => request("change",args)
    });
    const app = document.createElement("script");
    app.type = "module";
    app.textContent = report.code;
    document.body.append(app);
    app.remove();
  }
  async function sessionChanged({session}) {
    if (session === undefined || closed) return;
    const next = session?.id ?? null;
    if (active === next) return;
    if (active !== undefined) return close(true);
    active = next;
    if (!next) {
      updateLink();
      status.textContent = "Sign in with an approved account to open the team checklist.";
      signIn.hidden = false;
      return;
    }
    try { await open(); }
    catch (e) {
      if (closed) return;
      status.textContent = e.message === "ACCESS_REQUIRED" ?
        "This account doesn’t have access. Switch to an approved account." :
        "Couldn’t open the checklist. Check your connection and try again.";
      retry.hidden = signOut.hidden = false;
    }
  }
  (async () => {
    try {
      await window.Clerk.load({runtimeEnvironment:"headless"});
      window.Clerk.addListener(sessionChanged);
      await sessionChanged({session:window.Clerk.session ?? null});
    } catch {
      status.textContent = "Sign-in couldn’t load. Check your connection and try again.";
      retry.hidden = false;
    }
  })();
})();
