const test = require("node:test");
const assert = require("node:assert/strict");
const { rounds, tiers } = require("../../games/penn-picks/answers.js");

test("seven prompts, all scoring tiers and every displayed answer are playable", () => {
  assert.deepEqual(rounds.map(round => round.id), ["chem", "restaurant", "cart", "frat", "building", "library", "fling"]);
  for (const round of rounds) {
    assert.deepEqual([...new Set(round.entries.map(a => a.points))], [10, 30, 60, 85, 100]);
    for (const entry of round.entries) {
      assert.equal(round.match(entry.name).answer, entry, entry.name);
    }
    assert.equal(round.match("   ").answer, undefined);
    assert.equal(round.match("completely made up").answer, undefined);
  }
  assert.equal(tiers.at(-1).points * rounds.length, 700);
});

test("campus shorthand scores the same as full spellings", () => {
  const examples = [
    ["Prof. Joullie", "Madeleine Joullié"],
    ["White Dog", "The White Dog Cafe"],
    ["Don Memo's food truck", "Tacos Don Memo"],
    ["The Castle", "Psi Upsilon Fraternity House", "ΨΥ"],
    ["DRL", "d.r.l.", "David Rittenhouse Lab"],
    ["WIC", "Weigle Information Commons", "Weigle"],
    ["AAR", "All American Rejects", "The All-American Rejects"],
  ];
  examples.forEach((guesses, i) => {
    const full = rounds[i].match(guesses[1]).answer;
    assert.ok(full, guesses[1]);
    for (const guess of guesses) assert.equal(rounds[i].match(guess).answer, full, guess);
  });
});

test("typos require confirmation and unrelated guesses do not score", () => {
  const typo = rounds[4].match("Hunstman");
  assert.equal(typo.answer, undefined);
  assert.equal(typo.suggestion.name, "Huntsman Hall");
  assert.equal(rounds[0].match("DRL").answer, undefined);
  assert.equal(rounds[3].match("ZBB").suggestion, undefined);
  assert.equal(rounds[4].match("Huntsman or DRL").answer, undefined);
});
