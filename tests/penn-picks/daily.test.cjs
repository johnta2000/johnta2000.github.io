const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const src = ["week","answers","crew"].map(name =>
  fs.readFileSync(require.resolve("../../games/penn-picks/" + name + ".js"),"utf8")).join("\n");
const first = Date.parse("2026-12-22T05:00:00Z");
const day = 86400000;
const play = (now,hash="") => vm.runInNewContext(src +
  "\n;({game:PennPicks,crew:PennCrew,week:PennWeek,raw:PennWeek.select(new URLSearchParams(location.hash.slice(1))).set})", {
  URLSearchParams, location: {hash}, Date: class extends Date { static now(){return now;} },
});

test("Philadelphia midnight, daylight savings, and pinned links", () => {
  const {today} = play(first).week;
  assert.equal(today(first-1),2);
  assert.equal(today(first),3);
  for (const midnight of ["2026-12-23T05:00Z","2027-03-15T04:00Z","2027-11-08T05:00Z"]) {
    const t = Date.parse(midnight);
    assert.equal(today(t-1)+1,today(t));
    assert.equal(today(t+3600000),today(t));
  }
  assert.equal(play(first+day, "#crew="+"0".repeat(24)).game.rounds.length,5);
  assert.equal(play(first+day, "#set=2").game.rounds[0].id,"chem");
  assert.equal(play(first+day, "#set=3").game.rounds[0].id,"dollars");
  assert.equal(play(first+day, "#set=99").game.issue,"4");
  assert.equal(play(first+day).game.issue,"4");
});

test("seven distinct daily sets every week, with no repeats inside a week", () => {
  const sets = new Set();
  for (let w=0;w<7;w++) {
    const ids = new Set();
    for (let d=0;d<7;d++) {
      const {game} = play(first+(w*7+d)*day);
      assert.equal(game.rounds.length,7);
      assert.equal(game.seconds,25);
      assert.equal(game.maxScore,700);
      game.rounds.forEach(r=>ids.add(r.id));
      sets.add(game.rounds.map(r=>r.id).join("/"));
    }
    assert.equal(ids.size,49);
  }
  assert.equal(sets.size,49);
});

test("each alias, displayed answer and server-side point value agrees", async () => {
  const {scoreSummary,validateDive} = await import("../../_services/penn-picks/convex/scoring.js");
  for (let d=0;d<7;d++) {
    const {game,crew,raw} = play(first+d*day);
    game.rounds.forEach((r,i) => {
      assert.equal(raw[i].answers.length,5);
      assert.equal(new Set(r.entries.map(e=>e.points)).size,5);
      assert.equal(r.match("").answer,undefined);
      raw[i].answers.flat().forEach((names,j)=>{
        const answer = r.entries[j];
        for (const name of names.split("|")) assert.equal(r.match(name).answer,answer,r.id + " " + name);
        const local = game.rounds.map(()=>({name:"Skipped",points:0}));
        local[i] = answer;
        const picks = crew.encode(local);
        validateDive({issue:"2",name:"Ben",picks});
        assert.equal(crew.decode(picks)[i],answer);
        assert.equal(scoreSummary({picks}).score,answer.points);
      });
    });
  }
});
