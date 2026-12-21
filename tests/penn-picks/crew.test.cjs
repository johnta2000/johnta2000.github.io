const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const Crew = require("../../games/penn-picks/crew.js");
const game = require("../../games/penn-picks/answers.js");
const source = fs.readFileSync(require.resolve("../../games/penn-picks/crew.js"),"utf8");

function browser(blocked = false) {
  const store = new Map();
  const localStorage = {
    getItem(key) { if (blocked) throw Error("blocked"); return store.get(key) ?? null; },
    setItem(key,value) { if (blocked) throw Error("blocked"); store.set(key,value); },
  };
  return (link = "https://www.john-ta.com/games/penn-picks/") => {
    const env = { location: new URL(link), localStorage, PennPicks: game, crypto: webcrypto, URLSearchParams, atob, btoa };
    return vm.runInNewContext(source + "\nPennCrew.open()", env);
  };
}
const play = (room,name,tier) => {
  assert.equal(room.join(name),"");
  room.record(name, game.rounds.map(r => r.entries.find(p => p.points === tier)));
};
test("a five-person group merges independent dives, preserves ties and counts each first play once", () => {
  const browsers = Array.from({length:5},() => browser());
  const invitation = browsers[0]().url(false);
  assert.ok(!invitation.includes("scores"));
  const links = browsers.map((open,i) => {
    const room = open(invitation);
    play(room,["John","Alex","Zoë","Đạt","Pip 🐿"][i],[85,30,60,30,10][i]);
    return room.url(true);
  });
  let board;
  for(const link of [...links, ...links.reverse()]) board = browsers[0](link);
  assert.equal(board.count,5);
  assert.deepEqual(Array.from(board.players,p => p.score), [595,420,210,210,70]);
  assert.deepEqual(Array.from(board.players,p => p.rank), [1,2,3,3,5]);
  assert.equal(board.players[0].me,true);
  assert.equal(Crew.overlap(board.players,0),"Only you picked this.");
  assert.equal(board.join("aLeX").length > 0,true);
  play(board,"John",100);
  assert.equal(board.players[0].score,595);
  assert.equal(browsers[0]().name,"John");
  assert.equal(browsers[0]().count,5);
  assert.equal(browsers[0]().url(false),invitation);
  const other = browsers[3](board.url(true));
  assert.equal(Crew.overlap(other.players,0),"You matched Alex.");
  assert.equal(other.players.find(p => p.me).name,"Đạt");
  const newMember = browser()(board.url(true));
  assert.equal(newMember.players.length,0);
  assert.equal(newMember.mine(),undefined);
  assert.equal(newMember.count,5);
});

test("invalid or overlong results are ignored and a link cannot replace my own score", () => {
  const open = browser(), first = open();
  play(first,"Ana",30);
  const rows = [
    {id:first.id,name:"Pretender",picks:[0,0,0,0,0,0,0]},
    {id:"a".repeat(24),name:"Ghost",picks:[1,1,1,1,1,1,9999]},
    {id:"b".repeat(24),name:"<b>fake</b>",picks:[0,0,0,0,0,0,0]},
  ];
  const room = open(first.url(false) + "&scores=" + Crew.pack(rows));
  assert.equal(room.count,1);
  assert.equal(room.players[0].score,210);
  assert.equal(room.name,"Ana");
  for (const bad of ["%%%%","ABC","x".repeat(4200),btoa("null"),btoa('[{}]')]) {
    assert.deepEqual(Crew.unpack(bad),[]);
  }
  for (const bad of ["   ","\u200b","A".repeat(17),"\u202eJoe"]) assert.equal(Crew.nickname(bad),"");
  assert.equal(Crew.nickname("  Alex    T.  "),"Alex T.");
});

test("answer comparisons use canonical answers and distinguish skipped questions", () => {
  const answer = game.rounds[0].match("Joullie").answer;
  assert.equal(answer,game.rounds[0].match("Prof. Joullié").answer);
  const index = game.rounds[0].entries.indexOf(answer);
  const players = Crew.standings(["a","b"].map(id => ({id,name:id,picks:[index,-1,-2,0,1,0,1]})),"a");
  assert.equal(Crew.overlap(players,0),"Everyone picked the same answer.");
  assert.equal(Crew.overlap(players,1),"Nobody got this one.");
  assert.equal(players[0].picks[2].name,"Time’s up");
});

test("different invitations keep scores separate and blocked storage still supports sharing", () => {
  const open = browser();
  const original = open();
  play(original,"Pip",60);
  const separate = open("https://www.john-ta.com/games/penn-picks/#crew="+"f".repeat(24)+"&set=2");
  assert.equal(separate.count,0);
  assert.equal(separate.name,"Pip");
  const temporary = browser(true)(original.url(true));
  play(temporary,"Sam",85);
  assert.equal(temporary.persistent,false);
  assert.equal(open(temporary.url(true)).count,2);
});

test("a player who started separately can join with their original dive", () => {
  const open = browser();
  const a = open(), b = browser()("https://www.john-ta.com/games/penn-picks/#crew="+"b".repeat(24)+"&set=2");
  play(a,"Sam",30);
  play(b,"Bea",60);
  const invited = open(b.url(true));
  assert.equal(invited.count,1);
  assert.equal(invited.players.length,0);
  assert.ok(invited.previous());
  assert.equal(invited.join("Sam"),"");
  assert.deepEqual(Array.from(invited.players,p=>p.score),[420,210]);
});

test("a legacy result link opens the five-question edition and current invites pin the new one", () => {
  const answers = fs.readFileSync(require.resolve("../../games/penn-picks/answers.js"),"utf8");
  const legacy = "#crew="+"a".repeat(24);
  const select = hash => vm.runInNewContext(answers+"\nPennPicks",{URLSearchParams,location:{hash}});
  for (const hash of [legacy,legacy+"&scores=foo","#set=1"]) {
    const set = select(hash);
    assert.equal(set.issue,"1");
    assert.equal(set.rounds.length,5);
    assert.equal(set.seconds,25);
    assert.equal(set.maxScore,500);
  }
  const live = select(new URL(browser()().url(false)).hash);
  assert.equal(live.issue,"2");
  assert.equal(live.rounds.length,7);
  assert.equal(live.seconds,25);
  assert.equal(live.maxScore,700);
});

test("the main URL keeps an existing player's first score, even from the old random rooms", () => {
  const device = browser();
  const old = device("https://www.john-ta.com/games/penn-picks/#crew="+"d".repeat(24)+"&set=2");
  play(old,"Sam",30);
  const main = device();
  assert.notEqual(old.room,main.room);
  assert.equal(main.id,old.id);
  assert.equal(main.name,"Sam");
  assert.equal(main.players[0].score,210);
  assert.equal(main.players[0].me,true);
});

test("paste a shared message, a friend's old link and duplicates into one board", async () => {
  const home = browser(), me=home(), other=browser()();
  play(me,"Pip",30);
  play(other,"Jay",60);
  const old = browser()("https://www.john-ta.com/games/penn-picks/#crew="+"e".repeat(24)+"&set=2");
  play(old,"Zoe",85);
  assert.ok(me.addScores(old.url(false)));
  assert.match(me.addScores(old.url(true).replace("set=2","set=1")),/another set/);
  assert.ok(me.addScores("https://example.com/#crew=wrong"));
  assert.equal(me.count,1);
  assert.equal(me.addScores("Jay · Penn Picks #2 · 420/700 pts\n"+other.url(true)+"\n"+old.url(true)+"."),"");
  assert.deepEqual(Array.from(home().players,p=>p.score),[595,420,210]);
  assert.match(me.addScores(other.url(true)),/already/);
  const spectator = browser()(me.url(true));
  assert.equal(spectator.players.length,0);
  const preview = await spectator.preview();
  assert.deepEqual(Array.from(preview,p=>p.score),[595,420,210]);
  assert.ok(preview.every(p=>!("picks" in p)));
});
