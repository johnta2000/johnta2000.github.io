const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const source = fs.readFileSync(require.resolve("../../games/penn-picks/sound.js"),"utf8");

function audioRig(storage = new Map(),supported = true) {
  const sounds = [], handlers = {};
  const controls = ["home-sound","sound"].map(id=>({
    id, setAttribute(name,value) { this[name] = value; },
  }));
  const localStorage = {getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
  const document = {hidden:false,querySelectorAll:()=>controls,addEventListener:(k,f)=>handlers[k]=f};
  const param = () => ({
    setValueAtTime(v,t) { this.value=v; },
    setTargetAtTime(){}, cancelAndHoldAtTime(){}, linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},
  });
  const node = type => ({
    type,frequency:param(),gain:param(),Q:{},connect(){},setPeriodicWave(){this.type="reed";},
    start(t) {this.startTime=t; sounds.push(this);},stop(t){this.endTime=t;},
  });
  let created=0, resumed=0;
  class Context {
    constructor() { created++; this.sampleRate=8000; this.currentTime=0; this.state="suspended"; }
    resume(){resumed++;this.state="running";return Promise.resolve();}
    createGain(){return node();}
    createPeriodicWave(){return {};}
    createBuffer(){return {getChannelData:()=>new Float32Array(8000)};}
    createOscillator(){return node("tone");}
    createBufferSource(){return node("noise");}
    createBiquadFilter(){return node();}
  }
  const window={AudioContext:supported ? Context : undefined, addEventListener:(k,f)=>handlers[k]=f};
  const audio=vm.runInNewContext(source+"\nPennSound",{window,document,localStorage});
  return {audio,controls,sounds,document,handlers,get created(){return created;}, get resumed(){return resumed;}};
}
test("no autoplay, then a splash in time with Ben and a longer finish",()=>{
  const r=audioRig();
  assert.equal(r.created,0);
  assert.ok(r.controls.every(b=>b["aria-pressed"]==="true"));
  r.audio.unlock();
  r.audio.play("launch",false);
  assert.equal(r.created,1);
  assert.equal(r.resumed,1);
  const short=r.sounds.filter(s=>s.type==="reed").length;
  assert.ok(short>=10);
  assert.ok(r.sounds.some(s=>s.type==="noise" && Math.abs(s.startTime-.68)<.02));
  r.audio.play("ready");
  assert.ok(r.sounds.filter(s=>s.type==="reed").every(s=>s.endTime<.04));
  r.sounds.length=0;
  r.audio.play("results");
  assert.ok(r.sounds.filter(s=>s.type==="reed").length>short*2);
  assert.ok(r.sounds.every(s=>s.startTime>=0 && s.endTime>s.startTime && s.endTime<13));
  r.document.hidden=true;
  r.handlers.visibilitychange();
  assert.ok(r.sounds.every(s=>s.endTime<.04));
});
test("mute stops every voice, syncs both buttons and persists after reload",()=>{
  const store = new Map(), r=audioRig(store);
  r.audio.unlock();
  r.audio.play("results");
  r.controls[1].onclick();
  assert.ok(r.sounds.every(s=>s.endTime<.04));
  assert.ok(r.controls.every(b=>b["aria-pressed"]==="false"));
  const again=audioRig(store);
  again.audio.unlock();
  again.audio.play("launch",false);
  assert.equal(again.created,0);
  again.controls[0].onclick();
  assert.equal(again.created,1);
  assert.ok(again.sounds.some(s=>s.type==="reed"));
  const silent=audioRig(store,false);
  assert.ok(silent.controls.every(b=>b.hidden));
  silent.audio.unlock();
  silent.audio.play("gate",0);
  assert.equal(silent.sounds.length,0);
});
test("the deeper landings get more notes and the short cues all play",()=>{
  const r=audioRig();
  r.audio.unlock();
  for (const name of ["tick","skip","retry","dive","gate","timeout"]) {
    r.sounds.length=0;
    r.audio.play(name,1);
    assert.ok(r.sounds.length,name);
  }
  let last=0;
  for(let i=0;i<5;i++){
    r.sounds.length=0;
    r.audio.play("land",i);
    assert.ok(r.sounds.length>last);
    last=r.sounds.length;
  }
});
