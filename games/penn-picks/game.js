(() => {
  "use strict";
  const { rounds, tiers } = PennPicks;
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
  let picks, round, deadline, frame, active = false;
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
    $("timebar").classList.toggle("urgent", remaining <= 5000);
    $("timebar").style.transform = "scaleX(" + remaining / duration + ")";
    if (remaining === 0) finish(null, "Time’s up");
    else frame = requestAnimationFrame(tick);
  }

  function ask() {
    round = rounds[picks.length];
    $("board").classList.remove("scoring");
    $("board").hidden = false;
    $("reveal").hidden = true;
    $("form").hidden = false;
    Ocean.resetDive();
    $("progress").textContent = "Question " + (picks.length + 1) + " of " + rounds.length;
    $("prompt").textContent = round.prompt;
    $("hint").textContent = round.hint;
    $("feedback").replaceChildren();
    input.value = "";
    active = true;
    deadline = Date.now() + duration;
    window.scrollTo(0, 0);
    if (!matchMedia("(pointer: coarse)").matches || picks.length) input.focus({ preventScroll: true });
    tick();
  }

  function start() {
    picks = [];
    $("score").textContent = "0 m";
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

  // The answer is locked in, but the player sees only the tiers Pip has passed.
  function reveal(answer, reason) {
    const fast = $("fast"), gain = $("gain"), rank = $("rank");
    const animated = answer && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    let tier = -1;
    const points = answer?.points || 0;
    rank.textContent = "";
    gain.textContent = "+0 m";
    gain.style.removeProperty("--prize");
    fast.hidden = !animated;
    $("landed").hidden = true;
    if (animated) fast.focus({ preventScroll: true });

    Ocean.descend(score(), meters => {
      const label = "+" + meters + " m";
      if (gain.textContent !== label) gain.textContent = label;
      const reached = tiers.findLastIndex(item => item.points <= meters);
      if (reached === tier) return;
      tier = reached;
      rank.textContent = tiers[tier].label;
      const final = meters === points;
      gain.style.setProperty("--prize", ["#ffd3be", "#ffce98", "#ffe783", "#a8faff", "#ffdf76"][tier]);
      if (animated) {
        rank.animate?.([{ opacity: .25, transform: "translateY(9px)" }, { opacity: 1, transform: "none" }], { duration: 175 });
        gain.animate?.([{ transform: "scale(1)" }, { transform: final ? "scale(1.17)" : "scale(1.06)", offset: .35 },
          { transform: "scale(1)" }], { duration: final ? 410 : 200, easing: "ease-out" });
      }
      chime(true, tier, final);
    }, () => {
      if (!answer) {
        rank.textContent = reason;
        chime(false);
      }
      fast.hidden = true;
      $("landed").hidden = false;
      if (!rules.open) $("next").focus({ preventScroll: true });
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
    $("board").classList.add("scoring");
    $("form").hidden = true;
    $("reveal").hidden = false;
    $("pick").textContent = answer?.name || round.subject;
    const example = round.entries.find(entry => entry.points > (answer?.points || 0));
    $("other").textContent = example ? (answer ? "A rarer pick" : "One answer") + " — " + example.name + " (+" + example.points + " m)" : "That’s as rare as it gets.";
    $("next").textContent = picks.length === rounds.length ? "See results" : "Next question";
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
    line.append(title, node("b", "+" + pick.points + " m"));
    summary.append(line);
    const examples = node("div");
    examples.className = "examples";
    for (const { label, points } of tiers) {
      const names = question.entries.filter(entry => entry.points === points).map(entry => entry.name);
      examples.append(node("h4", label + " · " + points + " m"), node("p", names.join(", ")));
    }
    detail.append(summary, examples);
    return detail;
  }

  function results() {
    $("board").classList.remove("scoring");
    $("board").hidden = true;
    $("results").hidden = false;
    $("total").textContent = score() + " m";
    let best = score();
    try {
      best = Math.max(score(), Number(localStorage.getItem(storageKey)) || 0);
      localStorage.setItem(storageKey, best);
    } catch { /* Play still works in private browsing. */ }
    $("summary").textContent = picks.filter(p => p.points).length + " of 5 answered  ·  Best " + best + " m";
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
    const text = "Penn Picks #1 · " + score() + " m / 500 m\n" + picks.map(p => p.symbol).join("");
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
    line.append(node("span", tier.symbol + "  " + tier.label), node("strong", tier.points + " m"));
    $("tiers").append(line);
  }
  let opener, pausedAt, pressedOutside;
  for (const help of document.querySelectorAll(".help")) {
    help.onclick = () => {
      opener = help;
      if (active) {
        pausedAt = Date.now();
        if (pausedAt >= deadline) return finish(null, "Time’s up");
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
    if (active) {
      deadline += Date.now() - pausedAt;
      tick();
    }
  }
  rules.onpointerdown = e => { pressedOutside = outside(e); };
  rules.onpointercancel = () => { pressedOutside = false; };
  rules.onclick = e => { if (pressedOutside && outside(e)) dismiss(); };
  rules.oncancel = e => { e.preventDefault(); dismiss(); };
  $("gotit").onclick = $("close").onclick = dismiss;
})();
