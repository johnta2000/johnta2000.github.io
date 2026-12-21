// A single camera follows Pip. Scenery moves in world space as answers add depth.
const Ocean = (() => {
  const $ = id => document.getElementById(id);
  const canvas = $("ocean");
  const ctx = canvas.getContext("2d");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const TAU = Math.PI * 2;
  const sin = Math.sin, cos = Math.cos;
  const clamp = n => Math.min(1, Math.max(0, n));
  function ease(n) {
    const x = clamp(n);
    return x*x*(3-2*x);
  }
  const mix = (a,b,k) => a + (b-a)*k;
  const ink = "#102644", fur = "#eda965", cream = "#fff2d9", red = "#ba233b";
  const { tiers, metersPerPoint } = PennPicks;
  const cargo = $("cargo");
  let w, h, ratio, horizon, scale, flight, launchTime, entered;
  let depth = 0, descent, pixels, anchor = .27, promptTime = 0, startLine = .27;
  let swimmer, origin, reward, card, finalPip;
  const mono = 'ui-monospace, "SFMono-Regular", Consolas, monospace';
  let frame, splash = [], clock = 0, last, phase = "surface";
  const paths = new Map();

  function paint(fill, stroke, width, path) {
    if (fill) { ctx.fillStyle = fill; path ? ctx.fill(path, "evenodd") : ctx.fill(); }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      path ? ctx.stroke(path) : ctx.stroke();
    }
  }
  function shape(d, fill, stroke = ink, width = 3.2) {
    if (!paths.has(d)) paths.set(d, new Path2D(d));
    paint(fill, stroke, width, paths.get(d));
  }
  function oval(x, y, rx, ry, fill, stroke, width = 3) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    paint(fill, stroke, width);
  }
  function local(x, y, scale, angle = 0) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    ctx.rotate(angle);
  }
  function tintRGB(a,b,t) { return a.map((v,i)=>mix(v,b[i],t)); }
  function tint(a,b,t) { return "rgb(" + tintRGB(a,b,t).map(Math.round).join(",") + ")"; }
  function gradient(y0,y1,a,b) {
    const g = ctx.createLinearGradient(0,y0,0,y1);
    g.addColorStop(0,a);
    g.addColorStop(1,b);
    return g;
  }

  // Independent joints keep the fins paddling, with a small lag in the tail.
  function pip(x, y, size, angle, t, stroke, onRing, wave) {
    local(x, y, size, angle);
    local(26, 26, 1, .09 * sin(t*2.6-.7) + stroke*.48);
    shape("M-5 14C45 23 72-9 61-45Q46-79 65-79C46-106 9-91 13-60C15-35 38-26-6-13Z",fur);
    shape("M6 9Q48 2 35-40C20-77 35-86 51-84C29-75 49-55 53-34Q61-1 6 9",cream,null);
    shape("M24-58Q22-75 36-78M42-9Q52-19 45-40",null,ink,2.2);
    ctx.restore();
    for (const side of [-1,1]) {
      local(14*side, 34, 1, -side*.21+.32*sin(t*5+side*1.6)*(1-onRing));
      ctx.scale(side,1);
      shape("M-5 0L-6 17L11 17L8 0Z",fur);
      shape("M-6 12Q4 16 11 10L24 22Q12 31-6 28Q-11 22-6 12Z","#244374");
      shape("M0 18L-1 25M8 17L14 23",null,"#8bc4ec",2.2);
      ctx.restore();
    }
    shape("M-23-1Q-36 9-30 38Q-1 47 30 38Q36 11 23-1Z",red);
    shape("M-26 33Q0 40 26 33",null,cream,2.4);
    shape("M-10 9H5L10 14V20L5 25H-1V28H2V31H-10V27H-7V13H-10ZM-1 14V20H4V14Z",cream,null);
    for (const side of [-1,1]) {
      const paddle = .43 + sin(t*4+side)*.31;
      local(25*side,9,1,-side*(paddle*(1-onRing)+onRing*.13+1.87*stroke+(side<0?wave:0)));
      ctx.scale(side,1);
      shape("M-3 14Q-5 26 4 26Q14 25 10 14Z",fur);
      shape("M-4-7Q10-8 11 13L-5 16L-8 8",red);
      shape("M-3 10L8 8",null,cream,2.3);
      ctx.restore();
    }

    local(0, 0, 1, .045*sin(t*2.9)+.1*onRing*sin(t*1.7));
    shape("M-34-43Q-45-63-36-67Q-28-70-15-55Q0-60 15-55Q28-70 36-67Q45-63 34-43Q41-35 41-25C54 13-54 13-41-25Q-41-35-34-43Z",fur);
    shape("M-32-50Q-36-55-35-61L-24-54M24-54L35-61Q36-55 32-50","#df7857",null);
    shape("M-12-56Q-8-62 0-63L-1-58Q7-63 12-61L9-56",fur);
    oval(0,-14,38,15,cream);
    // Dive mask, glass and the two white lens reflections.
    shape("M-41-35L40-35L40-25L-41-25Z",red);
    shape("M-36-36Q-35-44-26-44Q0-48 26-44Q35-44 36-36L35-25Q34-16 22-16H11Q4-17 0-22Q-4-17-11-16H-22Q-34-16-35-25Z","#66dced");
    shape("M-31-35Q-29-41-9-40H9Q29-41 31-35Q34-21 22-20H11Q4-21 0-26Q-4-21-11-20H-22Q-34-21-31-35","#ceeff0",null);
    const blink = Math.abs(sin(t*.96)) < .06 ? .12 : 1;
    for (const side of [-1,1]) {
      oval(17*side,-30,4.3,6.2*blink,ink);
      if (blink===1) oval(17*side+1,-32,1.5,1.5,"#fff");
      oval(27*side,-12,4.8,2,"#ec8978");
    }
    shape("M-26-36l4-3M22-36l3-2",null,"#fff",2.7);
    shape("M-4-17Q0-19 4-17Q3-14 0-14Q-3-14-4-17",ink,ink,2);
    shape("M-7-10Q-3-6 0-12Q3-6 7-10",null,ink,2.5);
    ctx.restore();
    ctx.restore();
  }

  function tube(x,y,s,angle,front) {
    local(x,y,s,angle);
    // Ellipse in two passes so Pip actually sits inside the ring.
    const start = front ? 0 : Math.PI;
    for (const [width,color] of [[23,ink],[17,"#fff7e7"],[17,"#e34048"]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.lineCap = "butt";
      ctx.beginPath();
      if (color === "#e34048") {
        for (const a of [0,Math.PI/2,Math.PI]) {
          const p = start+Math.max(0,a-.36);
          ctx.moveTo(52*cos(p),13*sin(p));
          ctx.ellipse(0,0,52,13,0,p,start+Math.min(Math.PI,a+.36));
        }
      } else ctx.ellipse(0,0,52,13,0,start,start+Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  function sky(y,t) {
    ctx.fillStyle = gradient(0,Math.max(1,y),"#b5e8ff","#fafff8");
    ctx.fillRect(0,0,w,y+20);
    const s = Math.min(1.25,w/850+.13,h/580);
    for (const [x,level,k] of [[.10,.32,.95],[.85,.54,.72],[.65,.105,.45],[.25,.68,.48]]) {
      local(w*x+sin(t*.1+x*11)*24,y*level,k*s);
      shape("M-78 0Q-72-12-42-12C-46-35-19-44-7-34C8-63 55-47 50-16Q75-19 80 0Z","#ffffffaa",null);
      ctx.restore();
    }
    for (let i=0;i<3;i++) {
      local(w*(.73+i*.032)+sin(t*.18)*14,y*.32+i%2*13+4*sin(t+i),s*(1-i*.14),-.18);
      const a=5+sin(t*2.4+i)*2.6;
      ctx.beginPath();ctx.moveTo(-10,-a);ctx.quadraticCurveTo(-3,-a,0,0);ctx.quadraticCurveTo(3,-a,10,-a);paint(null,"#4c809b",2);
      ctx.restore();
    }
    // University City rooftops on one bank, a Philadelphia skyline on the other.
    local(0,y+4,s);
    shape("M0 0V-51H39V-33H65V-71L80-89V-102H85V-89L103-71V-50H133V-68L146-114L159-68V-49H209V-68H228V-52H251V-23H288V-13H345V0Z","#91cbd8",null);
    shape("M0 0V-26Q21-55 41-25Q56-53 86-28Q108-71 137-22Q152-39 175-24Q191-48 225-21L336 0Z","#67b3c9",null);
    ctx.restore();
    local(w,y+4,s);
    shape("M0 0V-57H-35V-32H-51V-88H-68V-69H-77V-113H-83V-131H-89V-113H-101V-41H-115V-82H-120L-130-115L-140-82H-145V-35H-150V-70L-162-94L-174-70V-30H-180V-49H-202V-19H-214V-34H-230V-15H-300V0Z","#91cbd8",null);
    shape("M0 0V-31H-70V-22H-140V-32H-164V-20H-202L-308 0Z","#67b3c9",null);
    ctx.restore();
  }

  function wave(y,t,amp,phase,fill,line) {
    ctx.beginPath();
    for (let x=-10;x<=w+11;x+=7) {
      const height = y+amp*(sin(x*.025+t*1.45+phase)+.56*sin(x*.039-t*1.8));
      if (x===-10) ctx.moveTo(x,height);
      else ctx.lineTo(x,height);
    }
    if (line) paint(null,line,3.5);
    ctx.lineTo(w+12,h+5);ctx.lineTo(-10,h+5);ctx.closePath();paint(fill);
  }

  function fish(x,y,size,dir,t,color) {
    local(x,y,size,.08*sin(t*2+x*.02));
    ctx.scale(dir,1);
    oval(0,0,11,4.7,color);
    ctx.scale(1+.15*sin(t*7+y),1);
    shape("M-8 0L-17-6L-16 6Z",color,null);
    ctx.restore();
  }

  function jelly(x,y,s,t,color) {
    local(x,y,s);
    for (let j=-1;j<=1;j++) {
      const bend=6*sin(t*2+j);
      ctx.beginPath();ctx.moveTo(j*11,0);ctx.bezierCurveTo(j*11+bend,16,j*11-bend*1.7,23,10*j+bend,36);
      paint(null,color,2);
    }
    ctx.scale(1+.08*sin(t*2),1-.12*sin(t*2));
    shape("M-21 0C-21-34 21-34 21 0Q15 8 10 1Q5 8 0 1Q-5 8-10 1Q-15 8-21 0",color,"#ffffff",1.6);
    oval(-6,-12,4,2,"#ffffffbe");
    ctx.restore();
  }

  function boat(y,t,alpha) {
    local(w*.29,y-3+3*sin(t*1.6),Math.min(w/850,.95),.04*sin(t*1.5));
    ctx.globalAlpha=alpha;
    shape("M-48-14H51L35 3H-35ZM-26-15V-33H16V-15ZM-33-38H23V-32H-33Z",ink,null);
    shape("M-19-28H-10V-18H-19ZM-3-28H6V-18H-3Z","#98ddeb",null);
    shape("M-1-38V-79",null,ink,4);
    local(-3,-78,1,.07*sin(t*3));
    shape("M0 0L-43 10L0 21Z","#e43150",null);
    ctx.fillStyle="#fff";ctx.font="bold 15px Georgia";ctx.fillText("P",-18,16);
    ctx.restore();
    ctx.restore();
  }

  const regions = [
    [0,[22,72,110]], [120,[22,79,123]], [350,[13,42,78]], [500,[6,20,40]],
    [850,[7,18,34]], [1200,[16,23,56]], [1800,[14,42,68]], [2600,[9,19,44]],
    [3400,[27,19,60]], [4300,[8,20,43]], [5200,[6,12,32]],
  ];
  function waterColor(z) {
    let i=1;
    while (i<regions.length-1 && regions[i][0]<z) i++;
    const [start,a]=regions[i-1], [end,b]=regions[i];
    return tintRGB(a,b,clamp((z-start)/(end-start)));
  }

  function kelp(x,y,len,t) {
    if (y<0 || y-len>h) return;
    local(x,y,len/315);
    const opacity=ctx.globalAlpha;
    for(let j=0;j<20;j++) {
      ctx.globalAlpha=opacity*ease(j/6);
      const sway=9*sin(t*.85+j*.12)*j/20;
      local(sway,-j*15,1-j*.017,.07*sin(t+.2*j));
      ctx.fillStyle="#020f20";ctx.fillRect(-3,-17,6,23);
      for (const dir of [-1,1]) {
        ctx.scale(dir,1);
        shape("M0 0Q10-27 31-34Q31-15 0 3Z","#020f20",null);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function underwater(y,t,travel,submerged) {
    const d=clamp(depth/520);
    const sea=ctx.createLinearGradient(0,0,0,h);
    for (let i=0;i<=8;i++) {
      const f=i/8;
      const z=(f*h-y)/pixels;
      const bright=tintRGB([9,148,176],[6,75,125],clamp((f*h-y)/Math.max(1,h-y)));
      sea.addColorStop(f,tint(bright,waterColor(z),submerged));
    }
    if (y>-22) wave(y,t,submerged>.99?3:6,1,sea,submerged>.99?null:"#faffff");
    else { ctx.fillStyle=sea; ctx.fillRect(0,0,w,h); }
    ctx.save();
    ctx.beginPath();ctx.rect(0,Math.max(0,y+8),w,h);ctx.clip();
    const light=gradient(Math.max(y,0),h,"rgba(169,255,248,"+((.12-submerged*.055)*(1-d))+")","rgba(145,247,255,0)");
    for (const x of [.03,.1,.31,.78,.83,1]) {
      local(w*x+sin(t*.45+x*6)*24,Math.max(y,0),1,.26+.02*sin(t*.7));
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(36,0);ctx.lineTo(128,h);ctx.lineTo(-45,h);ctx.closePath();
      paint(light);ctx.restore();
    }

    // The fixed kelp beds give the moving camera a reference in the foreground.
    ctx.globalAlpha=.57*submerged;
    for (let z=520;z<=5700;z+=620) {
      for(const side of [-1,1]) {
        const edge=side<0?w:0;
        for(let i=0;i<3;i++) {
          const len=h*(.32+.23*sin(z+i*11+side));
          kelp(edge+side*w*(.04+.049*i),y+(z+i*9)*pixels,len,t+i*.5);
        }
      }
    }
    // Schools move a little slower than the ruler. Deep water gets bioluminescent.
    for (let i=0;i<7;i++) {
      const side=i%2?1:-1;
      const x=((w*(.131+i*.371)+t*(12+i)*side)%(w+300)+w+300)%(w+300)-110;
      const cy=h+50-((.24+i*.273)*h+travel*.61)%(h+100);
      const edge=clamp((Math.abs(x-w/2)-Math.min(w*.24,220))/110);
      ctx.globalAlpha=.1+.32*edge+.29*submerged-d*.25;
      for(let j=0;j<5;j++) fish(x-side*j*34,cy+sin(j*4+i+t*1.25)*9+j%2*17,
        (.52+i*.088)*(1-.09*j),side,t+i+j,depth>1250 && i%3===1?"#59ccc9":"#010d1f");
    }
    if(depth>380) {
      for(let i=0;i<4;i++) {
        const cy=h+70-((travel*.72+i*(h+160)*.29+t*8)%(h+160));
        ctx.globalAlpha=clamp((depth-380)/240)*(w<640 ? .18:.38);
        jelly(w*[.08,.9,.18,.84][i]+sin(t*.7+i)*12,cy,.56+.17*i,t+i,"#b091ff");
      }
    }
    for (let i=0;i<Math.min(200, w*.22);i++) {
      const x=(i*.618034%1)*w+9*sin(t*.61+i*2);
      const py=h+12-((i*89.31+t*(8+i%8)+travel*(.42+.16*(i%5)))%(h+24));
      const k=i%5;
      ctx.globalAlpha= (.19+.12*sin(i+t))*(Math.abs(x-w/2)<Math.min(w*.31,235) ? .55 : 1.4);
      if (k===2 && (i%3===0 || !submerged)) {
        const r=2+i%5;
        oval(x,py,r,r,"#b0fdff24","#c5fcff",1);
        oval(x-r*.36,py-r*.37,r*.22,r*.22,"#fff");
      } else oval(x,py,.65+k*.2,.65+k*.2,"#c4faff");
    }
    if (y>-20 && submerged<1) {
      ctx.globalAlpha=1-submerged;
      for(let i=1;i<15;i++) {
        const x=w*(i*.38196%1)+sin(t+i)*19;
        if(Math.abs(x-w/2)>95) oval(x,y+12+i%6*6+3*sin(t+i),6+i%4*7,1.4,"#c6feff85");
      }
    }
    ctx.restore();
  }

  // Labels on the right measure the whole dive. Horizontal gates measure only
  // this answer, so they start again at the player's previous depth.
  function ruler(y,run) {
    const narrow=w<640;
    const pin=run?.done?run.from:depth;
    const pinY=y+pin*pixels;
    const x=w-(narrow?5:14);
    ctx.save();
    ctx.fillStyle="#a1c9e669";
    ctx.fillRect(x,Math.max(y,0),1,h);
    ctx.font="600 "+(narrow?10:12)+"px "+mono;
    ctx.textAlign="right";ctx.textBaseline="middle";
    const step=pixels<1.25?20:10;
    for(let z=Math.max(0,Math.ceil(-y/pixels/step)*step);z*pixels+y<h;z+=step) {
      const line=y+z*pixels;
      const long=z%100===0;
      ctx.fillStyle=long?"#bcdff885":"#bcdff845";
      ctx.fillRect(x,line,long?-13:-5,1);
      if (long && Math.abs(line-pinY)>19) ctx.fillText(z+"m",x-18,line);
    }
    if(pinY>0) {
      ctx.fillStyle="#ff6685";
      ctx.fillRect(x-18,pinY,22,2);
      if (w>=490 || !run || run.done) ctx.fillText("YOU",x-22,pinY);
      oval(x,pinY,3,3,"#ff6685");
    }
    ctx.restore();
  }

  function gates(run) {
    const fade=ease((run.elapsed-.12)/.32)*(1-ease((run.landed-.04)/.24));
    if (!fade) return;
    const edge=Math.min(102,w*.075);
    ctx.save();
    ctx.setLineDash([3,5]);ctx.lineCap="butt";
    ctx.font="bold "+(w<580?11:14)+"px "+mono;
    ctx.textAlign="right"; ctx.textBaseline="bottom";
    for (const [i,tier] of tiers.entries()) {
      const y=anchor*h+(tier.points*metersPerPoint-run.travel)*pixels;
      if (y<0 || y>h+30) continue;
      const age=run.elapsed-run.passed[i];
      const reached=i<run.passed.length;
      // A tilted or bobbing tag can touch the line just before its center.
      const contact=run.elapsed>.7 && tier.points<=run.points && y<=run.tagY+3;
      const flash=reached?1-ease(age/.52):contact?1:0;
      const color=flash>.67?"#ffffff":tier.color;
      ctx.globalAlpha=fade*(reached || contact ? .72+.28*flash : .58);
      ctx.shadowColor=color;ctx.shadowBlur=flash*14;
      ctx.beginPath();ctx.moveTo(edge,y);ctx.lineTo(w-edge,y);
      paint(null,reached || contact ? color : "#bed6ef",reached || contact ? 2+flash : 1);
      ctx.fillStyle=reached || contact ? color : "#c1daf2";
      const label=tier.label.toUpperCase()+" · "+tier.points;
      // On phones the answer spans the center. Put the name above its path.
      if (w<700) {
        ctx.textAlign="left";
        ctx.fillText(label,edge-8,y-(card.height*.5+37));
      } else ctx.fillText(label,w-edge,y-6);
    }
    ctx.restore();
  }

  function advance(now,skip=false) {
    const run=descent;
    run.elapsed=skip ? run.duration+1.5 : Math.max(0,(now-run.began)/1000);
    const u=clamp(run.elapsed/run.duration);
    // A gentle rock for short falls, a longer accelerating plunge for rare ones.
    const progress=run.points===10 ? ease(u) : u<.5 ? 4*u**3 : 1-4*(1-u)**3;
    run.travel=run.points*metersPerPoint*progress;
    depth=run.from+run.travel;
    run.landed=run.elapsed-run.duration;
    // Move the tracking point down as Pip gathers speed, then lock the
    // camera to the answer so the marker and the depth readout agree.
    anchor=run.points===10 ? mix(run.start,.41,ease(u)) : mix(run.start,.46,ease(run.travel/185));
    const whole=Math.floor(depth);
    if (whole!==run.shown) {
      run.shown=whole;
      $("depth").textContent=whole+" m";
    }
    // Record all crossings even when the device drops a frame.
    while (run.passed.length<tiers.length && tiers[run.passed.length].points*metersPerPoint<=run.travel) {
      const i=run.passed.length;
      run.passed.push(run.elapsed);
      if (!skip && run.landed<.1 && tiers[i].points!==run.points) run.crossed(i);
    }
    if (run.landed>=.24 && run.done) {
      const done=run.done;
      run.done=null;
      cargo.hidden=true;
      done(skip);
      reward=$("emblem").getBoundingClientRect();
    }
  }

  function sparkle(x,y,r,color) {
    local(x,y,r);
    shape("M0-1Q.12-.1.8 0Q.12.1 0 1Q-.12.1-.8 0Q-.12-.1 0-1",color,null);
    ctx.restore();
  }

  function puff(x,y,r) {
    oval(x,y,r,r,"#a9e8ff15","#c4f5ffb8",1);
    oval(x-r*.28,y-r*.41,r*.22,r*.14,"#f0ffff");
  }

  // A plume of tiny bubbles shears sideways as the answer sways, then keeps
  // rising through the score reveal after the answer stops moving.
  function plume(run,x,y,t) {
    ctx.save();
    for (let i=0;i<92;i++) {
      const f=(i*.618+run.elapsed*.56+run.travel*.0013)%1;
      const age=f*.98;
      if (run.elapsed<age || run.landed>age+.16) continue;
      const bx=x+(12+f*47)*sin(i*58+f*2)+16*sin(t*3+i+f*6)*f;
      const by=y-card.height*.45-f*(125+135*run.points/100+42*cos(i));
      const r=1.35+i%5*.8;
      ctx.globalAlpha=(1-f)*.89;
      puff(bx,by,r);
    }
    ctx.restore();
  }

  function acorn(x,y,s,t) {
    local(x,y,s,.33+.1*sin(t*4));
    shape("M-17-5Q-19 14 0 24Q19 14 17-5Z","#ffce59","#ad6319",2);
    shape("M-10 1Q-8 10-4 12",null,"#fff4a6",3);
    shape("M0-16Q-1-24 5-24",null,"#f8c358",4);
    shape("M-20-4Q-20-20 0-20Q20-20 20-4Q0 2-20-4Z","#a45b28","#ffd86c",2);
    shape("M-12-10L-7-7L-2-11L4-7L11-11",null,"#f4ac53",2);
    ctx.restore();
  }

  function creatures(t,run,x,y,awarded) {
    const color=run.tier.color;
    const count=awarded?1:6;
    ctx.save();
    ctx.shadowColor=color;ctx.shadowBlur=awarded?16:6;
    const s=awarded?Math.min(1.25,reward.height/68):1;
    for (let i=0;i<count;i++) {
      const a=TAU*i/count+.25*sin(t*3);
      const bx=awarded?x:x+cos(a)*(card.width*.5+22);
      const by=awarded?y+sin(t*3)*3:y+sin(a)*(card.height*.5+17)+4*sin(t*4+i);
      if(run.points===10) {
        if(awarded) {
          puff(bx-5,by,14*s);puff(bx+13,by-12*s,6*s);puff(bx+9,by+13*s,4*s);
        }
      } else if(run.points===85) jelly(bx,by-s*4,awarded?s*.86:.31,t+i,color);
      else if(run.points===100) {
        if(awarded || i%2) acorn(bx,by,awarded?s:.41,t);
        else sparkle(bx,by,7+3*sin(t*5+i),color);
      } else {
        fish(bx,by,awarded?1.36*s:.52,cos(a)>0?1:-1,t,color);
        if(awarded && run.points===60) {
          fish(bx-29*s,by-9*s,.78*s,1,t,color);
          fish(bx-29*s,by+9*s,.78*s,1,t,color);
        }
      }
    }
    ctx.restore();
  }

  function diveTag(t,run) {
    const {points,elapsed,landed}=run;
    const tilt=points===10 ? .32:.07;
    const speed=ease(elapsed/.5)*(1-ease((landed+.65)/.65));
    const spring=landed>0 ? sin(landed*15)*Math.exp(-landed*6) : 0;
    const drift=sin(elapsed*3.6)*speed;
    const room=Math.max(0,(w-card.width)*.5);
    const x=w/2-Math.max(0,95-room)*.42+Math.min(32,room*.19)*drift;
    const target=points===10 ? .426 : .46;
    const y=h*mix(.54,target,ease(elapsed/.64))+sin(elapsed*5)*6*speed+spring*14;
    run.tagX=x;
    run.tagY=y;
    gates(run);
    if (!cargo.hidden) {
      // The first half-second carries the answer through the departing prompt.
      const angle=sin(elapsed*2.65)*tilt*speed;
      const size=.74+.26*ease(elapsed/.22)+.09*spring;
      cargo.style.transform="translate("+x+"px,"+y+"px) translate(-50%,-50%) rotate("+angle+"rad) scale("+size+")";
      cargo.style.opacity=1-ease((landed-.08)/.16);
      if(points>=30) creatures(t,run,x,y,false);
    }
    if(landed<1.25) plume(run,x,y,t);
    if (run.done) return;
    const ry=reward.top+reward.height*.5-5;
    if(landed<1.2) {
      ctx.save();
      const k=clamp((landed-.24)/.85);
      const r=(1-(1-k)**3)*Math.min(w*.43,84+points);
      for(let i=0;i<10+points*.2;i++) {
        const a=i*2.4;
        const bx=w/2+r*cos(a), by=ry+r*.72*sin(a)-k*27;
        ctx.globalAlpha=1-ease(k);
        if (points>=85 && i%2) sparkle(bx,by,6+i%8,run.tier.color);
        else puff(bx,by,2+i%5);
      }
      ctx.restore();
    }
    creatures(t,run,w/2,ry,true);
  }

  function swimmerAt(x,y,size,angle,t,stroke=0,waveArm=0) {
    swimmer={x,y,size,angle};
    if (!motion.matches) {
      ctx.save();
      for(let i=0;i<8;i++) {
        const f=(t*.63+i*.187)%1;
        ctx.globalAlpha=.82*(1-f);
        puff(x+size*((i%2?1:-1)*(42+sin(t*2+i)*14+31*f)),y-size*(20+168*f),1.6+i%4);
      }
      ctx.restore();
    }
    pip(x-10*size,y,size,angle,t,stroke,0,waveArm);
  }

  function swim(t) {
    const s=Math.min(.56,w/840,h/896);
    const bob=sin(t*2.2)*6;
    if (phase==="end") {
      swimmerAt(w/2,finalPip.top+finalPip.height*.5+bob,finalPip.height/169,.12*sin(t),t,0,1.9+.24*sin(t*7));
      return;
    }
    const run=descent;
    if (run) {
      const catchUp=ease(run.elapsed/.79);
      const leave=ease((run.landed-.1)/.8);
      const speed=ease((run.elapsed-.22)/.48)*(1-ease((run.landed+.5)/.5));
      const tx=Math.min(w-86*s,run.tagX+card.width*.5+146*s+6*sin(run.elapsed*3.6-.3));
      const ty=run.tagY-62*s-speed*22-5;
      const x=mix(mix(run.origin.x,tx,catchUp),w*.17+8*sin(t),leave);
      const y=mix(mix(run.origin.y,ty,catchUp),h*(w<640 ? .745 : .31),w<640 ? ease(leave*2) : leave)+bob;
      const turn=catchUp*Math.PI+Math.PI*ease((run.landed+.57)/.68)-speed*.43+.1*sin(t*2);
      swimmerAt(x,y,s,turn,t+run.travel*.005,speed,leave*(1.9+.25*sin(t*7)));
      return;
    }
    const k=motion.matches?10:(performance.now()-promptTime)/1000;
    const follow=ease(k/.8), coast=ease((k-1.58)/1.62);
    const hover=Math.min(w-96*s,w*.5+307);
    const x=mix(mix(origin.x,hover,follow),Math.min(w*.16,94)+sin(t*.9)*11,coast);
    const y=mix(mix(origin.y,h*(w<640 ? .62 : .39),follow),h*.725,coast)+bob;
    swimmerAt(x,y,s,.16*sin(t*2)+sin(coast*Math.PI)*.92,t);
  }

  function surface(t, age, y) {
    const u=clamp((age-.12)/.7);
    const bob=sin(t*2.3)*4;
    const center=w/2, kick=sin(u*Math.PI);
    const ringX=center-22*ease((age-.2)/.55);
    const ringY=y+bob-7*scale+kick*6;
    const tilt=.045*sin(t*2.3-.6)+.18*kick;
    oval(ringX,ringY+13*scale,82*scale,6*scale,"#004b7940");
    tube(ringX,ringY,scale,tilt,false);
    if (age<.82) {
      const px=center-10*scale + flight*ease(u);
      const py=ringY+scale*(-30 + 10*sin(Math.PI*clamp(age/.19))-88*kick+102*u*u);
      // Occlude the feet behind the surface while Pip is still floating.
      ctx.save();
      ctx.beginPath();ctx.rect(0,0,w,ringY+16*scale+ease(u*3)*h);ctx.clip();
      const waveArm=Math.max(0,sin(t*1.1))*(1.75+.28*sin(9*t));
      pip(px,py,scale,tilt+u*u*3.6,t,ease(u*2),1-ease(3*u),waveArm*(1-ease(u*4)));
      ctx.restore();
    }
    tube(ringX,ringY,scale,tilt,true);
    oval(ringX-69*scale,ringY+10*scale,16*scale,1.8,"#dbffff");
    oval(ringX+66*scale,ringY+7*scale,13*scale,1.8,"#dbffff");
    if (age<.68) return;
    const dt=age-.68;
    for (const {v,r,s} of splash) {
      const x=center+flight+v*dt, sy=y-s*dt+480*dt*dt;
      if(sy>y+10) continue;
      oval(x,sy,r,r*1.38,"#e5ffff");
    }
    for(let i=0;i<2;i++) {
      const k=clamp((dt-i*.08)/.54);
      if(k>0&&k<1) oval(center+flight,y+9,110*k,11*k,null,"#ceffff",4*(1-k));
    }
  }

  function layout() {
    const viewport=window.visualViewport;
    if (viewport) {
      document.body.style.setProperty("--view-height",viewport.height+"px");
      document.body.style.setProperty("--view-top",viewport.offsetTop+"px");
    }
    w=canvas.clientWidth;
    h=canvas.clientHeight;
    ratio=Math.min(window.devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)) {
      canvas.width=Math.round(w*ratio);
      canvas.height=Math.round(h*ratio);
    }
    pixels=Math.max(.5,h/450);
    const homeHeight=phase==="surface" ? $("home").offsetHeight : Math.max(540,h);
    horizon=homeHeight*.46-window.scrollY;
    flight=Math.min(w*.25,144);
    scale=Math.min(1.44,w/320,homeHeight/558);
    if (phase==="end") finalPip=$("finisher").getBoundingClientRect();
    if (descent) {
      if (descent.done) card={width:cargo.offsetWidth,height:cargo.offsetHeight};
      else reward=$("emblem").getBoundingClientRect();
    }
    if (motion.matches) requestDraw();
  }
  function requestDraw() {
    if (!frame) frame=requestAnimationFrame(render);
  }
  function render(now) {
    frame=0;
    const still=motion.matches;
    const dt=last?Math.min((now-last)/1000,.065):0;
    if (!still) clock+=dt;
    last=now;
    const t=still?1.85:clock+.86;
    const age=phase==="launch"?(now-launchTime)/1000:phase==="surface"?0:10;
    const dive=still && phase==="launch"?1:ease((age-.79)/.75);
    if (descent?.done) advance(now,still);
    else if (descent && descent.landed<1.4) {
      descent.elapsed=Math.max(descent.elapsed,(now-descent.began)/1000);
      descent.landed=descent.elapsed-descent.duration;
    }
    else if (!descent) anchor=mix(startLine,.27,still?1:ease((now-promptTime)/2300));
    const y=phase==="end"?-40:mix(horizon,h*anchor-depth*pixels,dive);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.lineJoin="round";ctx.lineCap="round";
    if (y>-22) {
      sky(y,t);
      if (dive<1) wave(y-8,t,5,3,"#60d5d6");
      if (dive>0) boat(y,t,dive);
    }
    underwater(y,t,Math.max(0,horizon-y),dive);
    if (dive<1 && y>-22) surface(t,age,y);
    if (phase==="launch" && age>=.82 && !still) {
      const k=ease((age-.82)/.72);
      const ty=mix(horizon+scale*66,h*.63,k)+sin(Math.PI*k)*Math.min(68,h*.075);
      swimmerAt(w/2+flight,ty,mix(scale,Math.min(.56,w/840,h/896),k),TAU*.43*(k-1),t,(1-k)*.75);
    }
    if (phase==="launch" && dive>=1) {
      phase="play";
      document.body.dataset.scene="play";
      resetDive();
      entered();
    }
    if (phase==="play") {
      ruler(y,descent);
      if(descent) {
        diveTag(t,descent);
      }
      swim(t);
    } else if (phase==="end") swim(t);
    if(!still) requestDraw();
  }

  function begin(callback) {
    if (phase==="launch") return;
    phase="launch";document.body.dataset.scene="launch";
    launchTime=performance.now();
    entered=callback;
    descent=swimmer=null;
    depth=0;
    startLine=anchor=.27;
    splash=Array.from({length:32},(_,i)=>({
      v:(i%2?1:-1)*(35+Math.random()*162),s:125+Math.random()*265,r:1+Math.random()*4.5,
    }));
    layout();
    requestDraw();
  }
  function descend(total,name,crossed,done) {
    const points=total-depth/metersPerPoint;
    if (!points || motion.matches) {
      depth=total*metersPerPoint;
      $("depth").textContent=depth+" m";
      done(true);
    } else {
      const tier=tiers.find(tier=>tier.points===points);
      cargo.hidden=false;
      cargo.style.opacity=0;
      cargo.style.setProperty("--prize",tier.color);
      cargo.textContent="“"+name+"”";
      descent={
        points, tier, from:depth, start:anchor, began:performance.now(),
        duration:3.04+(points-10)*.012, origin:swimmer || origin,
        shown:depth, passed:[], crossed, done,
      };
    }
    layout();
    requestDraw();
  }
  function completeDive() {
    if (!descent?.done) return;
    advance(performance.now(),true);
    requestDraw();
  }
  function resetDive() {
    origin=swimmer || {x:w*.75,y:h*.63};
    promptTime=performance.now();
    startLine=anchor;
    descent=null;
    layout();
  }
  function finish() {
    phase="end";
    document.body.dataset.scene="end";
    resetDive();
    requestDraw();
  }
  window.addEventListener("resize",layout);
  window.addEventListener("scroll",layout,{passive:true});
  window.visualViewport?.addEventListener("resize",layout);
  window.visualViewport?.addEventListener("scroll",layout);
  motion.addEventListener("change",layout);
  layout();
  requestDraw();
  return {begin,descend,completeDive,resetDive,finish};
})();
