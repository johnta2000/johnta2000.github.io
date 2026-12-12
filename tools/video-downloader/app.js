"use strict";

const api = "https://dashing-heron-837.convex.cloud/api/";
const files = "https://dashing-heron-837.convex.site/video-file";
const home = "https://www.john-ta.com/tools/video-downloader/";
const $ = id => document.getElementById(id);
const form = $("download-form");
const urlInput = $("video-url");
const states = {
  queued: "Queued", processing: "Downloading", uploading: "Uploading",
  ready: "Ready", failed: "Failed", expired: "Expired",
};
let current;
let lastSessionId;

function notify(id, message = "", error = false) {
  const node = $(id);
  node.textContent = message;
  node.classList.toggle("error", error);
  node.hidden = !message;
}

function lock(message) {
  current?.lifetime.abort();
  clearTimeout(current?.timer);
  current = null;
  $("app").hidden = $("worker").hidden = true;
  $("worker").textContent = "";
  $("jobs").replaceChildren();
  form.reset();
  form.inert = false;
  urlInput.setCustomValidity("");
  $("submit-download").disabled = true;
  $("submit-download").textContent = "Queue MP4";
  notify("message");
  notify("notice");
  $("gate").hidden = false;
  $("access").textContent = message;
  $("retry").hidden = $("sign-in").hidden = true;
}

function active(view) {
  return view === current && view.session.id === window.Clerk.session?.id;
}

function accessDenied(view) {
  if (active(view)) lock("This account doesn’t have access. Sign out to switch accounts.");
  throw Error("Sign in with an approved account.");
}

async function fetchPrivate(view, url, options) {
  const token = await view.session.getToken({ template: "convex" }).catch(() => null) ||
    await view.session.getToken();
  if (!token) accessDenied(view);
  if (!active(view)) throw Error("Account changed.");
  const response = await fetch(url, {
    ...options, cache: "no-store", referrerPolicy: "no-referrer",
    headers: { ...options.headers, Authorization: "Bearer " + token },
    signal: AbortSignal.any([view.lifetime.signal, AbortSignal.timeout(options.method === "POST" ? 15000 : 90000)]),
  });
  if (response.status === 401 || response.status === 403) accessDenied(view);
  return response;
}

async function rpc(view, path, args = {}, method = "query") {
  const response = await fetchPrivate(view, api + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: "videoDownloads:" + path, args, format: "json" }),
  });
  const result = await response.json();
  if (result.errorData === "DOWNLOADER_ACCESS_REQUIRED") accessDenied(view);
  if (!response.ok || result.status !== "success") {
    throw Error(result.errorData || "Couldn’t reach the download service. Please try again.");
  }
  return result.value;
}

function draftKey(view) {
  return "video-draft/" + view.session.id;
}

function saveDraft(view) {
  try {
    if (!urlInput.value) sessionStorage.removeItem(draftKey(view));
    else sessionStorage.setItem(draftKey(view), JSON.stringify({ url: urlInput.value, quality: form.elements.quality.value }));
  } catch {
    notify("message", "This tab can’t save the link for reload. Keep it open until the request succeeds.", true);
  }
}

function restoreDraft(view) {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey(view)));
    if (draft) {
      urlInput.value = draft.url;
      form.elements.quality.value = draft.quality;
    }
  } catch {
    notify("message", "Couldn’t restore this tab’s unfinished download request.", true);
  }
}

function updateForm() {
  $("submit-download").disabled = !current?.online || current.busy || !$("permission").checked ||
    !urlInput.validity.valid || !urlInput.value.trim();
}

function renderWorker(view, status) {
  view.online = status.online;
  $("worker").classList.toggle("online", status.online);
  $("worker").textContent = status.online ? (status.busy ? "Mac busy" : "Mac online") : "Mac offline";
  updateForm();
}

function jobDetail(job) {
  if (job.status === "ready") {
    const minutes = Math.max(1, Math.ceil((job.expiresAt - Date.now()) / 60000));
    return (job.fileSize / 1000000).toFixed(1) + " MB · Expires in " + minutes + " min";
  }
  if (job.status === "failed") return job.error || "Download failed.";
  if (job.status === "expired") return "The temporary file has been deleted.";
  const quality = job.quality === "best" ? "Best available" : job.quality + "p";
  return [quality, job.speed, job.eta && "ETA " + job.eta].filter(Boolean).join(" · ");
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function renderJobs(view) {
  if (!view.jobs.length) {
    $("jobs").replaceChildren(element("p", "No downloads yet.", "empty"));
    return;
  }
  const rows = view.jobs.map(job => {
    const row = element("article", "", "job " + job.status);
    const body = element("div");
    const heading = element("div", "", "job-heading");
    heading.append(element("strong", job.title || job.filename || job.videoUrl), element("span", states[job.status]));
    body.append(heading);
    if (job.status === "processing" || job.status === "uploading") {
      const bar = element("progress");
      bar.setAttribute("aria-label", states[job.status]);
      bar.max = 100;
      bar.value = job.progress;
      body.append(bar);
    }
    body.append(element("p", jobDetail(job)));
    row.append(body);
    if (job.status === "ready") {
      const button = element("button", view.saving.has(job.id) ? "Saving…" : "Save MP4");
      button.disabled = view.saving.has(job.id);
      button.addEventListener("click", () => saveVideo(view, job));
      row.append(button);
    }
    return row;
  });
  $("jobs").replaceChildren(...rows);
}

async function saveVideo(view, job) {
  if (!active(view) || view.saving.has(job.id)) return;
  view.saving.add(job.id);
  renderJobs(view);
  notify("message");
  try {
    const parts = [];
    const size = 16 * 1024 * 1024;
    for (let start = 0; start < job.fileSize; start += size) {
      const end = Math.min(start + size, job.fileSize) - 1;
      const response = await fetchPrivate(view, files + "?id=" + encodeURIComponent(job.id), {
        headers: { Range: "bytes=" + start + "-" + end },
      });
      if (response.status === 404) throw Error("This file is no longer available.");
      if (response.status !== 206) throw Error("Couldn’t save this video. Please try again.");
      const part = await response.blob();
      if (part.size !== end - start + 1) throw Error("The transfer stopped early. Please try again.");
      parts.push(part);
    }
    if (!active(view)) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(parts, { type: "video/mp4" }));
    link.download = job.filename || "video.mp4";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch (error) {
    if (active(view)) notify("message", error.message, true);
  } finally {
    view.saving.delete(job.id);
    if (active(view)) renderJobs(view);
  }
}

async function refresh(view) {
  if (!active(view)) return;
  if (view.loading) {
    view.refreshAgain = true;
    return;
  }
  clearTimeout(view.timer);
  view.loading = true;
  $("refresh").disabled = true;
  try {
    const [status, jobs] = await Promise.all([rpc(view, "workerStatus"), rpc(view, "listMine")]);
    if (!active(view)) return;
    if ($("app").hidden) restoreDraft(view);
    $("gate").hidden = true;
    $("worker").hidden = $("app").hidden = false;
    renderWorker(view, status);
    view.jobs = jobs;
    renderJobs(view);
    notify("notice", status.online ? "" : "Open the downloader on your Mac to queue a video.");
  } catch {
    if (!active(view)) return;
    if ($("app").hidden) {
      lock("Couldn’t load your downloads. Please try again.");
      $("retry").hidden = false;
      return;
    }
    notify("notice", "Couldn’t refresh downloads. Showing the last successful check.");
  } finally {
    if (active(view)) {
      view.loading = false;
      $("refresh").disabled = false;
      const working = view.jobs.some(job => ["processing", "queued", "uploading"].includes(job.status));
      const delay = view.refreshAgain ? 0 : (working ? 4000 : 30000);
      view.refreshAgain = false;
      view.timer = setTimeout(() => { if (!document.hidden) void refresh(view); }, delay);
    }
  }
}

form.addEventListener("input", () => {
  urlInput.setCustomValidity("");
  if (current) saveDraft(current);
  updateForm();
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  const view = current;
  if (!view || !active(view) || $("submit-download").disabled || view.busy) return;
  const url = new URL(urlInput.value.trim());
  if (!/^(https?:)$/.test(url.protocol) || url.port || url.username || url.password ||
      !/(^|\.)youtube\.com$|^(www\.)?youtu\.be$/.test(url.hostname)) {
    urlInput.setCustomValidity("Enter a YouTube video link.");
    urlInput.reportValidity();
    return;
  }
  view.busy = true;
  form.inert = true;
  $("submit-download").textContent = "Queueing…";
  updateForm();
  notify("message");
  try {
    await rpc(view, "requestDownload", {
      videoUrl: url.href, quality: form.elements.quality.value, permissionConfirmed: $("permission").checked,
    }, "mutation");
    if (!active(view)) return;
    urlInput.value = "";
    $("permission").checked = false;
    saveDraft(view);
    notify("message", "Added to your queue.");
    void refresh(view);
  } catch (error) {
    if (active(view)) notify("message", error.message + " Check the queue before retrying.", true);
  } finally {
    if (active(view)) {
      view.busy = false;
      form.inert = false;
      $("submit-download").textContent = "Queue MP4";
      updateForm();
    }
  }
});

function onSession({ session }) {
  if (session === undefined || lastSessionId === (session?.id ?? null)) return;
  if (lastSessionId) {
    try { sessionStorage.removeItem("video-draft/" + lastSessionId); } catch { /* Storage is disabled. */ }
  }
  lastSessionId = session?.id ?? null;
  lock(session ? "Checking access…" : "Sign in to access your downloads.");
  $("sign-out").hidden = !session;
  $("sign-in").hidden = Boolean(session);
  if (!session) return;
  current = { session, lifetime: new AbortController(), jobs: [], saving: new Set() };
  void refresh(current);
}

$("refresh").addEventListener("click", () => { if (current) void refresh(current); });
$("retry").addEventListener("click", () => location.reload());
$("sign-out").addEventListener("click", async () => {
  lock("Signing out…");
  try { await window.Clerk.signOut({ redirectUrl: home }); }
  catch { lock("Sign-out failed. Please try again."); }
});
window.addEventListener("pagehide", () => lock("Checking access…"));
window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && current) void refresh(current); });

async function start() {
  try {
    await window.Clerk.load({ runtimeEnvironment: "headless" });
    onSession({ session: window.Clerk.session });
    window.Clerk.addListener(onSession);
  } catch {
    lock("Couldn’t load sign-in. Please try again.");
    $("retry").hidden = false;
  }
}
void start();
