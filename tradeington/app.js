(function friendsExchange() {
  "use strict";
  const API = "https://dusty-rooster-363.convex.cloud",
    $ = (id) => document.getElementById(id),
    main = $("content"),
    dialog = $("detail"),
    auth = $("exchange-auth"),
    authDestinationKey = "exchange:sign-in-destination",
    openedBoardKey = "exchange:opened-board",
    esc = (v) =>
      String(v ?? "").replace(
        /[&<>"']/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
      );
  let data = null,
    session = null,
    serial = 0,
    notice = "",
    originControl = null,
    mountedAuth = "",
    dialogParent = "",
    opened = "",
    ready = false,
    loading = false;
  const mem = new Map();
  const pickers = [];
  function picker(select, options) {
    const instance = SearchableSelect.enhance(select, options);
    pickers.push(instance);
    return instance;
  }
  function clearPickers() {
    for (const instance of pickers.splice(0)) instance.destroy();
  }
  const today = () =>
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  const date = (x) =>
    x
      ? new Date(x + "T12:00:00Z").toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        })
      : "";
  const hash = (path, values = {}) => {
    const q = new URLSearchParams(Object.entries(values).filter(([, v]) => v !== "" && v != null));
    return "#" + path + (q.size ? "?" + q : "");
  };
  function route() {
    const [path, raw = ""] = (location.hash.slice(1) || "board").split("?");
    const [view, id] = path.split("/");
    return { view, id, q: Object.fromEntries(new URLSearchParams(raw)) };
  }
  const link = (path, q, label, cls = "") =>
    `<a class="${cls}" href="${esc(hash(path, q))}">${esc(label)}</a>`;
  const edit = (op, q, label) => link("edit/" + op, q, label, "button");
  const h = (title, description = "") =>
    `<h1>${esc(title)}</h1>${description ? `<p class="muted">${esc(description)}</p>` : ""}`;
  const facts = (pairs) =>
    `<dl>${pairs.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
  const summary = (text) => `<p class="info">${esc(text)}</p>`;
  const listingAmounts = (p) =>
    (p.type === "offer"
      ? [
          ["Value", p.value],
          ["Asking price", p.askingPrice],
        ]
      : [["Max budget", p.maxBudget]]
    ).filter(([, value]) => value);
  const listingNotes = (p) => [p.terms, p.details].filter(Boolean).join("\n\n");
  const tagKey = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/-$/, "");
  function tagChoices() {
    const choices = new Map();
    const labels = data.posts.flatMap(p => p.tags || []).sort((a, b) => a.localeCompare(b));
    for (const label of [...(data.tagOptions || []), ...labels]) {
      if (!choices.has(tagKey(label))) choices.set(tagKey(label), label);
    }
    return choices;
  }
  const tagLinks = (p, q) => !p.tags?.length ? "" :
    `<span class="listing-tags">${p.tags.map((name) => {
      const tag = tagKey(name);
      return `<a class="tag-link" data-tag="${esc(tag)}" aria-label="Filter by ${esc(name)}" href="${esc(hash("board", { ...q, tag }))}"><span>${esc(name)}</span></a>`;
    }).join("")}</span>`;
  const soldBadge = '<span class="sold-badge">Sold</span>';
  const canMarkSold = (p) => p.managed && p.type === "offer" && p.state !== "Sold";
  const receipts = () => data.receipts || [];
  const currentReceipt = (postId) => receipts().find(
    (r) => r.post === postId && (r.status === "Pending" || r.status === "Confirmed"),
  );
  const row = (p, q, status) => {
    const request = p.type === "request";
    const subtitle = [p.seller];
    let detail = "";
    if (status === "Open") {
      subtitle.push(request ? "Looking for" : "Selling");
      if (p.expires) subtitle.push((request ? "Needed by " : "Expires ") + date(p.expires));
      const amounts = listingAmounts(p);
      if (amounts.length)
        detail = `<span class="listing-amounts">${amounts.map(([label, value]) => `<span><small>${esc(label)}</small><span>${esc(value)}</span></span>`).join("")}</span>`;
    } else {
      detail = status === "Sold" ? soldBadge : `<span class="past-badge">${esc(status)}</span>`;
    }
    return `<div class="row listing-row"><span class="listing-copy"><a class="listing-open" href="${esc(hash("post/" + p._id, q))}" aria-haspopup="dialog"><strong>${esc(p.title)}</strong></a><span class="listing-meta"><small>${esc(subtitle.join(" · "))}</small>${tagLinks(p, q)}</span></span>${detail}</div>`;
  };
  const back = (path, q, label) => link(path, q, label, "back");
  const person = (id) => data.people.find((p) => p.id === id);
  const post = (id) => data.posts.find((p) => p._id === id);
  function state(p) {
    return p.state === "Open" && p.expires && p.expires < today() ? "Expired" : p.state;
  }
  function isMyListing(p) {
    return (
      p.person === data.me.id ||
      p.creator === data.me.id ||
      p.replies.some((reply) => reply.person === data.me.id)
    );
  }
  function boardRows(q) {
    const words = (q.q || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
    const mine = q.scope === "mine",
      past = q.scope === "past";
    // Keep the server's newest-first order within each group.
    const open = [], sold = [], closed = [];
    for (const p of data.posts) {
      if ((q.type && p.type !== q.type) || (mine && !isMyListing(p))) continue;
      if (q.tag && !p.tags?.some(name => tagKey(name) === q.tag)) continue;
      const status = state(p);
      if (past && status === "Open") continue;
      if (q.scope === "open" && status !== "Open") continue;
      if (words.length) {
        const text = [p.title, p.terms, p.details, p.seller, p.expires, p.value, p.askingPrice, p.maxBudget, status, ...(p.tags || [])]
          .join(" ").toLowerCase();
        if (!words.every((word) => text.includes(word))) continue;
      }
      const group = status === "Open" ? open : status === "Sold" ? sold : closed;
      group.push(row(p, q, status));
    }
    const matches = open.concat(sold, closed);
    const html =
      matches.join("") ||
      summary(
        words.length || q.type || q.tag
          ? "No listings match these filters."
          : mine
            ? "You haven’t posted or replied to a listing yet."
            : past
              ? "No past listings yet."
              : q.scope === "open" ? "No open listings yet." : "No listings yet.",
      );
    const count = matches.length;
    const label = `${count} ${q.scope === "open" ? "open " : ""}${count === 1 ? "listing" : "listings"}`;
    return { label, html };
  }
  function board(q) {
    const mine = q.scope === "mine",
      past = q.scope === "past";
    const clear = { ...q, q: "", type: "", tag: "" };
    const tags = tagChoices();
    if (q.tag && !tags.has(q.tag)) tags.set(q.tag, q.tag);
    const results = boardRows(q);
    const openOnly = q.scope === "open";
    const scopeUrl = (filters) =>
      hash("board", { ...filters, closed: "", scope: openOnly ? "" : "open" });
    main.innerHTML =
      (mine
        ? h("My posts & replies", "Listings you’ve posted or replied to, including past listings.")
        : past
          ? h("Past listings", "Sold, closed, and expired listings.")
          : '<h1 class="board-title">Exchange board</h1>') +
      `<section class="board-results" aria-label="Listings"><div class="toolbar board-filters" role="search" aria-label="Filter listings">
        <div><label for="search">Search</label><input id="search" type="search" placeholder="Search listings and tags" maxlength="120" value="${esc(q.q)}"></div>
        <div><label for="listing-type" id="listing-type-label">Listing type</label><select id="listing-type" aria-labelledby="listing-type-label">
          ${[
            ["", "All listings"],
            ["offer", "Selling"],
            ["request", "Looking for"],
          ]
            .map(
              ([value, label]) =>
                `<option value="${value}"${(q.type || "") === value ? " selected" : ""}>${label}</option>`,
            )
            .join("")}
        </select></div>
        <div><label for="listing-tag" id="listing-tag-label">Tag</label><select id="listing-tag" aria-labelledby="listing-tag-label">
          <option value="">All tags</option>
          ${[...tags].map(([id, name]) => `<option value="${esc(id)}"${id === q.tag ? " selected" : ""}>${esc(name)}</option>`).join("")}
        </select></div>
      </div><div class="board-tools">
        <div><span id="listing-count" role="status">${results.label}</span>
          ${!mine && !past ? `<a id="listing-scope" href="${esc(scopeUrl(q))}">${openOnly ? "Show all" : "Open only"}</a>` : ""}
          <a id="clear-listings" href="${esc(hash("board", clear))}"${q.q || q.type || q.tag ? "" : " hidden"}>Clear filters</a></div>
        ${!mine && !past ? link("edit/post", { tag: q.tag }, "New listing", "new-listing") : ""}
      </div><div id="list">${results.html}</div></section>` +
      (mine
        ? ""
        : `<div class="board-footer">${past
            ? link("board", {}, "Back to all listings", "back")
            : link("edit/notifications", {}, "Email notifications", "back") +
              link("board", { scope: "past" }, "Past listings", "back")}</div>`);
    const type = $("listing-type"), tag = $("listing-tag");
    const typePicker = picker(type), tagPicker = picker(tag);
    let searching = false;
    function applyFilters(replace) {
      const next = { ...q, q: $("search").value, type: type.value, tag: tag.value };
      const destination = hash("board", next);
      if (destination !== location.hash) {
        history[replace ? "replaceState" : "pushState"](null, "", destination);
      }
      const results = boardRows(next);
      $("list").innerHTML = results.html;
      $("listing-count").textContent = results.label;
      if ($("listing-scope")) $("listing-scope").href = scopeUrl(next);
      const create = main.querySelector(".new-listing");
      if (create) create.href = hash("edit/post", { tag: next.tag });
      $("clear-listings").hidden = !next.q && !next.type && !next.tag;
    }
    $("search").oninput = () => {
      applyFilters(searching);
      searching = true;
    };
    $("search").onblur = () => {
      searching = false;
    };
    type.onchange = tag.onchange = () => applyFilters(false);
    $("clear-listings").onclick = (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      $("search").value = type.value = tag.value = "";
      typePicker.sync();
      tagPicker.sync();
      applyFilters(false);
      $("search").focus();
    };
  }
  function directory(q) {
    if (!data.me.admin) return unavailable();
    const showRevoked = q.revoked === "1";
    const currentPeople = data.people.filter((p) => p.state !== "blocked");
    const revokedCount = data.people.length - currentPeople.length;
    const visiblePeople = showRevoked ? data.people : currentPeople;
    const statuses = new Map([
      ["active", "Active"],
      ["invited", "Invited"],
      ["guest", "Guest"],
      ["blocked", "Revoked"],
    ]);
    const stats = [
      ["Active members", data.people.filter((p) => p.state === "active").length],
      ["Pending invites", data.people.filter((p) => p.state === "invited").length],
      ["Open listings", data.posts.filter((p) => state(p) === "Open").length],
      ["Total listings", data.posts.length],
    ];
    main.innerHTML =
      h("Tradeington City members", "Managed by John Ta") +
      `<section class="member-stats" aria-label="Tradeington City overview">${facts(stats)}</section>` +
      `<div class="actions">${link("edit/invite", {}, "Invite a friend", "button primary")}</div>` +
      `<section class="member-list" aria-label="Member directory">${visiblePeople.map((p) => {
        const status = statuses.get(p.state);
        const details = [p.label, p.email].filter(Boolean).join(" · ");
        return `<div class="row">
          <div class="member-identity">
            <div class="member-name"><strong>${esc(p.name)}</strong><span class="member-status" data-state="${status ? esc(p.state) : ""}">${status || "Unknown"}</span></div>
            ${details ? `<small>${esc(details)}</small>` : ""}
          </div>
          <div class="links">
            ${p.state === "guest" ? edit("invite", { person: p.id }, "Invite this guest") : ""}
            ${p.state === "invited" && p.inviteEmailSent ? "<small>Email sent</small>" : p.state === "invited" && data.inviteEmailReady ? edit("emailInvite", { person: p.id }, "Send invite email") : ""}
            ${edit("label", { person: p.id }, "Edit label")}
            ${p.id !== data.me.id && ["invited", "active"].includes(p.state) ? edit("revoke", { person: p.id }, "Revoke") : ""}
          </div>
        </div>`;
      }).join("")}</section>` +
      (revokedCount
        ? `<div class="actions">${link("members", showRevoked ? {} : { revoked: "1" }, showRevoked ? "Hide revoked" : `Show revoked (${revokedCount})`)}</div>`
        : "");
  }
  function modal(title, body, parent) {
    dialogParent = parent;
    opened = location.hash;
    dialog.innerHTML =
      `<div class="dialog-heading"><h2 id="detail-title">${esc(title)}</h2><button type="button" id="dismiss" aria-label="Close">×</button></div>` +
      body;
    if (!dialog.open) dialog.showModal();
    $("dismiss").onclick = closeModal;
    $("dismiss").focus();
  }
  function closeModal() {
    if (history.state?.popup === opened) history.back();
    else {
      history.replaceState(null, "", dialogParent);
      draw();
    }
  }
  function listing(p, q) {
    const mayReply = state(p) === "Open" && p.person !== data.me.id;
    const sold = p.state === "Sold";
    const notes = sold ? "" : listingNotes(p);
    const actionQuery = { ...q, post: p._id };
    const receipt = currentReceipt(p._id);
    const actions = [
      receipt ? link("receipt/" + receipt._id, {}, "View private receipt", "button") : "",
      sold && !receipt && p.person === data.me.id ? edit("receipt", actionQuery, "Record transaction") : "",
      mayReply ? edit("reply", actionQuery, p.type === "offer" ? "Make an offer / reply" : "Reply to request") : "",
      canMarkSold(p) ? edit("sold", actionQuery, "Mark as sold") : "",
      p.managed ? edit("editPost", actionQuery, "Edit listing") : "",
      p.managed && state(p) === "Open" ? edit("close", actionQuery, "Close listing") : "",
    ].join("");
    modal(
      p.title,
      `<p>${esc(p.type === "offer" ? "Offered by" : "Requested by")} <strong>${esc(p.seller)}</strong>${p.sample ? " · Sample listing" : ""}</p>${tagLinks(p, q)}${sold ? soldBadge : facts(
        [
          ...listingAmounts(p),
          ["Availability", state(p)],
          ["Deadline", p.expires ? date(p.expires) : "Unspecified"],
          ["Contact", p.contact],
        ],
      )}${notes ? `<section class="listing-notes"><h3>Notes</h3><p class="detail-text">${esc(notes)}</p></section>` : ""}
      ${actions ? `<div class="actions">${actions}</div>` : ""}
      ${p.replies.length ? "<h3>Private replies</h3>" : ""}${p.replies.map((r) => `<p class="detail-text"><strong>${esc(r.name)}</strong> · ${esc(r.message)}</p>`).join("")}`,
      hash("board", q),
    );
  }
  function receiptStatus(r) {
    if (r.status === "Pending") return r.buyer === data.me.id ? "Review purchase" : "Awaiting buyer";
    return r.status === "Confirmed" ? "Confirmed by both" : r.status;
  }
  function receiptLog() {
    main.innerHTML = h("My receipts", "Each receipt is shared between the buyer and seller.") +
      (receipts().map((r) => {
        const party = r.seller === data.me.id ? "Sold to " + r.buyerName : "Bought from " + r.sellerName;
        return `<a class="row receipt-row" href="${esc(hash("receipt/" + r._id))}">
          <span><strong>${esc(r.title)}</strong><small>${esc(party)} · ${date(r.date)}</small></span>
          <span><strong>${esc(r.amount)}</strong><small>${esc(receiptStatus(r))}</small></span>
        </a>`;
      }).join("") || summary("After marking an offer sold, open it and choose Record transaction.")) +
      back("board", { scope: "past" }, "Past listings");
  }
  function receiptDetail(id) {
    const r = receipts().find((item) => item._id === id);
    if (!r) return unavailable();
    const seller = r.seller === data.me.id;
    const timestamp = (time) => new Date(time).toLocaleString("en-US", {
      dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles",
    }) + " PT";
    const decisions = seller
      ? [["Withdrawn", "Withdraw receipt"]]
      : [["Confirmed", "Confirm purchase"], ["Declined", "Decline"]];
    const pending = r.status === "Pending";
    const status = pending ? "Awaiting buyer confirmation" : receiptStatus(r);
    main.innerHTML = back("receipts", {}, "My receipts") + h("Private receipt") +
      `<section class="panel receipt-detail">
        <h2>${esc(r.title)}</h2>
        ${facts([["Seller", r.sellerName], ["Buyer", r.buyerName], ["Amount paid", r.amount], ["Sale date", date(r.date)]])}
        ${r.note ? `<h3>Note or reference</h3><p class="detail-text">${esc(r.note)}</p>` : ""}
        ${r.hasProof ? '<div id="receipt-image" aria-live="polite">Loading attachment…</div>' : ""}
        <h3>${esc(status)}</h3>
        <p>Recorded by ${esc(r.sellerName)} · ${timestamp(r._creationTime)}</p>
        ${r.resolvedAt ? `<p>${esc(r.status)} by ${esc(r.status === "Withdrawn" ? r.sellerName : r.buyerName)} · ${timestamp(r.resolvedAt)}</p>` : ""}
        ${pending ? `<p class="muted">${seller ? "To correct the details, withdraw this receipt and record a new one." : "Confirm only if you received the item and the details are correct. Your response is final."}</p>
          <div class="actions">${decisions.map(([status, label]) => `<button data-decision="${status}" class="${status === "Confirmed" ? "primary" : ""}">${label}</button>`).join("")}</div>
          <p class="error" role="alert"></p>` : ""}
        ${seller && !currentReceipt(r.post) ? edit("receipt", { post: r.post }, "Record a new transaction") : ""}
      </section>` + back("post/" + r.post, { scope: "past" }, "View sold listing");
    if (r.hasProof) loadReceiptImage($("receipt-image"), id);
    const buttons = main.querySelectorAll("[data-decision]");
    for (const button of buttons) {
      const key = crypto.randomUUID();
      button.onclick = async () => {
        const gen = serial;
        for (const b of buttons) b.disabled = true;
        const error = main.querySelector('[role="alert"]');
        error.textContent = "";
        let saved = false;
        try {
          await rpc(session, "mutation", "save", {
            op: "resolveReceipt", key, data: { receipt: id, status: button.dataset.decision },
          });
          saved = true;
          if (gen !== serial) return;
          const next = await rpc(session, "query", "board", {});
          if (gen !== serial) return;
          data = next;
          if (button.isConnected) draw();
        } catch (e) {
          error.textContent = saved ? "Response saved. Refresh to see the receipt." : e.message;
          if (!saved) for (const b of buttons) b.disabled = false;
        }
      };
    }
  }
  async function loadReceiptImage(container, receipt) {
    try {
      const image = new Image();
      image.alt = "Transaction attachment";
      image.src = await rpc(session, "query", "receiptImage", { receipt });
      await image.decode();
      container.replaceChildren(image);
    } catch {
      const retry = document.createElement("button");
      retry.textContent = "Retry attachment";
      retry.onclick = () => loadReceiptImage(container, receipt);
      container.replaceChildren("Couldn’t load the attachment. ", retry);
    }
  }
  function unavailable() {
    main.innerHTML =
      h("Unavailable", "This item is unavailable to your account.") +
      back("board", {}, "Return to the board");
  }
  function draw() {
    if (!data) return;
    clearPickers();
    let { view, id, q } = route();
    const pastEditor =
      view === "edit" &&
      ([
        "plan",
        "seatRequest",
        "seatInvite",
        "approve",
        "accept",
        "decline",
        "end",
        "period",
        "entry",
      ].includes(id) ||
        (id === "post" && q.plan));
    if (view === "activity" || ["plans", "plan", "statement"].includes(view) || pastEditor) {
      q = view === "activity" ? { ...q, scope: "mine" } : {};
      view = "board";
      id = undefined;
      history.replaceState(null, "", hash(view, q));
    }
    const previous = dialog.open,
      oldTarget = originControl;
    if (dialog.open) {
      dialog.close();
      opened = "";
    }
    const pending = receipts().filter((r) => r.buyer === data.me.id && r.status === "Pending").length;
    const currentNav =
      view === "board" || view === "post"
        ? q.scope === "mine"
          ? "board?scope=mine"
          : "board"
        : view === "receipt" ? "receipts" : [view, id].filter(Boolean).join("/");
    $("nav").innerHTML = [
      ["board", "Board"],
      ["board?scope=mine", "My posts & replies"],
      ["receipts", pending ? `My receipts (${pending})` : "My receipts"],
      ...(data.me.admin ? [["members", "Members"]] : []),
    ]
      .map(
        ([to, name]) =>
          `<a href="#${to}"${to === currentNav ? ' aria-current="page"' : ""}>${esc(name)}</a>`,
      )
      .join("");
    $("nav").hidden = false;
    $("viewer").innerHTML = link("edit/profile", {}, data.me.name);
    if (view === "board" || view === "post") {
      board(q);
      if (view === "post") {
        const p = post(id);
        if (p) listing(p, q);
        else unavailable();
      }
    } else if (view === "members") directory(q);
    else if (view === "receipts") receiptLog();
    else if (view === "receipt") receiptDetail(id);
    else if (view === "edit") editor(id, q);
    else unavailable();
    if (notice) {
      const el = document.createElement("p");
      el.className = "notice";
      el.setAttribute("role", "status");
      el.textContent = notice;
      main.prepend(el);
      notice = "";
    }
    document.title =
      (dialog.open
        ? $("detail-title").textContent
        : main.querySelector("h1")?.textContent || "Board") + " · Tradeington City";
    if (previous && !dialog.open && oldTarget) {
      const a = [...main.querySelectorAll("a")].find((x) => x.hash === oldTarget);
      (a || main).focus({ preventScroll: true });
      originControl = null;
    }
  }

  async function receiptPhoto(file) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 12000000)
      throw Error("Choose a PNG, JPEG or WebP image under 12 MB.");
    const source = new Image();
    const url = URL.createObjectURL(file);
    try {
      source.src = url;
      await source.decode();
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      for (const size of [2200, 1600, 1200, 900]) {
        const scale = Math.min(1, size / Math.max(source.naturalWidth, source.naturalHeight));
        canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        const image = canvas.toDataURL("image/jpeg", 0.88);
        if (image.length <= 800000) return image;
      }
    } catch {
      throw Error("Couldn’t read the image. Try a different screenshot.");
    } finally {
      URL.revokeObjectURL(url);
    }
    throw Error("Choose a smaller image.");
  }

  function notificationFields(prefs) {
    const choice = (name, value, title, detail) => {
      const radio = name === "deals";
      const checked = radio ? prefs.deals === value : prefs[name];
      return `<label>
        <input type="${radio ? "radio" : "checkbox"}" name="${name}" value="${value}"${checked ? " checked" : ""}>
        <span>${title}<small>${detail}</small></span>
      </label>`;
    };
    return `<fieldset class="email-options">
      <legend>New offers and requests</legend>
      ${data.me.emailConfigured !== false && data.me.dealEmailReady === false ? "<small>You can save a choice now. Deal emails will start once the mailing list is live.</small>" : ""}
      ${data.me.dealSync === "failed" ? '<p class="error" role="alert">Your choice was saved, but the mailing list didn’t update. Save again to retry.</p>' : ""}
      ${choice("deals", "instant", "Instant", "An email each time a friend posts a listing.")}
      ${choice("deals", "weekly", "Weekly roundup", "Sundays at 6 pm Pacific when there are new listings or sales.")}
      ${choice("deals", "off", "Off", "No emails about new listings.")}
    </fieldset>
    <fieldset class="email-options">
      <legend>Your activity</legend>
      ${choice("replies", "on", "Private replies", "When someone replies to your listing.")}
      ${choice("transactions", "on", "Transaction updates", "When the other person shares, confirms, declines or withdraws a receipt.")}
      ${choice("expirations", "on", "Expiration reminders", "Two days before your listing expires.")}
    </fieldset>`;
  }

  function tagEditor(form, selected) {
    const choices = tagChoices();
    const select = $("add-tag"), box = $("tag-options"), status = $("tag-status");
    const picked = new Map(selected.map(name => [tagKey(name), name]));
    const topics = data.tagOptions || [];
    function render() {
      const full = picked.size >= 4;
      const available = new Set([...topics, ...picked.values()]);
      box.innerHTML = [...available].map(name => {
        const key = tagKey(name), checked = picked.has(key);
        return `<label class="tag-choice" data-tag="${esc(key)}"><input type="checkbox" name="tags" value="${esc(name)}"${checked ? " checked" : full ? " disabled" : ""}><span>${esc(name)}</span></label>`;
      }).join("");
      select.replaceChildren(new Option("Add a tag…", ""));
      for (const [id, name] of choices) {
        if (!picked.has(id)) select.add(new Option(name, name));
      }
      select.disabled = full;
      control.sync();
      status.textContent = full ? "Four tags selected. Remove one to add another." : "";
    }
    function add(raw) {
      const label = raw.normalize("NFKC").trim().replace(/\s+/g, " ");
      if (label.length > 24 || !/^[\p{L}\p{N}][\p{L}\p{N} &’'.+-]*$/u.test(label)) {
        status.textContent = "Use a short tag with letters or numbers, up to 24 characters.";
        return;
      }
      const id = tagKey(label);
      picked.set(id, choices.get(id) || label);
      render();
      box.querySelectorAll("input:checked").forEach(input => {
        if (tagKey(input.value) === id) input.focus({ preventScroll: true });
      });
      form.dispatchEvent(new Event("input"));
    }
    const control = picker(select, { onCreate: add, customMaxLength: 24 });
    select.onchange = () => { if (select.value) add(select.value); };
    box.onchange = ({ target }) => {
      const id = tagKey(target.value);
      if (target.checked) picked.set(id, target.value);
      else picked.delete(id);
      render();
      const focus = [...box.querySelectorAll("input")].find(el => tagKey(el.value) === id);
      (focus || $("add-tag-trigger")).focus({ preventScroll: true });
    };
    render();
  }
  function editor(op, q) {
    const listing = q.post ? post(q.post) : null,
      guest = person(q.person);
    const editingPost = op === "editPost";
    const listingAction = editingPost || ["reply", "close", "sold", "receipt"].includes(op);
    const fixed = {},
      fields = [];
    let title = "",
      hint = "",
      parent = "#board",
      target = (result) => "#board",
      cta = "Save";
    const field = (name, label, type = "text", value = "", required = true, options = []) =>
      fields.push({ name, label, type, value, required, options });
    if (listingAction) {
      if (!listing) return unavailable();
      const { post: listingId, ...boardQuery } = q;
      parent = hash("post/" + listingId, boardQuery);
      target = () => parent;
      fixed.post = listing._id;
    }
    if (op === "post" || editingPost) {
      if (editingPost && !listing.managed) return unavailable();
      const existing = editingPost ? listing : {};
      const offer = (editingPost ? existing.type : q.type) !== "request";
      if (!editingPost) {
        fixed.type = offer ? "offer" : "request";
        parent = hash("board", { tag: q.tag });
      }
      title = editingPost ? "Edit listing" : "New listing";
      cta = editingPost ? "Save changes" : "Post listing";
      if (data.me.admin && !editingPost)
        field(
          "person",
          "Listed for",
          "select",
          data.me.id,
          true,
          data.people.map((m) => [m.id, m.name + (m.state === "guest" ? " · guest" : "")]),
        );
      field(
        "title",
        editingPost ? "Title" : offer ? "What are you selling?" : "What are you looking for?",
        "text",
        existing.title,
      );
      const initial = tagChoices().get(q.tag);
      field("tags", "Tags", "tags", editingPost ? existing.tags || [] : initial ? [initial] : [], false);
      if (offer) {
        field("value", "Value", "amount", existing.value, false);
        field("askingPrice", "Asking price", "amount", existing.askingPrice, false);
      } else field("maxBudget", "Max budget", "amount", existing.maxBudget, false);
      field("expires", offer ? "Expiration date" : "Needed by", "date", existing.expires, false);
      field("details", "Notes", "textarea", listingNotes(existing), false);
    } else if (op === "invite" || op === "guest") {
      if (!data.me.admin || (q.person && (!guest || guest.state !== "guest"))) return unavailable();
      title = op === "guest" ? "Add a guest seller" : "Invite a friend";
      cta =
        op === "guest"
          ? "Add guest"
          : data.inviteEmailReady
            ? "Send invitation"
            : "Authorize invitation";
      hint =
        op === "guest"
          ? "John handles inquiries for this seller until they join."
          : q.person
            ? "Invite this guest with the email they use to sign in. Their listings and replies will follow their account."
            : data.inviteEmailReady
              ? "Your friend will get an email with the Tradeington City link. They can sign in or create an account with this email address."
              : "Authorize your friend’s email, then send them the Tradeington City link. They can sign in or create an account with that same email.";
      if (q.person) fixed.person = q.person;
      field("name", "Display name", "text", guest?.name || "");
      field("label", "Your private label", "text", guest?.label || "", false);
      if (op === "invite") field("email", "Invited email", "email");
      parent = "#members";
      target = () => parent;
    } else if (op === "emailInvite") {
      if (
        !data.me.admin ||
        !data.inviteEmailReady ||
        guest?.state !== "invited" ||
        guest.inviteEmailSent
      )
        return unavailable();
      title = "Send invite email";
      hint = "Send the Tradeington City link to " + guest.email + ".";
      cta = "Send invite email";
      parent = "#members";
      target = () => parent;
    } else if (op === "revoke" || op === "label") {
      if (!data.me.admin || !guest) return unavailable();
      fixed.person = q.person;
      title = op === "revoke" ? "Revoke Exchange access" : "Edit private label";
      hint = guest.name;
      parent = "#members";
      target = () => parent;
      if (op === "label") field("label", "Your private label", "text", guest.label || "", false);
      else {
        hint += " will lose access. Their listings and replies stay on the board.";
        cta = "Revoke access";
      }
    } else if (op === "profile") {
      title = "Your display name";
      field("name", "Name shown to friends", "text", data.me.name);
    } else if (op === "notifications") {
      title = "Email notifications";
      cta = "Save preferences";
      if (data.me.emailConfigured === false)
        hint = "Email delivery is awaiting setup. You can save your preferences now.";
      target = () => "#edit/notifications";
    } else if (op === "receipt") {
      if (listing.person !== data.me.id || listing.type !== "offer" || listing.state !== "Sold")
        return unavailable();
      const existing = currentReceipt(listing._id);
      if (existing) {
        history.replaceState(null, "", hash("receipt/" + existing._id));
        return draw();
      }
      title = "Record transaction";
      hint = `“${listing.title}” · Only you and the selected buyer can see this receipt. The buyer can confirm it in My receipts.`;
      cta = "Share receipt with buyer";
      target = (id) => hash("receipt/" + id);
      const buyers = data.people.filter((p) => p.id !== data.me.id && (!p.state || p.state === "active"));
      field("buyer", "Buyer", "select", "", true, buyers.map((p) => [p.id, p.name]));
      field("amount", "Amount paid (USD)", "amount");
      field("date", "Sale date", "date", today());
      field("note", "Note or payment reference", "textarea", "", false);
    } else if (op === "sold") {
      if (listing.managed && listing.state === "Sold") {
        history.replaceState(null, "", parent);
        return draw();
      }
      if (!canMarkSold(listing)) return unavailable();
      title = "Mark as sold";
      hint = `“${listing.title}” will appear as Sold on the board. Members will see the title and seller. You can add a private receipt afterward.`;
      cta = "Mark as sold";
    } else if (op === "reply" || op === "close") {
      if (
        state(listing) !== "Open" ||
        (op === "close" && !listing.managed) ||
        (op === "reply" && listing.person === data.me.id)
      )
        return unavailable();
      title = op === "close" ? "Close listing" : "Reply to " + listing.contact;
      hint = listing.title;
      cta = op === "close" ? "Close listing" : "Send private reply";
      if (op === "reply") field("message", "Your offer or message", "textarea");
    } else return unavailable();
    const draftUrl = listingAction ? hash("edit/" + op, { post: q.post }) : location.hash;
    const key = "exchange:draft:" + data.me.id + ":" + draftUrl;
    let draft = mem.get(key);
    if (!draft) {
      try {
        draft = JSON.parse(sessionStorage.getItem(key));
      } catch {}
    }
    if (!draft) draft = { key: crypto.randomUUID(), values: {} };
    if (op === "post" || editingPost) {
      // Earlier drafts stored general terms in a separate field.
      for (const values of [draft.values, draft.original]) {
        if (!values || !Object.hasOwn(values, "terms")) continue;
        values.details = listingNotes(values);
        delete values.terms;
      }
    }
    if (editingPost) {
      // Fill fields missing from an older draft without changing its original values.
      draft.original = {
        ...Object.fromEntries(fields.map(({ name, value }) => [name, value])),
        ...draft.original,
      };
    }
    mem.set(key, draft);
    const savedPrefs = op === "notifications" && {
      deals: "off", replies: true, transactions: true, expirations: true,
      ...data.me.notifications,
    };
    const inputs = savedPrefs ? notificationFields({ ...savedPrefs, ...draft.values }) : fields
      .map((f) => {
        const value = draft.values[f.name] ?? f.value,
          name = esc(f.name),
          attrs = `id="f-${name}" name="${name}" ${f.required ? "required" : ""}`;
        let input;
        if (f.type === "tags")
          return `<fieldset class="tag-editor"><legend>Tags <small>(optional, up to 4)</small></legend>
            <div id="tag-options"></div>
            <label for="add-tag" id="add-tag-label">Find or create a tag</label>
            <select id="add-tag" aria-labelledby="add-tag-label"></select>
            <small id="tag-status" role="status"></small>
          </fieldset>`;
        if (f.type === "select")
          input = `<select ${attrs} aria-label="${esc(f.label)}" aria-labelledby="label-${name}"><option value="">Choose…</option>${f.options.map(([v, l]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
        else if (f.type === "textarea")
          input = `<textarea ${attrs} maxlength="${f.name === "details" ? 1200 : 1000}">${esc(value)}</textarea>`;
        else if (f.type === "amount")
          input = `<input ${attrs} type="text" maxlength="32" placeholder="${f.name === "amount" ? "$50.00" : f.name === "maxBudget" ? "$200" : "$50 or up to $50"}" value="${esc(value)}">`;
        else
          input = `<input ${attrs} type="${f.type}" ${f.name === "expires" && !editingPost ? 'min="' + today() + '"' : ""} ${f.name === "date" ? 'max="' + today() + '"' : ""} value="${esc(value)}">`;
        return `<div><label id="label-${name}" for="f-${name}">${esc(f.label)}${f.required ? "" : " <small>(optional)</small>"}</label>${input}</div>`;
      })
      .join("");
    main.innerHTML =
      `<a class="back" href="${esc(parent)}">${savedPrefs ? "Back to board" : "Back"}</a>` +
      h(title) +
      (op === "post"
        ? `<nav class="listing-types" aria-label="Choose listing type">${[
            ["offer", "Selling"],
            ["request", "Looking for"],
          ]
            .map(
              ([type, label]) =>
                `<a class="button" href="${esc(hash("edit/post", { type: type === "request" ? type : "", tag: q.tag }))}"${type === fixed.type ? ' aria-current="page"' : ""}>${label}</a>`,
            )
            .join("")}</nav>`
        : "") +
      `<form id="editor" class="panel">${hint ? `<p>${esc(hint)}</p>` : ""}${inputs}<p class="form-error error" role="alert"></p><div class="actions"><button class="primary" type="submit">${esc(cta)}</button></div></form>` +
      (op === "profile" ? link("edit/notifications", {}, "Email notifications", "back") : "");
    const form = $("editor");
    form.querySelectorAll("select:not(#add-tag)").forEach(el => picker(el));
    if ($("add-tag")) tagEditor(form, draft.values.tags ?? fields.find(f => f.name === "tags").value);
    const collect = () => {
      const values = new FormData(form);
      if (op === "notifications") return {
        deals: values.get("deals"),
        replies: values.has("replies"),
        transactions: values.has("transactions"),
        expirations: values.has("expirations"),
      };
      const result = Object.fromEntries(values);
      if (form.querySelector(".tag-editor")) result.tags = values.getAll("tags");
      return result;
    };
    if (savedPrefs) {
      const status = document.createElement("small");
      status.setAttribute("role", "status");
      form.querySelector(".actions").append(status);
      const showChanges = () => {
        const changed = Object.entries(collect()).some(([name, value]) => value !== savedPrefs[name]);
        status.textContent = changed ? "Unsaved changes" : notice;
      };
      showChanges();
      notice = "";
      form.addEventListener("change", showChanges);
      // The link can be far down the board. Start the settings view at its heading.
      if (main.getBoundingClientRect().top < 0) main.scrollIntoView();
    }
    const keep = () => {
      draft.values = collect();
      try {
        sessionStorage.setItem(key, JSON.stringify(draft));
      } catch {
        form.querySelector(".form-error").textContent =
          "Draft recovery is unavailable in this tab. Keep it open while saving.";
      }
    };
    form.addEventListener("input", keep);
    form.addEventListener("change", keep);
    if (op === "receipt") {
      const status = form.querySelector(".form-error");
      status.insertAdjacentHTML("beforebegin", `
        <label for="proof">Payment screenshot <small>(optional)</small></label>
        <small>Hide sensitive details before sharing. A compressed copy will be saved.</small>
        <input id="proof" type="file" accept="image/jpeg,image/png,image/webp">
        <div id="proof-preview"></div>`);
      const file = $("proof");
      const submit = form.querySelector('[type="submit"]');
      const showProof = () => {
        const preview = $("proof-preview");
        preview.replaceChildren();
        if (!draft.image) return;
        const photo = new Image();
        photo.alt = "Screenshot to share with buyer";
        photo.src = draft.image;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Remove screenshot";
        remove.onclick = () => {
          delete draft.image;
          file.value = "";
          keep();
          showProof();
        };
        preview.append(photo, remove);
      };
      showProof();
      file.onchange = async () => {
        if (!file.files.length) return;
        file.disabled = submit.disabled = true;
        status.textContent = "";
        try {
          const image = await receiptPhoto(file.files[0]);
          if (!form.isConnected) return;
          draft.image = image;
          keep();
          showProof();
        } catch (error) {
          file.value = "";
          status.textContent = error.message;
        } finally {
          file.disabled = submit.disabled = false;
        }
      };
      form.addEventListener("invalid", (event) => {
        if (event.target === $("f-buyer")) {
          event.preventDefault();
          status.textContent = "Choose the buyer before sharing the receipt.";
          $("f-buyer-trigger").focus();
        }
      }, true);
    }
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (form.dataset.busy || form.querySelector('button[type="submit"]').disabled) return;
      form.querySelector(".form-error").textContent = "";
      keep();
      form.dataset.busy = "yes";
      const gen = serial,
        s = session;
      const button = form.querySelector("button[type=submit]");
      button.disabled = true;
      button.textContent = "Saving…";
      form.querySelectorAll(".email-options, .tag-editor").forEach((group) => group.disabled = true);
      let saved = false;
      try {
        const values = editingPost
          ? Object.fromEntries(
              Object.entries(draft.values).filter(
                ([field, value]) => field === "tags"
                  ? JSON.stringify([...value].sort()) !== JSON.stringify([...draft.original.tags].sort())
                  : value !== draft.original[field],
              ),
            )
          : draft.values;
        if (editingPost && listing.terms && Object.hasOwn(values, "details")) values.terms = "";
        if (op === "receipt") values.image = draft.image || "";
        const result =
          op === "emailInvite"
            ? await rpc(s, "action", "sendInviteEmail", { person: guest.id })
            : await rpc(s, "mutation", "save", {
                op,
                key: draft.key,
                data: { ...values, ...fixed },
              });
        if (gen !== serial) return;
        saved = true;
        mem.delete(key);
        try {
          sessionStorage.removeItem(key);
        } catch {}
        let inviteMessage =
          "Invitation authorized. Share the Tradeington City link with your friend.";
        if (op === "invite" && data.inviteEmailReady) {
          try {
            const status = await rpc(s, "action", "sendInviteEmail", { person: result });
            inviteMessage =
              status === "joined"
                ? "This friend already has Exchange access."
                : "Invitation email sent.";
          } catch {
            inviteMessage =
              "Access saved. The invitation email couldn’t be sent. You can retry from Members.";
          }
          if (gen !== serial) return;
        }
        const refreshed = await rpc(s, "query", "board", {});
        if (gen !== serial) return;
        data = refreshed;
        if (!form.isConnected) return;
        notice =
          op === "post"
            ? "Posted to the board."
            : op === "invite"
              ? inviteMessage
              : op === "emailInvite"
                ? result === "joined"
                  ? "This friend already has Exchange access."
                  : "Invitation email sent."
                : editingPost
                  ? "Listing updated."
                  : op === "notifications" ? "Email preferences saved." : "Saved.";
        const dest = target(result);
        if (dest === location.hash) draw();
        else location.hash = dest;
      } catch (err) {
        if (gen === serial && form.isConnected) {
          form.querySelector(".form-error").textContent = saved
            ? "Saved. Refresh to load the updated view."
            : err.message;
        }
      } finally {
        if (!saved) {
          delete form.dataset.busy;
          button.disabled = false;
          button.textContent = cta;
          form.querySelectorAll(".email-options, .tag-editor").forEach((group) => group.disabled = false);
        }
      }
    };
  }
  function hasBoardAudience(token) {
    if (!token) return false;
    try {
      const jwt = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      return jwt.aud === "convex" || (Array.isArray(jwt.aud) && jwt.aud.includes("convex"));
    } catch {
      return false;
    }
  }
  async function rpc(s, type, operation, args) {
    let token = await s.getToken().catch(() => null);
    if (!hasBoardAudience(token)) token = await s.getToken({ skipCache: true }).catch(() => null);
    if (!hasBoardAudience(token))
      token = await s.getToken({ template: "convex" }).catch(() => null);
    if (!hasBoardAudience(token))
      throw Error(
        "Couldn’t connect your sign-in to Tradeington City. Try again or sign out and back in.",
      );
    const res = await fetch(API + "/api/" + type, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ path: "exchange:" + operation, format: "json", args }),
      signal: AbortSignal.timeout(20000),
    });
    const json = await res.json();
    if (!res.ok || json.status !== "success")
      throw Error(
        typeof json.errorData === "string"
          ? json.errorData
          : json.errorMessage?.match(/ConvexError: ([^\n]+)/)?.[1] ||
              "Tradeington City could not complete this request. Please retry.",
      );
    return json.value;
  }
  function hasOpenedBoard() {
    try {
      return sessionStorage.getItem(openedBoardKey) === "1";
    } catch {
      return false;
    }
  }
  function rememberBoard(opened) {
    try {
      if (opened) sessionStorage.setItem(openedBoardKey, "1");
      else sessionStorage.removeItem(openedBoardKey);
    } catch {}
  }
  async function openBoard(s, returning) {
    if (returning) {
      try {
        return await rpc(s, "query", "board", {});
      } catch (error) {
        // Another account may have signed in within this tab. Let it claim its invitation.
        if (error.message !== "An invitation from John is required.") throw error;
      }
    }
    await rpc(s, "mutation", "enter", {});
    return rpc(s, "query", "board", {});
  }
  function reset() {
    clearPickers();
    data = null;
    notice = "";
    $("nav").hidden = true;
    $("viewer").textContent = "";
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    main.replaceChildren();
    mem.clear();
  }
  function currentAuthMode() {
    const mode = new URLSearchParams(location.search).get("auth");
    return mode === "sign-in" || mode === "sign-up" ? mode : "";
  }
  function authUrl(mode) {
    return location.pathname + "?auth=" + mode;
  }
  function destination() {
    const current = location.hash;
    // Clerk uses the fragment for its own verification steps on the auth view.
    if (!currentAuthMode()) return current || "#board";
    try {
      const saved = sessionStorage.getItem(authDestinationKey);
      if (saved?.startsWith("#")) return saved;
    } catch {}
    return "#board";
  }
  function showGate(message, signed = false) {
    main.removeAttribute("aria-busy");
    main.innerHTML =
      h(
        "Tradeington City",
        "An invite-only board for friends to share offers and ask for deals or referrals.",
      ) +
      `<section class="panel"><p>${esc(message)}</p><div class="actions">${signed ? "" : `<a class="button primary" data-auth href="${authUrl("sign-in")}">Sign in</a><a class="button" data-auth href="${authUrl("sign-up")}">Create account</a>`}<button id="retry">Try again</button></div></section>`;
    $("retry").onclick = () => location.reload();
    main.querySelectorAll("[data-auth]").forEach((link) => {
      link.onclick = () => {
        try {
          sessionStorage.setItem(authDestinationKey, destination());
        } catch {}
      };
    });
  }
  function usesBoardSignIn() {
    const query = new URLSearchParams(location.search);
    return currentAuthMode() === "sign-in" && query.get("flow") !== "clerk";
  }
  function showEmailSignIn() {
    const clerk = window.Clerk;
    const attempt = clerk.client.signIn;
    const wantsCode = location.hash === "#sign-in-code";
    const enteringCode =
      wantsCode &&
      attempt.status === "needs_first_factor" &&
      attempt.firstFactorVerification?.strategy === "email_code";
    if (wantsCode && !enteringCode) history.replaceState(null, "", authUrl("sign-in"));
    main.innerHTML =
      h(
        enteringCode ? "Enter your sign-in code" : "Sign in to Tradeington City",
        enteringCode ? "Check your email for the code." : "Use the email John invited.",
      ) +
      `<a class="back" href="${esc(location.pathname + destination())}">Back to Tradeington City</a>` +
      `<form id="email-sign-in" class="panel">
        ${enteringCode ? '<label for="sign-in-code">Verification code</label><input id="sign-in-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" required />' : '<label for="sign-in-email">Email address</label><input id="sign-in-email" name="email" type="email" autocomplete="email" required />'}
        <p class="form-error error" role="alert"></p>
        <div class="actions">
          <button class="primary" type="submit">${enteringCode ? "Sign in" : "Send sign-in code"}</button>
          ${enteringCode ? linkToAuth("sign-in", "Use another email or request a new code") : linkToAuth("sign-up", "Create account")}
        </div>
      </form>`;
    const form = $("email-sign-in");
    form.onsubmit = async (event) => {
      event.preventDefault();
      const button = form.querySelector("button");
      if (button.disabled) return;
      button.disabled = true;
      const status = form.querySelector(".form-error");
      status.textContent = "";
      const values = new FormData(form);
      try {
        if (!enteringCode) {
          const started = await clerk.client.signIn.create({
            identifier: values.get("email").trim(),
          });
          if (!form.isConnected) return;
          const factor = started.supportedFirstFactors?.find(
            (item) => item.strategy === "email_code",
          );
          if (!factor) {
            showProviderSignIn();
            return;
          }
          await started.prepareFirstFactor({
            strategy: "email_code",
            emailAddressId: factor.emailAddressId,
          });
          if (form.isConnected) location.hash = "sign-in-code";
          return;
        }

        const result = await attempt.attemptFirstFactor({
          strategy: "email_code",
          code: values.get("code").trim(),
        });
        if (!form.isConnected) return;
        if (result.status !== "complete" || !result.createdSessionId) {
          showProviderSignIn();
          return;
        }
        // Tradeington controls the return after it checks the invitation.
        await clerk.setActive({ session: result.createdSessionId, navigate: async () => {} });
        await onSession(clerk.session);
      } catch (error) {
        if (form.isConnected) {
          const problem = error.errors?.[0];
          status.textContent =
            problem?.code === "form_identifier_not_found"
              ? "This email doesn’t have a site account yet. Choose Create account to get started."
              : problem?.longMessage ||
                problem?.message ||
                "Couldn’t complete sign-in. Please try again.";
        }
      } finally {
        button.disabled = false;
      }
    };
  }
  const linkToAuth = (mode, text) => `<a href="${esc(authUrl(mode))}">${esc(text)}</a>`;
  function showProviderSignIn() {
    history.replaceState(null, "", authUrl("sign-in") + "&flow=clerk");
    showAuth("sign-in");
  }
  function showAuth(mode) {
    main.removeAttribute("aria-busy");
    const signUp = mode === "sign-up",
      returnUrl = location.origin + location.pathname + destination(),
      options = {
        routing: "hash",
        signInUrl: signUp ? authUrl("sign-in") : authUrl("sign-in") + "&flow=clerk",
        signUpUrl: authUrl("sign-up"),
        forceRedirectUrl: returnUrl,
        signUpForceRedirectUrl: returnUrl,
        signInForceRedirectUrl: returnUrl,
      };
    $("brand").href = returnUrl;
    if (usesBoardSignIn()) {
      showEmailSignIn();
      return;
    }
    main.innerHTML =
      h("Tradeington City", "Use the email John invited.") +
      `<a class="back" href="${esc(returnUrl)}">Back to Tradeington City</a>`;
    auth.hidden = false;
    mountedAuth = mode;
    if (signUp) window.Clerk.mountSignUp(auth, options);
    else window.Clerk.mountSignIn(auth, options);
  }
  function hideAuth() {
    if (mountedAuth === "sign-in") window.Clerk.unmountSignIn(auth);
    if (mountedAuth === "sign-up") window.Clerk.unmountSignUp(auth);
    mountedAuth = "";
    auth.hidden = true;
    $("brand").href = location.pathname + "#board";
  }
  async function onSession(s) {
    if (ready && s?.id === session?.id) return;
    ready = true;
    const generation = ++serial;
    const mode = currentAuthMode();
    const nextHash = mode ? destination() : "";
    session = s;
    reset();
    $("account").hidden = !s;
    if (!s) {
      rememberBoard(false);
      if (mode) showAuth(mode);
      else {
        hideAuth();
        showGate("Sign in with the email John invited.");
      }
      return;
    }
    auth.hidden = true;
    main.setAttribute("aria-busy", "true");
    const returning = hasOpenedBoard();
    const slowNotice = setTimeout(
      () => {
        if (generation === serial) main.innerHTML = '<p class="muted">Loading the board…</p>';
      },
      returning ? 3500 : 850,
    );
    try {
      const next = await openBoard(s, returning);
      if (generation !== serial) return;
      // Complete the invitation using this session before leaving the sign-in view.
      if (currentAuthMode()) history.replaceState(null, "", location.pathname + nextHash);
      hideAuth();
      try {
        sessionStorage.removeItem(authDestinationKey);
      } catch {}
      rememberBoard(true);
      data = next;
      draw();
    } catch (e) {
      if (generation === serial) {
        rememberBoard(false);
        hideAuth();
        showGate(e.message, true);
      }
    } finally {
      clearTimeout(slowNotice);
      if (generation === serial) main.removeAttribute("aria-busy");
    }
  }
  async function refresh() {
    if (!session || !data || loading || document.hidden || route().view === "edit" || dialog.open)
      return;
    const gen = serial;
    loading = true;
    try {
      const next = await rpc(session, "query", "board", {});
      if (gen === serial) {
        data = next;
        if (route().view !== "edit" && !dialog.open && document.activeElement?.id !== "search")
          draw();
      }
    } catch (e) {
      if (gen === serial) {
        rememberBoard(false);
        reset();
        showGate(e.message, true);
      }
    } finally {
      loading = false;
    }
  }
  $("account").onclick = async () => {
    const prior = session;
    await onSession(null);
    try {
      await window.Clerk.signOut({ redirectUrl: location.origin + location.pathname });
    } catch {
      await onSession(prior);
    }
  };
  window.addEventListener("hashchange", () => {
    if (!session && usesBoardSignIn() && window.Clerk?.client) showEmailSignIn();
    else draw();
  });
  window.addEventListener("focus", refresh);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && (currentAuthMode() || !session)) location.reload();
  });
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      !a ||
      a.getAttribute("aria-haspopup") !== "dialog" ||
      !(a.getAttribute("href") || "").startsWith("#post/") ||
      dialog.contains(a)
    )
      return;
    const dest = a.hash;
    if (dest === location.hash) return;
    e.preventDefault();
    originControl = dest;
    history.pushState({ popup: dest }, "", dest);
    draw();
  });
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    closeModal();
  });
  let pressed = false;
  function outside(e) {
    const r = dialog.getBoundingClientRect();
    return (
      e.target === dialog &&
      (e.clientX < r.left || e.clientY < r.top || e.clientX >= r.right || e.clientY >= r.bottom)
    );
  }
  dialog.onpointerdown = (e) => {
    pressed = e.isPrimary && outside(e);
  };
  dialog.onpointercancel = () => {
    pressed = false;
  };
  dialog.onclick = (e) => {
    const dismiss = pressed && outside(e);
    pressed = false;
    if (dismiss) closeModal();
  };
  (async () => {
    try {
      const returnUrl = location.origin + location.pathname + destination();
      // The session listener opens this view after the invitation check. A second
      // document navigation from the sign-in widget would interrupt that handoff.
      const navigateFromAuth = (to, { windowNavigate }) => {
        const target = new URL(to, location.href);
        const signedIn = window.Clerk.client?.signedInSessions?.some((s) => s.status === "active");
        if (signedIn && target.href === returnUrl && (currentAuthMode() || location.href === returnUrl)) return;
        return windowNavigate(to);
      };
      await window.SiteAuth.load({
        signInUrl: authUrl("sign-in"),
        signUpUrl: authUrl("sign-up"),
        ...(currentAuthMode() && {
          signInForceRedirectUrl: returnUrl,
          signUpForceRedirectUrl: returnUrl,
          routerPush: navigateFromAuth,
          routerReplace: navigateFromAuth,
        }),
      });
      window.Clerk.addListener(({ session: s }) => onSession(s));
      await onSession(window.Clerk.session);
    } catch {
      showGate("Sign-in could not load. Check your connection and retry.", true);
    }
  })();
})();
