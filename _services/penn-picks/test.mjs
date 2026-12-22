import { test } from "node:test";
import assert from "node:assert/strict";
import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "./convex/schema.js";
import game from "../../games/penn-picks/answers.js";

const db = () => convexTest(schema, {
  "./convex/_generated/api.js": () => ({}),
  "./convex/dives.js": () => import("./convex/dives.js"),
});
const api = anyApi.dives;
const key = i => ({ issue: game.issue, room: "f".repeat(24), id: i.toString(16).padStart(24,"0"), token: (100+i).toString(16).padStart(48,"0") });
const score = i => ({ ...key(i), name: "Pip " + i, picks: [0,-2,2,-1,1,0,0] });

test("Five separate devices only see their group after finishing", async () => {
  const t = db();
  assert.equal(await t.query(api.version,{}), "penn-picks-1");
  await Promise.all([1,2,3,4,5].map(i => t.mutation(api.finish,score(i))));
  const board = await t.query(api.list,key(1));
  assert.equal(board.length,5);
  for (const row of board) assert.deepEqual(Object.keys(row).sort(),["id","name","picks"]);
  assert.deepEqual(await t.query(api.list,key(6)),[]);
  assert.deepEqual(await t.query(api.list,{...key(1),room:"b".repeat(24)}),[]);
  await assert.rejects(t.query(api.list,{...key(1),token:key(2).token}));
  await assert.rejects(t.mutation(api.finish,{...score(1),token:key(2).token}));
  const retry = await t.mutation(api.finish,{...score(1),name:"Đạt",picks:[1,1,1,1,1,1,1]});
  assert.equal(retry.length,5);
  assert.deepEqual(retry.find(r=>r.id===key(1).id),{id:key(1).id,name:"Đạt",picks:score(1).picks});
});
test("Check each real answer list boundary, nicknames, room size and invalid input", async () => {
  const t = db(), last = game.rounds.map(r => r.entries.length-1);
  await t.mutation(api.finish,{...score(1),picks:last});
  for (let i=0;i<last.length;i++) {
    const picks=last.slice(); picks[i]++;
    await assert.rejects(t.mutation(api.finish,{...score(2),picks}));
  }
  for (const data of [{picks:[0,0]},{picks:[-3,0,0,0,0,0,0]},{picks:[0.5,0,0,0,0,0,0]},
    {name:" "},{name:"<script>"},{name:"a".repeat(17)},{issue:"3"},{id:"bad"},{total:500}]) {
    await assert.rejects(t.mutation(api.finish,{...score(2),...data}));
  }
  for (let i=2;i<=12;i++) await t.mutation(api.finish,score(i));
  assert.deepEqual(await t.mutation(api.finish,score(13)),{full:true});
  assert.equal((await t.query(api.list,key(1))).length,12);
});

import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { runInNewContext } from "node:vm";

test("ordinary game URL, five browsers, no manual merging or upload of friends’ answers", async () => {
  const t = db(), calls = [];
  let offline = false;
  const source = readFileSync(new URL("../../games/penn-picks/crew.js",import.meta.url),"utf8");
  function browser() {
    const data = new Map();
    const localStorage = {getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v)};
    const fetch = async (url,{body}) => {
      if (offline) throw Error("offline");
      const {path,args,format} = JSON.parse(body);
      assert.equal(format,"convex_encoded_json");
      assert.equal(args.length,1);
      calls.push(args[0]);
      const post = path==="dives:finish";
      assert.equal(url,"https://example-000.convex.cloud/api/"+(post?"mutation":"query"));
      const value = post ? await t.mutation(api.finish,args[0]) : await t.query(path==="dives:scores" ? api.scores : api.list,args[0]);
      return {ok:true,json:async()=>({status:"success",value})};
    };
    return (link="https://example.test/")=>runInNewContext(source+'\nPennCrew.open("https://example-000.convex.cloud")',
      {localStorage,location:new URL(link),crypto:webcrypto,PennPicks:game,fetch,
        AbortController,setTimeout,clearTimeout,atob,btoa,URLSearchParams});
  }
  const devices = Array.from({length:5},browser);
  const invite = devices[0]().url(false);
  const group = devices.map(open=>open());
  for (const [i,room] of group.entries()) {
    const name = ["Ana","Jay","Sam","Tia","Jay"][i];
    assert.equal(room.join(name),"");
    await room.sync();
    assert.equal(room.players.length,0);
    assert.equal(calls.length,i);
    room.record(name,game.rounds.map(r=>r.entries.find(e=>e.points===[60,85,10,60,100][i])));
    await Promise.all([room.sync(),room.sync()]);
    assert.equal(room.state,"live");
    assert.equal(room.url(true),invite);
    assert.equal(room.count,i+1);
    assert.deepEqual(Object.keys(calls[i]).sort(),["id","issue","name","picks","room","token"]);
  }
  assert.equal(new Set(calls.map(c=>c.token)).size,5);
  for (const room of group) {
    await room.sync();
    assert.equal(room.count,5);
    assert.deepEqual(Array.from(room.players,p=>p.score),[700,595,420,420,70]);
    assert.equal(new Set(room.players.map(p=>p.name)).size,5);
  }
  const watcher = browser()();
  const preview = await watcher.preview();
  assert.deepEqual(Array.from(preview,p=>p.score),[700,595,420,420,70]);
  assert.ok(preview.every(p=>!p.picks && !p.me));
  assert.deepEqual(Object.keys(calls.at(-1)).sort(),["issue","room"]);
  assert.equal(watcher.players.length,0);
  assert.equal((await browser()(invite.replace(group[0].room,"c".repeat(24))).preview()).length,0);
  const reloaded=devices[1](invite);
  assert.ok(reloaded.posted);
  assert.equal(reloaded.join("Jay"),"");
  offline=true;
  await reloaded.sync();
  assert.equal(reloaded.count,5);
  assert.equal(reloaded.state,"offline");
  assert.ok(reloaded.url(true).includes("scores="));
  assert.ok(!reloaded.url(true).includes(calls[1].token));
  offline=false;
  await reloaded.sync();
  assert.equal(reloaded.state,"live");
  assert.equal(reloaded.url(true),invite);
  assert.equal(reloaded.count,5);
  assert.equal(calls.at(-1).token,calls[1].token);
});

test("vintage dives remain separate from the new seven-prompt board", async () => {
  const t = db();
  const old = {...score(1),issue:"1",picks:[0,0,0,0,0]};
  await t.mutation(api.finish,old);
  assert.deepEqual(await t.query(api.list,key(1)),[]);
  await assert.rejects(t.mutation(api.finish,{...old,issue:"2"}));
  await assert.rejects(t.mutation(api.finish,{...score(2),issue:"1"}));
});

test("before playing, only names and totals are public, computed from every canonical answer", async () => {
  const {scoreSummary} = await import("./convex/scoring.js");
  game.rounds.forEach((round,i) => round.entries.forEach((entry,n) => {
    const picks=game.rounds.map((_,j) => j===i ? n : -1);
    assert.equal(scoreSummary({picks}).score,entry.points);
  }));
  const t = db(), {issue,room,id} = key(1);
  await t.mutation(api.finish,score(1));
  assert.deepEqual(await t.query(api.scores,{issue,room}),[{name:"Pip 1",id,score:50}]);
  await assert.rejects(t.query(api.scores,{issue,room:"invalid"}));
  assert.deepEqual(await t.query(api.scores,{issue:"1",room}),[]);
});


test("daily browser clients share today's board and keep past dives separate", async () => {
  const t = db();
  const scripts = ["week","answers","crew"].map(n =>
    readFileSync(new URL("../../games/penn-picks/"+n+".js",import.meta.url),"utf8")).join("\n");
  const storage = new Map();
  function player(day,hash="",store=storage) {
    const now = Date.UTC(2026,11,22+day,12);
    const { game,room } = runInNewContext(scripts +
      '\n;({game:PennPicks,room:PennCrew.open("https://example.convex.cloud")})', {
      URLSearchParams, location:{hash}, crypto:webcrypto, AbortController,setTimeout,clearTimeout,
      Date:class extends Date { static now(){return now;} },
      localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
      fetch:async (_,options)=>{
        const {path,args:[input]} = JSON.parse(options.body);
        const op = path.split(":")[1];
        const value = op === "finish" ? await t.mutation(api.finish,input) : await t.query(api[op],input);
        return {ok:true,json:async()=>({status:"success",value})};
      }
    });
    return {game,room};
  }
  const links = [];
  for (let day=0;day<7;day++) {
    const {game,room} = player(day);
    assert.equal(room.previous(),null);
    assert.equal((await room.preview()).length,0);
    if (day) assert.equal(room.name,"Ben");
    assert.equal(room.join("Ben"),"");
    room.record("Ben",game.rounds.map(r=>r.entries.at(-1)));
    await room.sync();
    assert.equal(room.state,"live");
    assert.equal(new URL(room.url(false)).hash,"");
    links.push(new URL(room.url(true)).hash);
    const friend = player(day,links[day],new Map());
    assert.equal((await friend.room.preview())[0].score,700);
    assert.equal(friend.room.join("Pip"),"");
    friend.room.record("Pip",friend.game.rounds.map(r=>r.entries[0]));
    await friend.room.sync();
    await room.sync();
    assert.equal(room.players.length,2);
    assert.equal(room.players[1].score,70);
    assert.equal(room.players[1].rank,2);
  }
  for (let day=0;day<7;day++) {
    const {room,game} = player(8,links[day]);
    assert.equal(game.issue,String(3+day));
    assert.ok(room.previous());
    assert.equal((await room.preview()).length,2);
  }
});
