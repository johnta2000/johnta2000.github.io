(() => {
  "use strict";
  const { rounds, tiers, metersPerPoint } = PennPicks;
  const $ = id => document.getElementById(id);
  const node = (tag, text) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const storageKey = "penn-picks.1.best";
  const duration = 25000;
  const rules = $("rules");
  const input = $("answer");
  let picks, round, deadline, frame, active = false, waiting = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const meters = points => (points * metersPerPoint).toLocaleString("en-US") + " m";
  let sound = false, audio;

  function chime(up, tier = -1, final = true) {
    if (!sound || !window.AudioContext) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === "suspended") audio.resume();
      const pitch = [392, 494, 587, 740, 880][tier] || 523;
      const notes = up ? (final ? [pitch, pitch * 1.25, pitch * 1.5] : [pitch]) : [392, 330];
      notes.forEach((hz, i) => {
        const tone = audio.createOscillator();
        const gain = audio.createGain();
        const start = audio.currentTime + i * 0.075;
        tone.frequency.value = hz;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.055, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
        tone.connect(gain).connect(audio.destination);
        tone.start(start);
        tone.stop(start + 0.27);
      });
    } catch { /* Sound is optional. */ }
  }

  $("sound").onclick = () => {
    sound = !sound;
    $("sound").setAttribute("aria-pressed", String(sound));
    chime(true);
  };

  function score() {
    return picks.reduce((sum, pick) => sum + pick.points, 0);
  }

  function tick() {
    const remaining = Math.max(0, deadline - Date.now());
    const display = Math.ceil(remaining / 1000) + "s";
    if ($("timer").textContent !== display) $("timer").textContent = display;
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
    Ocean.begin(() => {
      $("game").inert = false;
      ask();
    });
  }
  $("play").onclick = $("replay").onclick = start;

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
    Ocean.descend(total, answer?.name, index => chime(true, index, false), skipped => {
      $("question").hidden = true;
      fast.hidden = true;
      $("landed").hidden = false;
      $("landed").style.setProperty("--prize", tier?.color || "#cce6ff");
      $("rank").textContent = tier?.label || reason;
      $("gain").replaceChildren(node("strong","+" + points + " pts"), " · " + meters(points) + " deeper");
      steps[picks.length-1].className = "done";
      chime(Boolean(answer), tiers.indexOf(tier));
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
    else results();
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
    for (const { label, points } of tiers) {
      const names = question.entries.filter(entry => entry.points === points).map(entry => entry.name);
      examples.append(node("h4", label + " · " + points + " pts"), node("p", names.join(", ")));
    }
    detail.append(summary, examples);
    return detail;
  }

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
    $("summary").textContent = meters(score()) + " deep  ·  Best " + best + " pts";
    $("breakdown").replaceChildren(...picks.map(resultRow));
    $("notice").textContent = "";
    $("copy").hidden = true;
    $("share").textContent = "Share score";
    window.scrollTo(0,0);
    Ocean.finish();
    $("total").focus({ preventScroll: true });
  }

  $("share").onclick = async () => {
    const url = "https://www.john-ta.com/games/penn-picks/";
    const text = "Penn Picks #1 · " + score() + "/500 pts · " + meters(score()) + " deep\n" + picks.map(p => p.symbol).join("");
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
    line.append(node("span", tier.symbol + "  " + tier.label), node("strong", tier.points + " pts"));
    $("tiers").append(line);
  }
  let opener, pausedAt, pressedOutside;
  for (const help of document.querySelectorAll(".help")) {
    help.onclick = () => {
      opener = help;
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
})();
