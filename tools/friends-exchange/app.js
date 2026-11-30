(function friendsExchange() {
  "use strict";
  const API = "https://dusty-rooster-363.convex.cloud",
    $ = (id) => document.getElementById(id),
    main = $("content"),
    dialog = $("detail"),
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
    dialogParent = "",
    opened = "",
    ready = false,
    loading = false;
  const mem = new Map();
  const today = () =>
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  const money = (cents) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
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
  const row = (to, q, title, subtitle, right = "") =>
    `<a class="row" href="${esc(hash(to, q))}"${["post/", "statement/"].some((s) => to.startsWith(s)) ? ' aria-haspopup="dialog"' : ""}><span><strong>${esc(title)}</strong><small>${esc(subtitle)}</small></span><span class="right">${esc(right)}</span></a>`;
  const back = (path, q, label) => link(path, q, label, "back");
  const person = (id) => data.people.find((p) => p.id === id);
  const plan = (id) => data.plans.find((p) => p._id === id);
  const post = (id) => data.posts.find((p) => p._id === id);
  const tabs = (path, q, items, key) =>
    `<div class="pills">${items.map(([v, label]) => `<a href="${esc(hash(path, { ...q, [key]: v }))}"${(q[key] || "") === v ? ' aria-current="page"' : ""}>${esc(label)}</a>`).join("")}</div>`;
  function state(p) {
    return p.state === "Open" && p.expires && p.expires < today() ? "Expired" : p.state;
  }
  function boardRows(q) {
    const words = (q.q || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = data.posts.filter(
      (p) =>
        (!q.type || p.type === q.type) &&
        (q.closed === "1" || state(p) === "Open") &&
        words.every((w) =>
          [p.title, p.terms, p.details, p.seller, p.expires].join(" ").toLowerCase().includes(w),
        ),
    );
    return (
      matches
        .map((p) =>
          row(
            "post/" + p._id,
            q,
            p.title,
            [
              p.seller,
              p.type === "offer" ? "Offer" : "Request",
              p.expires ? (p.type === "request" ? "Needed by " : "Expires ") + date(p.expires) : "",
              state(p) === "Open" ? "" : state(p),
            ]
              .filter(Boolean)
              .join(" · "),
            p.terms || "Discuss terms",
          ),
        )
        .join("") ||
      summary(words.length ? "No listings match your search." : "No listings here yet.")
    );
  }
  function board(q) {
    main.innerHTML =
      h("Exchange board") +
      `<section class="sheet"><div class="toolbar">${tabs(
        "board",
        q,
        [
          ["", "All"],
          ["offer", "Offers"],
          ["request", "Requests"],
        ],
        "type",
      )}<input id="search" type="search" aria-label="Search the board" placeholder="Search listings" maxlength="120" value="${esc(q.q)}"></div><div class="padded">${link("board", { ...q, closed: q.closed === "1" ? "" : "1" }, q.closed === "1" ? "Show open only" : "Include closed listings")}</div><div id="list">${boardRows(q)}</div></section>`;
    let searching = false;
    $("search").oninput = (e) => {
      const next = { ...q, q: e.target.value };
      history[searching ? "replaceState" : "pushState"](null, "", hash("board", next));
      searching = true;
      $("list").innerHTML = boardRows(next);
      main.querySelectorAll(".toolbar a,.padded a").forEach((a) => {
        const url = new URL(a.href),
          query = new URLSearchParams(url.hash.split("?")[1] || "");
        if (next.q) query.set("q", next.q);
        else query.delete("q");
        a.href = hash("board", Object.fromEntries(query));
      });
    };
  }
  function myPlans() {
    main.innerHTML =
      h("Plans & access", "Your plans and seat invitations.") +
      `<div class="actions">${edit("plan", {}, "Create a plan")}</div><div class="sheet">${data.plans.map((p) => row("plan/" + p._id, {}, p.title, p.manager ? "You manage this plan" : "Managed by " + p.ownerName, p.price)).join("") || summary("Create a plan or request an open seat from the board.")}</div>`;
  }
  function charge(p, period, who) {
    const share = period.shares.find((s) => s.person === who);
    if (!share) return null;
    const lines = p.entries.filter((e) => e.period === period._id && e.person === who);
    const paid = lines.filter((e) => e.kind === "payment").reduce((n, e) => n + e.cents, 0);
    const assessed =
      share.cents + lines.filter((e) => e.kind === "adjustment").reduce((n, e) => n + e.cents, 0);
    return { share, assessed, paid, due: assessed - paid, lines };
  }
  function planView(p, q) {
    const path = "plan/" + p._id,
      sections = [["", "Members & access"]];
    if (p.accepted)
      sections.push(
        ["pool", "Money pool"],
        ["ledger", p.manager ? "Payment ledger" : "My statement"],
      );
    const head =
      back("plans", {}, "All plans") +
      h(p.title, "Managed by " + p.ownerName) +
      tabs(path, q, sections, "tab");
    if (q.tab && !p.accepted) {
      main.innerHTML = head + summary("Accept the plan invitation to see your billing.");
      return;
    }
    if (q.tab === "ledger") {
      const periods = [...p.periods].sort((a, b) => b.start.localeCompare(a.start));
      const members = new Map(periods.flatMap((t) => t.shares.map((s) => [s.person, s.name])));
      main.innerHTML =
        head +
        `<section class="panel"><h2>${p.manager ? "Member payment history" : "Your payment history"}</h2><p>Choose a share to see its transactions.</p>${p.manager ? `<div class="actions">${edit("period", { plan: p._id }, "Add collection period")}</div>` : ""}${
          !periods.length
            ? summary("No collection periods have been recorded.")
            : `<div class="scroll"><table><thead><tr><th>Member</th>${periods.map((t) => `<th>${date(t.start)} – ${date(t.end)}</th>`).join("")}</tr></thead><tbody>${[
                ...members,
              ]
                .map(
                  ([id, name]) =>
                    `<tr><th>${esc(name)}</th>${periods
                      .map((t) => {
                        const c = charge(p, t, id);
                        return `<td>${c ? link("statement/" + p._id, { period: t._id, person: id }, money(c.assessed) + " · " + (c.due === 0 ? "Paid" : c.due < 0 ? money(-c.due) + " credit" : money(c.due) + " due")) : "—"}</td>`;
                      })
                      .join("")}</tr>`,
                )
                .join("")}</tbody></table></div>`
        }</section>`;
      return;
    }
    if (q.tab === "pool") {
      main.innerHTML =
        head +
        `<article class="panel"><h2>Pool balance</h2><p class="balance">${p.pool === null ? "Membership ended" : money(p.pool)}</p><p class="muted">Member payments received less bills paid to the provider.</p>${
          p.manager
            ? `<div class="actions">${edit("entry", { plan: p._id, kind: "bill" }, "Record provider bill")}${edit("period", { plan: p._id }, "Add collection period")}</div>${p.entries
                .filter((e) => e.kind === "bill")
                .map(
                  (e) =>
                    `<p>${date(e.date)} · Provider bill · ${money(e.cents)} ${esc(e.note)}</p>`,
                )
                .join("")}`
            : ""
        }</article>`;
      return;
    }
    main.innerHTML =
      head +
      `<div class="panel"><h2>Plan terms</h2>${facts([
        ["Price or share", p.price],
        ["Collection schedule", p.schedule],
        ["Capacity", p.capacity],
      ])}<p>${esc(p.access)}</p></div><div class="panel"><h2>${p.manager ? "Members & invitations" : "Your seat"}</h2>${p.manager ? `<div class="actions">${edit("seatInvite", { plan: p._id }, "Invite a member")}${edit("post", { type: "offer", plan: p._id }, "Post an open seat")}</div>` : ""}${p.seats.map((s) => `<div class="row"><div><strong>${esc(s.name)}</strong><small>${esc(s.state)} ${s.start ? " · " + date(s.start) : ""}${s.end ? " – " + date(s.end) : ""}</small></div><div class="links">${p.manager && s.state === "requested" ? edit("approve", { plan: p._id, seat: s._id }, "Review request") : ""}${s.person === data.me.id && s.state === "invited" ? edit("accept", { plan: p._id, seat: s._id }, "Accept seat") : ""}${["requested", "invited"].includes(s.state) ? edit("decline", { plan: p._id, seat: s._id }, "Decline") : ""}${s.state === "active" && s.person !== p.owner ? edit("end", { plan: p._id, seat: s._id }, "End seat") : ""}</div></div>`).join("")}</div>`;
  }
  function directory() {
    if (!data.me.admin) return unavailable();
    main.innerHTML =
      h(
        "Exchange members",
        "Guests can have listings before joining. Invite a guest by verified email to connect those listings to their account.",
      ) +
      `<div class="actions">${edit("invite", {}, "Invite a friend")}${edit("guest", {}, "Add a guest seller")}</div><section class="sheet">${data.people.map((p) => `<div class="row"><span><strong>${esc(p.name)}</strong><small>${esc([p.state, p.label, p.email].filter(Boolean).join(" · "))}</small></span><div class="links">${p.state === "guest" ? edit("invite", { person: p.id }, "Invite this guest") : ""}${edit("label", { person: p.id }, "Edit label")}${p.id !== data.me.id && ["invited", "active"].includes(p.state) ? edit("revoke", { person: p.id }, "Revoke") : ""}</div></div>`).join("")}</section>`;
  }
  function modal(title, body, parent) {
    dialogParent = parent;
    opened = location.hash;
    dialog.innerHTML =
      `<div class="spread"><h2 id="detail-title">${esc(title)}</h2><button type="button" id="dismiss" aria-label="Close">×</button></div>` +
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
    modal(
      p.title,
      `<p>${esc(p.type === "offer" ? "Offered by" : "Requested by")} <strong>${esc(p.seller)}</strong>${p.sample ? " · Sample listing" : ""}</p>${facts(
        [
          ["Terms", p.terms || "Discuss terms"],
          ["Availability", state(p)],
          ["Deadline", p.expires ? date(p.expires) : "Unspecified"],
          ["Contact", p.contact],
        ],
      )}<p class="detail-text">${esc(p.details)}</p><div class="actions">${mayReply ? edit("reply", { post: p._id }, p.type === "offer" ? "Make an offer / reply" : "Reply to request") : ""}${mayReply && p.plan ? edit("seatRequest", { plan: p.plan, post: p._id }, "Request a seat") : ""}${p.managed && state(p) === "Open" ? edit("close", { post: p._id }, "Close listing") : ""}</div>${p.replies.length ? "<h3>Private replies</h3>" : ""}${p.replies.map((r) => `<p class="detail-text"><strong>${esc(r.name)}</strong> · ${esc(r.message)}</p>`).join("")}`,
      hash("board", q),
    );
  }
  function statement(p, q) {
    const per = p.periods.find((t) => t._id === q.period),
      c = per && charge(p, per, q.person);
    if (!c) return unavailable();
    modal(
      c.share.name + "’s statement",
      `<p>${date(per.start)} – ${date(per.end)}</p>${facts([
        ["Assessed", money(c.assessed)],
        ["Paid", money(c.paid)],
        ["Balance", money(c.due)],
      ])}<h3>Transactions</h3><p>${date(per.start)} · Original share · ${money(c.share.cents)}</p>${c.lines
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(
          (e) =>
            `<p class="detail-text">${date(e.date)} · ${esc(e.kind)} · ${money(e.cents)} ${esc(e.note)}</p>`,
        )
        .join(
          "",
        )}${p.manager ? `<div class="actions">${["payment", "adjustment"].map((kind) => edit("entry", { plan: p._id, period: per._id, person: q.person, kind }, kind === "payment" ? "Record payment" : "Add adjustment")).join("")}</div>` : ""}`,
      hash("plan/" + p._id, { tab: "ledger" }),
    );
  }
  function unavailable() {
    main.innerHTML =
      h("Unavailable", "This item is unavailable to your account.") +
      back("board", {}, "Return to the board");
  }
  function draw() {
    if (!data) return;
    const { view, id, q } = route(),
      previous = dialog.open,
      oldTarget = originControl;
    if (dialog.open) {
      dialog.close();
      opened = "";
    }
    $("nav").innerHTML = [
      ["board", "Board"],
      ["plans", "Plans & access"],
      ["activity", "Activity"],
      ...(data.me.admin ? [["members", "Members"]] : []),
      ["edit/post", "＋ Add to board"],
    ]
      .map(
        ([to, name]) =>
          `<a href="#${to}"${to === view || to === view + "/" + id ? ' aria-current="page"' : ""}>${name}</a>`,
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
    } else if (view === "plans") myPlans();
    else if (view === "plan" || view === "statement") {
      const p = plan(id);
      if (!p) unavailable();
      else {
        planView(p, view === "statement" ? { tab: "ledger" } : q);
        if (view === "statement") statement(p, q);
      }
    } else if (view === "members") directory();
    else if (view === "edit") editor(id, q);
    else if (view === "activity") {
      main.innerHTML =
        h("Activity") +
        `<section class="sheet">${
          data.posts
            .filter((p) => p.person === data.me.id || p.replies.length)
            .map((p) => row("post/" + p._id, {}, p.title, p.seller, p.replies.length + " replies"))
            .join("") || summary("Your posts and private replies will appear here.")
        }</section>`;
    } else unavailable();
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
        : main.querySelector("h1")?.textContent || "Board") + " · Friends Exchange";
    if (previous && !dialog.open && oldTarget) {
      const a = [...main.querySelectorAll("a")].find((x) => x.hash === oldTarget);
      (a || main).focus({ preventScroll: true });
      originControl = null;
    }
  }

  function editor(op, q) {
    const p = q.plan ? plan(q.plan) : null,
      listing = q.post ? post(q.post) : null,
      guest = person(q.person);
    const fixed = {},
      fields = [];
    let title = "",
      hint = "",
      parent = "#board",
      target = (result) => "#board",
      cta = "Save";
    const field = (name, label, type = "text", value = "", required = true, options = []) =>
      fields.push({ name, label, type, value, required, options });
    if (op === "post") {
      if (q.plan && (!p || !p.manager)) return unavailable();
      fixed.type = q.type === "request" ? "request" : "offer";
      if (p) fixed.plan = p._id;
      title = p
        ? "Offer a plan seat"
        : fixed.type === "offer"
          ? "Offer something"
          : "Ask for something";
      cta = p ? "Post open seat" : fixed.type === "offer" ? "Post offer" : "Post request";
      if (data.me.admin && !p)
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
        p
          ? "Listing title"
          : fixed.type === "offer"
            ? "What are you offering?"
            : "What do you need?",
        "text",
        p ? p.title + " seat" : "",
      );
      field(
        "terms",
        fixed.type === "offer" ? "Price or terms" : "Budget or terms",
        "text",
        p?.price || "",
        false,
      );
      field(
        "expires",
        p ? "Apply by" : fixed.type === "offer" ? "Expiration date" : "Needed by",
        "date",
        "",
        false,
      );
      field("details", "Details", "textarea", p?.access || "", false);
      hint = "Leave the date blank for no deadline. Only invited Exchange members see the listing.";
      if (p) parent = hash("plan/" + p._id);
    } else if (op === "invite" || op === "guest") {
      if (!data.me.admin || (q.person && (!guest || guest.state !== "guest"))) return unavailable();
      title = op === "guest" ? "Add a guest seller" : "Invite a friend";
      cta = op === "guest" ? "Add guest" : "Authorize invitation";
      hint =
        op === "guest"
          ? "John handles inquiries for this seller until they join."
          : "Authorize this email, then share the Exchange page with your friend. If you link a guest to an existing member, that member takes over the guest’s listings and replies.";
      if (q.person) fixed.person = q.person;
      field("name", "Display name", "text", guest?.name || "");
      field("label", "Your private label", "text", guest?.label || "", false);
      if (op === "invite") field("email", "Invited email", "email");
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
        hint += " will lose access. Existing listings and payment history are retained.";
        cta = "Revoke access";
      }
    } else if (op === "profile") {
      title = "Your display name";
      field("name", "Name shown to friends", "text", data.me.name);
    } else if (op === "plan") {
      title = "Create a shared plan";
      hint = "The plan starts privately. You can invite a friend or post an open seat afterward.";
      field("title", "Plan name");
      field("capacity", "Total seats, including you", "number", "2");
      field("start", "Your seat starts", "date", today());
      field("price", "Price per seat or split terms");
      field("schedule", "When members settle");
      field("access", "Eligibility and how to join", "textarea", "", false);
      parent = "#plans";
      target = (id) => hash("plan/" + id);
    } else if (op === "reply" || op === "close") {
      if (
        !listing ||
        state(listing) !== "Open" ||
        (op === "close" && !listing.managed) ||
        (op === "reply" && listing.person === data.me.id)
      )
        return unavailable();
      fixed.post = listing._id;
      title = op === "close" ? "Close listing" : "Reply to " + listing.contact;
      hint = listing.title;
      cta = op === "close" ? "Close listing" : "Send private reply";
      if (op === "reply") field("message", "Your offer or message", "textarea");
      parent = hash("post/" + listing._id);
      target = () => parent;
    } else if (op === "seatRequest") {
      if (!listing || listing.plan !== q.plan || state(listing) !== "Open") return unavailable();
      fixed.plan = q.plan;
      fixed.post = q.post;
      title = "Request this seat";
      hint = listing.title + " · " + listing.terms;
      cta = "Send seat request";
      parent = hash("post/" + q.post);
      target = () => "#plans";
    } else {
      if (!p) return unavailable();
      fixed.plan = p._id;
      parent = hash("plan/" + p._id);
      target = () => parent;
      if (op === "seatInvite") {
        if (!p.manager) return unavailable();
        title = "Invite a plan member";
        field(
          "person",
          "Exchange member",
          "select",
          "",
          true,
          data.people
            .filter(
              (m) =>
                m.state !== "guest" &&
                m.state !== "invited" &&
                m.id !== p.owner &&
                !p.seats.some((s) => s.person === m.id && !["ended", "declined"].includes(s.state)),
            )
            .map((m) => [m.id, m.name]),
        );
        field("start", "Proposed start date", "date", today());
        hint = p.price + " · " + p.schedule;
      } else if (["approve", "accept", "decline", "end"].includes(op)) {
        const seat = p.seats.find((s) => s._id === q.seat);
        if (!seat) return unavailable();
        fixed.seat = seat._id;
        title = {
          approve: "Approve seat request",
          accept: "Accept plan invitation",
          decline: "Decline seat",
          end: "End membership",
        }[op];
        hint = [seat.name, p.price, p.schedule, seat.start ? date(seat.start) : ""]
          .filter(Boolean)
          .join(" · ");
        if (op === "approve") field("start", "Agreed start date", "date", today());
        if (op === "end") field("end", "Final day", "date", today());
        cta = title;
      } else if (op === "period") {
        if (!p.manager) return unavailable();
        title = "Add collection period";
        hint =
          "The total is split in proportion to each member’s days with a seat. Recorded periods keep their original shares.";
        field("start", "Period starts", "date");
        field("end", "Period ends", "date");
        field("total", "Total to collect ($)", "money");
        parent = hash("plan/" + p._id, { tab: "ledger" });
      } else if (op === "entry") {
        if (!p.manager) return unavailable();
        fixed.kind = q.kind;
        if (!["payment", "bill", "adjustment"].includes(q.kind)) return unavailable();
        title = {
          payment: "Record member payment",
          bill: "Record provider bill paid",
          adjustment: "Adjust member share",
        }[q.kind];
        if (!p.periods.length) {
          main.innerHTML =
            h(title) +
            summary("Add a collection period first.") +
            edit("period", { plan: p._id }, "Add collection period");
          return;
        }
        if (q.kind === "bill") {
          field(
            "period",
            "Collection period",
            "select",
            p.periods.at(-1)._id,
            true,
            p.periods.map((t) => [t._id, date(t.start) + " – " + date(t.end)]),
          );
          parent = hash("plan/" + p._id, { tab: "pool" });
        } else {
          const per = p.periods.find((t) => t._id === q.period),
            c = per && charge(p, per, q.person);
          if (!c) return unavailable();
          fixed.period = q.period;
          fixed.person = q.person;
          hint = c.share.name + " · " + date(per.start) + " – " + date(per.end);
          parent = hash("statement/" + p._id, { period: q.period, person: q.person });
        }
        field(
          "amount",
          q.kind === "adjustment" ? "Adjustment in dollars (negative for a credit)" : "Amount ($)",
          "money",
        );
        field("date", "Transaction date", "date", today());
        field("note", "Note", "text", "", q.kind === "adjustment");
      } else return unavailable();
    }
    const key = "exchange:draft:" + data.me.id + ":" + location.hash;
    let draft = mem.get(key);
    if (!draft) {
      try {
        draft = JSON.parse(sessionStorage.getItem(key));
      } catch {}
    }
    if (!draft) draft = { key: crypto.randomUUID(), values: {} };
    mem.set(key, draft);
    const inputs = fields
      .map((f) => {
        const value = draft.values[f.name] ?? f.value,
          name = esc(f.name),
          attrs = `id="f-${name}" name="${name}" ${f.required ? "required" : ""}`;
        let input;
        if (f.type === "select")
          input = `<select ${attrs} aria-label="${esc(f.label)}"><option value="">Choose…</option>${f.options.map(([v, l]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
        else if (f.type === "textarea")
          input = `<textarea ${attrs} maxlength="1000">${esc(value)}</textarea>`;
        else
          input = `<input ${attrs} type="${f.type === "money" ? "text" : f.type}" ${f.type === "money" ? 'inputmode="decimal"' : ""} ${f.name === "expires" ? 'min="' + today() + '"' : ""} value="${esc(value)}">`;
        return `<div><label for="f-${name}">${esc(f.label)}${f.required ? "" : " <small>(optional)</small>"}</label>${input}</div>`;
      })
      .join("");
    main.innerHTML =
      `<a class="back" href="${esc(parent)}">Back</a>` +
      h(title) +
      (op === "post" && !p
        ? `<div class="actions">${link("edit/post", { type: "offer" }, "Offer something", "button")}${link("edit/post", { type: "request" }, "Ask for something", "button")}${link("plans", {}, "Offer a plan seat", "button")}</div>`
        : "") +
      `<form id="editor" class="panel">${hint ? `<p>${esc(hint)}</p>` : ""}${inputs}<p class="form-error error" role="alert"></p><div class="actions"><button class="primary" type="submit">${esc(cta)}</button></div></form>`;
    const form = $("editor");
    form.querySelectorAll("select").forEach((el) => window.SearchableSelect?.enhance(el));
    const collect = () => Object.fromEntries(new FormData(form));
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
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (form.dataset.busy) return;
      keep();
      form.dataset.busy = "yes";
      const gen = serial,
        s = session;
      const button = form.querySelector("button[type=submit]");
      button.disabled = true;
      button.textContent = "Saving…";
      let saved = false;
      try {
        const result = await rpc(s, "mutation", "save", {
          op,
          key: draft.key,
          data: { ...draft.values, ...fixed },
        });
        if (gen !== serial) return;
        saved = true;
        mem.delete(key);
        try {
          sessionStorage.removeItem(key);
        } catch {}
        const refreshed = await rpc(s, "query", "board", {});
        if (gen !== serial) return;
        data = refreshed;
        if (!form.isConnected) return;
        notice =
          op === "post"
            ? "Posted to the board."
            : op === "invite"
              ? "Invitation authorized. Share this page with your friend."
              : "Saved.";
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
        }
      }
    };
  }
  async function rpc(s, type, operation, args) {
    let token = await s.getToken();
    try {
      const jwt = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (jwt.aud !== "convex" && !(Array.isArray(jwt.aud) && jwt.aud.includes("convex")))
        token = await s.getToken({ template: "convex" });
    } catch {
      token = await s.getToken({ template: "convex" });
    }
    if (!token) throw Error("Sign in again to continue.");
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
              "The Exchange could not complete this request. Please retry.",
      );
    return json.value;
  }
  function reset() {
    data = null;
    notice = "";
    $("nav").hidden = true;
    $("viewer").textContent = "";
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    main.replaceChildren();
    mem.clear();
  }
  function showGate(message, signed = false) {
    main.innerHTML =
      h(
        "Friends Exchange",
        "An invite-only board for friends to share deals and split plan costs.",
      ) +
      `<section class="panel"><p>${esc(message)}</p><div class="actions">${signed ? "" : '<button id="sign" class="primary">Sign in</button><button id="signup">Create account</button>'}<button id="retry">Try again</button></div></section>`;
    $("retry").onclick = () => location.reload();
    for (const [id, method] of [
      ["sign", "openSignIn"],
      ["signup", "openSignUp"],
    ])
      if ($(id))
        $(id).onclick = () => {
          const url = location.href;
          window.Clerk[method]({
            forceRedirectUrl: url,
            signUpForceRedirectUrl: url,
            signInForceRedirectUrl: url,
          });
        };
  }
  async function onSession(s) {
    if (ready && s?.id === session?.id) return;
    ready = true;
    const generation = ++serial;
    session = s;
    reset();
    $("account").hidden = !s;
    if (!s) {
      showGate("Sign in with the email John invited.");
      return;
    }
    main.innerHTML = h("Friends Exchange", "Checking your invitation…");
    try {
      await rpc(s, "mutation", "enter", {});
      const next = await rpc(s, "query", "board", {});
      if (generation !== serial) return;
      data = next;
      draw();
    } catch (e) {
      if (generation === serial) showGate(e.message, true);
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
      await window.Clerk.signOut();
    } catch {
      await onSession(prior);
    }
  };
  window.addEventListener("hashchange", draw);
  window.addEventListener("focus", refresh);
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
      !/^#(post|statement)\//.test(a.getAttribute("href") || "") ||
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
      for (let i = 0; i < 200 && (!window.Clerk || !window.__internal_ClerkUICtor); i++)
        await new Promise((r) => setTimeout(r, 100));
      if (!window.Clerk || !window.__internal_ClerkUICtor) throw Error();
      await window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });
      window.Clerk.addListener(({ session: s }) => onSession(s));
      await onSession(window.Clerk.session);
    } catch {
      showGate("Sign-in could not load. Check your connection and retry.", true);
    }
  })();
})();
