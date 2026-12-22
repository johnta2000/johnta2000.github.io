(() => {
  "use strict";
  const { rounds, tiers, metersPerPoint, seconds, issue, maxScore } = PennPicks;
  const $ = id => document.getElementById(id);
  const node = (tag, text) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const storageKey = "penn-picks." + issue + ".best";
  const duration = seconds * 1000;
  $("intro").textContent = rounds.length + " Penn questions · " + seconds + " seconds each";
  $("limit").textContent = seconds;
  $("edition").textContent = "No. " + issue;
  const rules = $("rules");
  // Let a dive that crossed midnight finish on its original board. Shared
  // results stay pinned, while an idle home screen follows Philadelphia time.
  function checkDay() {
    const newer = Number(issue) < PennWeek.today();
    $("latest").hidden = !newer;
    $("back-home").textContent = newer ? "Play today’s game" : "Home";
    if (newer && !PennPicks.pinned && !$("home").hidden && !rules.open) {
      location.reload();
      return true;
    }
    return false;
  }
  function followDay() {
    checkDay();
    setTimeout(followDay, 3600000 - Date.now() % 3600000 + 50);
  }
  followDay();
  window.addEventListener("pageshow", checkDay);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkDay(); });
  const input = $("answer");
  let picks, round, deadline, frame, active = false, waiting = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const meters = points => (points * metersPerPoint).toLocaleString("en-US") + " m";

  const crew = PennCrew.open(document.querySelector('meta[name="penn-picks-convex"]')?.content);
  const nick = $("nickname");
  let player = "", practice = false;
  nick.value = crew.name;
  function joinNote(message, error = false) {
    $("join-note").textContent = message;
    $("join-note").classList.toggle("error", error);
  }
  if (crew.online) $("crew-rules").textContent =
    "Your first dive counts. Players on this board can see your nickname and score. They can compare picks after they finish.";
  function welcome() {
    const saved = !!crew.mine(), needsPost = crew.online && !crew.posted && (saved || crew.previous());
    $("play").textContent = needsPost ? "Post my score" : saved ? "Leaderboard" : crew.previous() ? "Use my dive" : "Dive in";
    $("show-board").hidden = saved && !needsPost;
    $("invite").textContent = !crew.online && saved ? "Share score" : "Invite friends";
    if (crew.malformed) joinNote("Incomplete invite. Ask for the full link.",true);
    else if (needsPost) joinNote("Share your saved first dive and nickname on this board.");
    else if (saved) joinNote("First dive saved. Replays are for practice.");
    else if (crew.previous()) joinNote("Add your first dive to this group to compare.");
    else if (crew.online) joinNote(crew.common ? "Your nickname and score will appear on the Penn Picks board." : "Finish to share your nickname and picks with this group.");
    else if (crew.count) joinNote("Finish to compare picks with your friends.");
    else joinNote("Share your score link after you play.");
  }
  welcome();
  async function showPreview() {
    $("join").hidden = $("intro").hidden = $("home-buttons").hidden = $("invite-link").hidden = true;
    $("preview").hidden = false;
    $("hide-board").textContent = crew.previous() ? "Back to game" : "Play this set";
    $("preview-title").focus({ preventScroll: true });
    const rows = $("preview-rows");
    rows.replaceChildren(node("p","Loading scores…"));
    try {
      const players = await crew.preview();
      rows.replaceChildren(players.length ? leaderboard(players) : node("p",crew.online ?
        "No scores yet. Be the first to dive!" :
        "No scores on this device yet. Finish a dive or open a friend’s score link."));
    } catch {
      rows.replaceChildren(node("p","Couldn’t load scores. Please try again."));
    }
  }
  $("show-board").onclick = showPreview;
  $("hide-board").onclick = () => {
    $("preview").hidden = true;
    $("join").hidden = $("intro").hidden = $("home-buttons").hidden = false;
    welcome();
    ($("show-board").hidden ? $("play") : $("show-board")).focus();
    window.scrollTo(0,0);
  };
  nick.oninput = () => {
    $("invite-link").hidden = true;
    nick.removeAttribute("aria-invalid");
    welcome();
  };
  $("invite").onclick = async () => {
    const sharing = !crew.online && !!crew.mine();
    const url = crew.url(sharing);
    try {
      await navigator.clipboard.writeText(url);
      joinNote(sharing ? "Score link copied. Send it to your friends." : "Invite copied. Share it in your group chat.");
    } catch {
      joinNote("Copy this link for your group.");
      $("invite-link").hidden = false;
      $("invite-link").value = url;
      $("invite-link").select();
    }
  };
  $("join").onsubmit = event => {
    event.preventDefault();
    if ($("home").hidden || !$("preview").hidden || checkDay()) return;
    player = PennCrew.nickname(nick.value);
    const error = crew.join(player);
    if (error) {
      nick.setAttribute("aria-invalid","true");
      joinNote(error,true);
      nick.focus();
      nick.select();
      return;
    }
    nick.value = player;
    nick.blur();
    PennSound.unlock();
    if (crew.mine()) {
      viewSavedDive();
    } else start();
  };
  function viewSavedDive() {
    player = crew.mine().name;
    picks = PennCrew.decode(crew.mine().picks);
    $("home").hidden = true;
    $("game").hidden = false;
    results();
  }
  // Navigating to a different friend's result link can change just the hash.
  window.addEventListener("hashchange", () => {
    if (($("board").hidden || !$("home").hidden) &&
        (!location.hash || /^#(?:crew|set)=/.test(location.hash))) location.reload();
  });
  window.addEventListener("storage", event => {
    if (!event.key?.endsWith(crew.room+".board")) return;
    crew.refresh();
    if (!$("results").hidden) drawCrew();
    else if (!$("preview").hidden) void showPreview();
    else if (!$("home").hidden) welcome();
  });

  function score() {
    return picks.reduce((sum, pick) => sum + pick.points, 0);
  }

  function tick() {
    const remaining = Math.max(0, deadline - Date.now());
    const display = Math.ceil(remaining / 1000) + "s";
    if ($("timer").textContent !== display) {
      $("timer").textContent = display;
      if (remaining > 0 && remaining <= 3000) PennSound.play("tick",Math.ceil(remaining/1000));
    }
    $("board").classList.toggle("urgent", remaining <= 5000);
    $("timebar").style.transform = "scaleX(" + remaining / duration + ")";
    if (remaining === 0) finish(null, "Time’s up");
    else frame = requestAnimationFrame(tick);
  }

  function playClock() {
    if (!waiting || rules.open) return;
    cancelAnimationFrame(frame);
    waiting = false;
    $("countdown").hidden = true;
    $("form").hidden = false;
    active = true;
    PennSound.play("ready");
    deadline = Date.now() + duration;
    input.focus({ preventScroll: true });
    tick();
  }
  $("countdown").onclick = playClock;

  function countIn() {
    const seconds = Math.ceil((deadline - Date.now()) / 1000);
    if (seconds <= 0) return playClock();
    $("seconds").textContent = seconds;
    frame = requestAnimationFrame(countIn);
  }

  const steps = rounds.map(() => {
    const step = node("i");
    $("steps").append(step);
    return step;
  });
  function ask() {
    round = rounds[picks.length];
    $("board").classList.remove("scoring", "urgent");
    $("board").hidden = false;
    $("reveal").hidden = true;
    $("landed").hidden = true;
    $("question").hidden = false;
    $("question").getAnimations?.().forEach(a => a.cancel());
    if (!reduced.matches) $("question").animate?.([
      { opacity: 0, transform: "translateY(16vh)" },
      { opacity: 1, offset: .42 }, { opacity: 1, transform: "translateY(0)" },
    ], { duration: 1500, easing: "cubic-bezier(.2,.65,.25,1)" });
    steps.forEach((step,i) => step.className = i < picks.length ? "done" : i === picks.length ? "current" : "");
    $("number").textContent = $("progress").textContent = "Prompt " + (picks.length + 1) + " of " + rounds.length;
    $("prompt").textContent = round.prompt;
    $("hint").textContent = round.hint;
    $("feedback").replaceChildren();
    $("score").textContent = score();
    input.value = "";
    window.scrollTo(0, 0);
    Ocean.resetDive();
    waiting = true;
    if (reduced.matches) return playClock();
    $("countdown").hidden = false;
    $("countdown").focus({ preventScroll: true });
    deadline = Date.now() + 3000;
    countIn();
  }

  function start() {
    picks = [];
    $("depth").textContent = "0 m";
    $("score").textContent = "0";
    $("home").hidden = true;
    $("game").hidden = false;
    $("results").hidden = true;
    $("board").hidden = false;
    $("game").inert = true;
    window.scrollTo(0,0);
    PennSound.play("launch",reduced.matches);
    Ocean.begin(() => {
      $("game").inert = false;
      ask();
    });
  }
  $("replay").onclick = () => {
    PennSound.unlock();
    practice = true;
    clearTimeout(poll);
    start();
  };
  $("back-home").onclick = () => {
    if (Number(issue) < PennWeek.today()) {
      location.assign("./");
      return;
    }
    if (crew.incoming) history.replaceState(null,"",new URL(crew.url(false)).hash);
    location.reload();
  };

  // The depth counter follows the dive. Award points only when it lands.
  function reveal(answer, reason) {
    const fast = $("fast");
    const points = answer?.points || 0;
    const tier = tiers.find(t => t.points === points);
    const animated = answer && !reduced.matches;
    const total = score();
    $("rank").textContent = "";
    $("gain").replaceChildren();
    fast.hidden = !animated;
    if (animated) {
      fast.focus({ preventScroll: true });
      $("question").animate?.([
        { opacity: 1 }, { opacity: 0, transform: "translateY(-17vh)" },
      ], { duration: 740, easing: "ease-in", fill: "forwards" });
    }
    if (animated) PennSound.play("dive");
    Ocean.descend(total, answer?.name, index => PennSound.play("gate",index), skipped => {
      $("question").hidden = true;
      fast.hidden = true;
      $("landed").hidden = false;
      $("landed").style.setProperty("--prize", tier?.color || "#cce6ff");
      $("stop").textContent = tier?.stop || "";
      $("rank").textContent = tier?.label || reason;
      $("gain").replaceChildren(node("strong","+" + points + " pts"), " · " + meters(points) + " deeper");
      steps[picks.length-1].className = "done";
      if (skipped) PennSound.stop();
      if (answer) PennSound.play("land",tiers.indexOf(tier));
      else PennSound.play(reason === "Skipped" ? "skip" : "timeout");
      if (!rules.open) $("next").focus({ preventScroll: true });
      const start = performance.now();
      function tally(now) {
        const k = Math.max(0, Math.min(1,(now-start)/380));
        $("score").textContent = total - Math.round(points * (1-k)**3);
        if (k < 1) frame = requestAnimationFrame(tally);
      }
      if (animated && !skipped) frame = requestAnimationFrame(tally);
      else $("score").textContent = total;
    });
  }
  $("fast").onclick = () => Ocean.completeDive();

  function finish(answer, reason) {
    if (!active || rules.open) return;
    if (Date.now() >= deadline) {
      answer = null;
      reason = "Time’s up";
    }
    active = false;
    cancelAnimationFrame(frame);
    picks.push(answer || { name: reason, points: 0, symbol: "⬜" });
    if (picks.length === rounds.length && !practice) {
      crew.record(player,picks);
      void crew.sync();
    }
    input.blur();
    window.scrollTo(0, 0);
    $("board").classList.remove("urgent");
    $("board").classList.add("scoring");
    $("form").hidden = true;
    $("reveal").hidden = false;
    $("pick").textContent = answer ? "“" + answer.name + "”" : round.subject;
    const example = round.entries.find(entry => entry.points > (answer?.points || 0));
    $("other").textContent = example ? (answer ? "A rarer pick" : "One answer") + " — " + example.name + " (+" + example.points + " pts)" : "That’s as rare as it gets.";
    $("next").textContent = picks.length === rounds.length ? "See results" : "Descend ↓";
    reveal(answer, reason);
  }

  input.oninput = () => $("feedback").replaceChildren();
  $("form").onsubmit = event => {
    event.preventDefault();
    if (!active || rules.open) return;
    const { answer, suggestion } = round.match(input.value);
    if (answer || Date.now() >= deadline) return finish(answer);
    PennSound.play("retry");
    if (suggestion) {
      const confirm = node("button", "Did you mean " + suggestion.name + "?");
      confirm.type = "button";
      confirm.onclick = () => finish(suggestion);
      $("feedback").replaceChildren(confirm);
    } else {
      $("feedback").textContent = input.value.trim() ? "Not on our list. Try another answer." : "Type an answer or skip this question.";
      if (round.id === "cart" && /^halal( (food )?(cart|truck))?$/i.test(input.value.trim())) {
        $("feedback").textContent = "Which halal cart? Try its name or nickname.";
      }
    }
    input.focus({ preventScroll: true });
    input.select();
  };
  $("skip").onclick = () => finish(null, "Skipped");
  $("next").onclick = () => {
    if (active || $("landed").hidden) return;
    cancelAnimationFrame(frame);
    if (picks.length < rounds.length) ask();
    else {
      PennSound.unlock();
      PennSound.play("results");
      results();
    }
  };

  function resultRow(pick, index) {
    const question = rounds[index];
    const detail = node("details");
    const summary = node("summary");
    const line = node("span");
    line.className = "result";
    const title = node("span");
    title.append(node("small", question.subject), pick.name);
    line.append(title, node("b", "+" + pick.points + " pts"));
    summary.append(line);
    const examples = node("div");
    examples.className = "examples";
    for (const { label, points, stop } of tiers) {
      const names = question.entries.filter(entry => entry.points === points).map(entry => entry.name);
      examples.append(node("h4", stop + " · " + label + " · " + points + " pts"), node("p", names.join(", ")));
    }
    detail.append(summary, examples);
    return detail;
  }

  function showView(id) {
    for (const button of $("views").children) {
      const target = button.getAttribute("aria-controls");
      button.setAttribute("aria-pressed", String(target === id));
      $(target).hidden = target !== id;
    }
  }
  for (const button of $("views").children) {
    button.onclick = () => showView(button.getAttribute("aria-controls"));
  }

  function leaderboard(players) {
    const list = node("ol");
    for (const p of players) {
      const line = node("li");
      if (p.me) line.className = "me";
      const result = node("span", meters(p.score));
      result.append(node("small", p.score + " pts"));
      line.append(node("span", p.rank + "."), node("span", p.name + (p.me ? " (you)" : "")), result);
      list.append(line);
    }
    return list;
  }
  function drawCrew() {
    const players = crew.players;
    $("board-rows").replaceChildren(leaderboard(players));
    $("add-scores").hidden = crew.online;
    $("refresh-scores").hidden = !crew.online || crew.state === "full";
    $("compare").replaceChildren();
    if (players.length === 1) {
      $("compare").append(node("p",crew.state === "live" ?
        "You’re first in. Your friends’ picks will appear here as they finish." :
        "No other dives here yet. Open a friend’s result link to compare your picks."));
    } else {
      rounds.forEach((round,i) => {
        const group = node("ul");
        $("compare").append(node("h3", round.subject));
        const match = PennCrew.overlap(players,i);
        if (match) $("compare").append(node("p",match));
        for (const p of players) {
          const answer = p.picks[i];
          const item = node("li");
          item.append(node(p.me ? "b" : "span",p.me ? "You" : p.name),node("span",answer.name),node("small",answer.points + " pts"));
          group.append(item);
        }
        $("compare").append(group);
      });
    }
    const notes = {
      pending: "Saving your first dive…",
      live: players.length === 1 ? "Share your link. Friends will appear here as they finish." :
        "First dives only. Standings update automatically.",
      offline: "Can’t reach the group. We’ll retry while this page is open.",
      full: "This group is full. Your dive is on this device only.",
      links: "Saved on this device. Open or paste friends’ score links to compare.",
    };
    const message = practice && !["offline","full"].includes(crew.state) ? "Practice only. Standings use your first dive." : notes[crew.state];
    $("board-note").textContent = crew.persistent ? message : "Private session. This device won’t remember you. " + message;
  }

  // Only refresh a completed board while the
  // results are visible, and never interrupt the player's practice timer.
  let poll;
  async function refreshBoard() {
    clearTimeout(poll);
    if (!crew.online || document.hidden || $("results").hidden) return;
    const before = JSON.stringify([crew.state,crew.players]);
    await crew.sync();
    if (document.hidden || $("results").hidden) return;
    if (before !== JSON.stringify([crew.state,crew.players])) drawCrew();
    clearTimeout(poll);
    if (crew.state !== "full") poll = setTimeout(refreshBoard,crew.state === "offline" ? 15000 : 8000);
  }

  $("refresh-scores").onclick = async () => {
    const button = $("refresh-scores");
    button.disabled = true;
    button.textContent = "Refreshing…";
    try { await refreshBoard(); } finally {
      button.disabled = false;
      button.textContent = "Refresh scores";
    }
  };
  $("add-scores").onsubmit = event => {
    event.preventDefault();
    const error = crew.addScores($("score-link").value.trim());
    $("add-note").textContent = error || "Leaderboard updated.";
    if (!error) {
      $("score-link").value = "";
      drawCrew();
    }
  };
  document.addEventListener("visibilitychange",refreshBoard);
  window.addEventListener("online",refreshBoard);
  window.addEventListener("pageshow",refreshBoard);
  window.addEventListener("pagehide",() => clearTimeout(poll));

  function results() {
    $("board").classList.remove("scoring");
    $("board").hidden = true;
    $("results").hidden = false;
    $("total").textContent = score() + " pts";
    let best = score();
    try {
      best = Math.max(score(), Number(localStorage.getItem(storageKey)) || 0);
      localStorage.setItem(storageKey, best);
    } catch { /* Play still works in private browsing. */ }
    $("summary").textContent = (practice ? "Practice" : player) + " · " + meters(score()) + " deep  ·  Best " + best + " pts";
    $("breakdown").replaceChildren(...picks.map(resultRow));
    $("notice").textContent = "";
    $("copy").hidden = true;
    $("share").textContent = practice ? "Share first dive" : crew.online ? "Share score" : "Share score link";
    drawCrew();
    void refreshBoard();
    showView(practice ? "breakdown" : "standings");
    window.scrollTo(0,0);
    Ocean.finish();
    $("total").focus({ preventScroll: true });
  }

  $("share").onclick = async () => {
    const url = crew.url(true);
    const first = crew.players.find(p => p.me);
    const text = first.name + " · Penn Picks #" + issue + " · " + first.score + "/" + maxScore + " pts · " + meters(first.score) + " deep\n" + first.picks.map(p => p.symbol).join("");
    if (navigator.share) {
      try {
        await navigator.share({ text, url });
        return;
      } catch (e) { if (e.name === "AbortError") return; }
    }
    const snippet = text + "\n" + url;
    try {
      await navigator.clipboard.writeText(snippet);
      $("notice").textContent = "Score and link copied.";
    } catch {
      $("copy").value = snippet;
      $("copy").hidden = false;
      $("copy").focus();
      $("copy").select();
      $("notice").textContent = "Copy your score and link below.";
    }
  };

  for (const tier of tiers) {
    const line = node("div");
    line.append(node("span", tier.stop + " · " + tier.label), node("strong", tier.points + " pts"));
    $("tiers").append(line);
  }
  let opener, pausedAt, pressedOutside;
  for (const help of document.querySelectorAll(".help")) {
    help.onclick = () => {
      opener = help;
      PennSound.stop();
      if (active || waiting) {
        pausedAt = Date.now();
        if (active && pausedAt >= deadline) return finish(null, "Time’s up");
        cancelAnimationFrame(frame);
      }
      rules.showModal();
    };
  }
  function outside(event) {
    const r = rules.getBoundingClientRect();
    return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
  }
  function dismiss() {
    if (!rules.open) return;
    rules.close();
    pressedOutside = false;
    opener.focus({ preventScroll: true });
    if (active || waiting) {
      deadline += Date.now() - pausedAt;
      if (waiting) countIn();
      else tick();
    } else if (!$("landed").hidden && !$("board").hidden) {
      $("next").focus({ preventScroll: true });
    }
  }
  rules.onpointerdown = e => { pressedOutside = outside(e); };
  rules.onpointercancel = () => { pressedOutside = false; };
  rules.onclick = e => { if (pressedOutside && outside(e)) dismiss(); };
  rules.oncancel = e => { e.preventDefault(); dismiss(); };
  $("gotit").onclick = $("close").onclick = dismiss;

  if (crew.incoming) {
    if (crew.mine()) viewSavedDive();
    else void showPreview();
  }
})();
