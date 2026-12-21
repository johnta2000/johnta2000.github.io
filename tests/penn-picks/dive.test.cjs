const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { tiers } = require("../../games/penn-picks/answers.js");

// Run the actual animation loop on a manual clock, with no display or GPU.
function ocean(reduced = false) {
  let now = 0, frame;
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  const ctx = new Proxy({ createLinearGradient: gradient, createRadialGradient: gradient },
    { get: (obj, name) => obj[name] ?? noop });
  const elements = {
    ocean: { clientHeight: 667, clientWidth: 375, getContext: () => ctx },
    home: { offsetHeight: 667 },
    swimmer: { getBoundingClientRect: () => ({ height: 224, top: 108 }) },
    score: {},
  };
  const env = {
    PennPicks: { tiers },
    document: { body: { classList: { toggle: noop }, dataset: {} }, getElementById: id => elements[id] },
    window: { addEventListener: noop, scrollY: 0 },
    performance: { now: () => now },
    matchMedia: () => ({ matches: reduced, addEventListener: noop }),
    Path2D: class {},
    ResizeObserver: class { observe() {} },
    requestAnimationFrame: cb => { frame = cb; return 1; },
  };
  const source = fs.readFileSync(require.resolve("../../games/penn-picks/ocean.js"), "utf8");
  const scene = vm.runInNewContext(source + "\nOcean", env);
  const tick = ms => { now += ms; frame(now); };
  scene.begin(noop);
  tick(1600);
  return { scene, tick, score: elements.score };
}

test("each longer dive passes the earlier tiers before revealing its award", () => {
  const { scene, tick, score } = ocean();
  let total = 0, duration = 0;
  for (const { points } of tiers) {
    const frames = [];
    let finished = 0, elapsed = 0;
    scene.descend(total + points, m => frames.push(m), () => finished++);
    assert.equal(frames.length, 0);
    while (!finished && elapsed < 4000) {
      tick(16);
      elapsed += 16;
    }
    assert.equal(finished, 1);
    assert.ok(elapsed > duration);
    assert.ok(frames.every((m, i) => m > (frames[i-1] ?? 0) && m <= points));
    assert.ok(tiers.filter(t => t.points <= points).every(t => frames.includes(t.points)));
    total += points;
    assert.equal(score.textContent, total + " m");
    duration = elapsed;
    scene.resetDive();
  }
});

test("fast-forward, a delayed frame and reduced motion each settle once", () => {
  for (const mode of ["skip", "delay", "reduce"]) {
    const { scene, tick, score } = ocean(mode === "reduce");
    let earned, count = 0;
    scene.descend(100, m => earned = m, () => count++);
    if (mode === "skip") { tick(750); assert.ok(earned < 100); scene.completeDive(); }
    if (mode === "delay") tick(5000);
    assert.equal(earned, 100);
    scene.completeDive();
    tick(1000);
    assert.equal(count, 1);
    scene.resetDive();
    scene.descend(100, m => earned = m, () => count++);
    assert.equal(earned, 0);
    assert.equal(count, 2);
    assert.equal(score.textContent, "100 m");
  }
});
