// A small Schuylkill pit band. No recording, network request or autoplay.
// Melody adapted from William J. Goeckel's 1895 "The Red and Blue".
// https://penntoday.upenn.edu/news/celebrating-alma-maters-125-years-red-and-blue-and-hail-pennsylvania
const PennSound = (() => {
  const key = "penn-picks.sound";
  const Audio = window.AudioContext || window.webkitAudioContext;
  let enabled = true;
  try { enabled = localStorage.getItem(key) !== "off"; } catch {}
  let ctx, bus, noise, reed;
  const notes = [349.23, 440, 523.25, 698.46, 880];
  const voices = new Set();

  // Called directly from a player gesture, including tapping Dive in on iOS.
  function unlock() {
    if (!Audio || !enabled) return;
    try {
      if (!ctx) {
        ctx = new Audio();
        bus = ctx.createGain();
        bus.gain.value = .75;
        bus.connect(ctx.destination);
        reed = ctx.createPeriodicWave(new Float32Array(7),new Float32Array([0,1,.32,.24,.08,.04,.025]));
        noise = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i=0;i<samples.length;i++) samples[i] = Math.random()*2-1;
      }
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    } catch { /* Lack of audio support must never block play. */ }
  }

  function stop() {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const {source,amp} of voices) {
      if (amp.gain.cancelAndHoldAtTime) amp.gain.cancelAndHoldAtTime(now);
      else {
        const level = amp.gain.value;
        amp.gain.cancelScheduledValues(now);
        amp.gain.setValueAtTime(level,now);
      }
      amp.gain.setTargetAtTime(0,now,.007);
      source.stop(now+.035);
    }
    voices.clear();
  }
  function voice(source, output, at, duration, level, attack, hold = 0) {
    const amp = ctx.createGain();
    const gain = amp.gain;
    gain.value = 0;
    gain.setValueAtTime(0,at);
    gain.linearRampToValueAtTime(level,at+attack);
    if (hold) gain.linearRampToValueAtTime(level*.68,at+hold*duration);
    gain.exponentialRampToValueAtTime(.00004,at+duration);
    output.connect(amp);
    amp.connect(bus);
    const item = {source,amp};
    voices.add(item);
    source.onended = () => voices.delete(item);
    source.start(at);
    source.stop(at+duration+.01);
  }
  function tone(at,hz,duration,level,type="sine",to=hz,hold=0) {
    const o = ctx.createOscillator();
    if (type === "reed") o.setPeriodicWave(reed);
    else o.type = type;
    o.frequency.setValueAtTime(hz,at);
    if (to !== hz) o.frequency.exponentialRampToValueAtTime(to,at+duration*.78);
    voice(o,o,at,duration,level,hold ? .014 : .004,hold);
  }
  function wash(at,seconds,from,to,level,attack=.01) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = .85;
    filter.frequency.setValueAtTime(from,at);
    filter.frequency.exponentialRampToValueAtTime(to,at+seconds);
    source.connect(filter);
    voice(source,filter,at,seconds,level,attack);
  }
  function drop(at,freq,volume) {
    tone(at,freq,.16,volume,"sine",freq*1.85);
    tone(at+.01,freq*2,.075,volume*.18,"sine",freq*3.3);
  }

  // The chorus in F. Durations are in eighth notes. A short pickup at
  // launch leaves silence for typing. The complete phrase plays at the end.
  const opening = [
    [72,1],[72,3],[72,1],[72,2],[69,1.5],[70,.5],[72,3],[72,1],[72,3],[72,1],
  ];
  const refrain = [
    [72,2],[72,1.5],[72,.5],[72,1],[70,1],[69,1.5],[70,.5],[72,3],
    [67,1],[77,3],[72,1],[77,3],[72,1],[74,3],[69,1],[72,3.5],[67,1],
    [65,2],[72,1.5],[72,.5],[69,2],[70,2],[72,4],
  ];
  function band(now,full) {
    const unit = full ? .195 : .176;
    let t = now;
    for (const [pitch,beats] of full ? opening.concat(refrain) : opening) {
      const f = 440 * 2 ** ((pitch-69)/12);
      const len = beats*unit;
      tone(t,f,len*.94,.076,"reed",f,.72);
      tone(t,f*2.003,Math.min(.42,len*1.7),.031);
      tone(t+.012,f/2,len*.93,.033,"triangle",f/2,.7);
      t += len;
    }
    const chords = [
      [41,57,60],[48,57,65],[41,57,60],[48,55,58],
      [41,57,60],[48,55,58],[41,57,60],[46,58,62],
      [41,57,60],[46,58,62],[45,57,60],[48,55,58],[48,55,58],[41,57,60],
    ];
    chords.slice(0, full ? chords.length : 4).forEach(([root,third,fifth],i) => {
      const at = now+unit*(1+i*4+(i>=11 ? .5 : 0));
      const freq = p => 440 * 2 ** ((p-69)/12);
      tone(at,freq(root),unit*2.4,.068,"triangle",freq(root),.46);
      tone(at,130,.15,.047,"sine",54);
      const off = at+(i===13 ? 0 : 2*unit);
      for (const n of [third,fifth]) tone(off,freq(n),unit*1.5,.029,"reed",freq(n),.4);
      wash(off,.11,3600,1400,.04);
    });
  }
  function play(event,index=0) {
    if (!enabled || !ctx || !bus || document.hidden) return;
    try {
      const t = ctx.currentTime+.008;
      switch (event) {
        case "launch":
          stop();
          if (!index) band(t,false);
          wash(t+(index ? 0 : .68),.74,3200,280,.32,.046);
          for (let i=0;i<6;i++) drop(t+(index ? 0 : .68)+i*.062,230+(i*131)%391,.084);
          break;
        case "ready":
          stop();
          drop(t,565,.075);
          break;
        case "tick": tone(t,index===1 ? 880 : 659,.084,.052,"triangle"); break;
        case "retry": tone(t,277,.16,.06,"triangle",210); break;
        case "skip": drop(t,196,.064); break;
        case "timeout":
          tone(t,392,.28,.08,"triangle");
          tone(t+.13,294,.38,.074,"triangle");
          break;
        case "dive":
          wash(t,.84,1700,130,.25,.065);
          tone(t,460,.42,.075,"sine",98);
          [330,270,190].forEach((f,i)=>drop(t+.075+i*.115,f,.056));
          break;
        case "gate": drop(t,notes[index],.087); break;
        case "land": {
          const sequence = [[0,2],[1,2,3],[0,1,2,3],[0,1,2,3,4],[0,1,2,3,4,5]][index];
          sequence.forEach((n,i)=>{
            const f = notes[n] || 1046.5;
            tone(t+i*.066,f,.51,.088,"triangle");
            tone(t+i*.066,f*2.005,.28,.022);
          });
          if (index>=3) tone(t,174.61,.68,.075,"reed");
          break;
        }
        case "results": stop(); band(t,true); break;
        case "preview": band(t,false); break;
        case "on": drop(t,523,.086); break;
      }
    } catch { /* Effects are optional on older browsers. */ }
  }
  const controls = document.querySelectorAll("[data-sound]");
  function update() {
    for (const button of controls) {
      button.hidden = !Audio;
      button.setAttribute("aria-pressed",String(enabled));
      button.title = enabled ? "Mute sound" : "Turn on sound";
    }
  }
  for (const button of controls) button.onclick = () => {
    enabled = !enabled;
    try { localStorage.setItem(key,enabled ? "on" : "off"); } catch {}
    update();
    if (enabled) { unlock(); play(button.id === "home-sound" ? "preview" : "on"); }
    else stop();
  };
  update();
  document.addEventListener("visibilitychange",() => { if (document.hidden) stop(); });
  window.addEventListener("pagehide",stop);
  return { unlock, play, stop };
})();
