const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const PennPicks = require("../../games/penn-picks/answers.js");

const { tiers } = PennPicks;

// Run the actual animation loop on a manual clock, with no display or GPU.
function ocean(reduced = false, autoStart = true) {
  let now = 0, frame;
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  const labels = [];
  const ctx = new Proxy({ fillText: name => labels.push(name), createLinearGradient: gradient, createRadialGradient: gradient },
    { get: (obj, name) => obj[name] ?? noop });
  const elements = {
    ocean: { clientHeight: 667, clientWidth: 375, getContext: () => ctx },
    home: { offsetHeight: 667 },
    emblem: { getBoundingClientRect: () => ({ height: 60, top: 172 }) },
    cargo: { hidden: true, style: { setProperty: noop }, offsetWidth: 155, offsetHeight: 44 },
    depth: { textContent: "0 m" },
  };
  const env = {
    PennPicks,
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
  if (autoStart) {
    scene.begin(noop);
    tick(1600);
  }
  return { scene, tick, labels, body:env.document.body, depth: elements.depth, cargo: elements.cargo };
}

test("Ben leaves the Locust Walk bench before the first prompt opens", () => {
  for (const reduced of [false,true]) {
    const {scene,tick,labels,body} = ocean(reduced,false);
    tick(16);
    assert.ok(labels.includes("Locust Walk"));
    assert.ok(labels.includes("Gazette"));
    let starts = 0;
    scene.begin(() => starts++);
    scene.begin(() => starts++);
    labels.length = 0;
    if (!reduced) {
      tick(690);
      assert.equal(starts,0);
      assert.equal(body.dataset.scene,"launch");
      assert.ok(!labels.includes("Locust Walk"));
      tick(860);
    } else tick(16);
    assert.equal(starts,1);
    assert.equal(body.dataset.scene,"play");
  }
});

test("the answer sinks and crosses every earlier gate before the score lands", () => {
  const { scene, tick, depth, cargo } = ocean();
  let total = 0, duration = 0;
  for (const { points } of tiers) {
    const gates = [], positions = new Set();
    let finished = 0, elapsed = 0, lastDepth = total * 10;
    scene.descend(total + points, "Penn", i => gates.push(tiers[i].points), () => finished++);
    assert.equal(cargo.hidden, false);
    assert.equal(cargo.textContent, "“Penn”");
    assert.equal(finished, 0);
    while (!finished && elapsed < 4700) {
      tick(16);
      elapsed += 16;
      const m = parseInt(depth.textContent, 10);
      assert.ok(m >= lastDepth && m <= (total+points)*10);
      positions.add(cargo.style.transform);
      lastDepth = m;
    }
    assert.equal(finished, 1);
    assert.ok(elapsed > Math.max(3000, duration));
    assert.ok(positions.size > 100);
    assert.ok(cargo.hidden);
    assert.deepEqual(gates, tiers.filter(t => t.points < points).map(t => t.points));
    total += points;
    assert.equal(depth.textContent, total * 10 + " m");
    duration = elapsed;
    scene.resetDive();
    tick(3000);
    assert.equal(depth.textContent, total * 10 + " m");
  }
});

test("fast-forward, a delayed frame and reduced motion each settle once", () => {
  for (const mode of ["skip", "delay", "reduce"]) {
    const { scene, tick, depth, cargo } = ocean(mode === "reduce");
    let count = 0;
    scene.descend(100, "Hare", () => {}, () => count++);
    if (mode === "skip") {
      tick(750);
      assert.ok(parseInt(depth.textContent, 10) < 1000);
      scene.completeDive();
    }
    if (mode === "delay") tick(5000);
    assert.equal(depth.textContent, "1000 m");
    assert.ok(cargo.hidden);
    scene.completeDive();
    tick(1000);
    assert.equal(count, 1);
    scene.resetDive();
    scene.descend(100, undefined, () => assert.fail("no gate for a skip"), () => count++);
    assert.equal(count, 2);
    assert.equal(depth.textContent, "1000 m");
  }
});
