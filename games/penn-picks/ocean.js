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
  let w, h, ratio, horizon, scale, diverY, diverScale, flight, launchTime, entered;
  let depth = 0, descent, stageHeight, shade = 0;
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

  // Two speeds of drift give the player a fixed reference during each descent.
  function underwater(y,t,travel,submerged) {
    const d = clamp(depth/500);
    const top = tintRGB([5,105,145],[17,33,87],d);
    const bottom = tintRGB([4,61,108],[8,10,45],d);
    const sea = gradient(Math.max(y,0), h,
      tint([9,148,176],tintRGB(top,[36,39,112],shade),submerged),
      tint([6,75,125],tintRGB(bottom,[8,7,44],shade),submerged));
    if (y>-22) wave(y,t,6,1,sea,"#faffff");
    else { ctx.fillStyle=sea; ctx.fillRect(0,0,w,h); }
    ctx.save();
    ctx.beginPath();ctx.rect(0,Math.max(0,y+10),w,h);ctx.clip();
    const light = gradient(Math.max(y,0),h,"rgba(169,255,248,"+(.12-d*.09)+")","rgba(145,247,255,0)");
    for (const x of [.03,.1,.31,.78,.83,1]) {
      const shift=sin(t*.45+x*6)*24;
      local(w*x+shift,Math.max(y,0),1,.26+.02*sin(t*.7));
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(36,0);ctx.lineTo(128,h);ctx.lineTo(-45,h);ctx.closePath();
      paint(light);ctx.restore();
    }
    // Distant fish, and luminous jellyfish below the sunlit layer.
    for (let i=0;i<5;i++) {
      const side=i%2?1:-1;
      const x=((w*(.131+i*.371)+t*(9+i)*side)%(w+200)+w+200)%(w+200)-100;
      const fy=((.24+i*.233)*h-travel*.37)%(h+90);
      const cy=fy < -45 ? fy+h+90 : fy;
      const edge=clamp((Math.abs(x-w/2)-Math.min(w*.26,240))/110);
      ctx.globalAlpha=.055+.29*edge;
      local(x,cy, .58+i*.115);
      ctx.scale(side,1);
      for(let j=0;j<4;j++) {
        local(-j*31, sin(j*4+i+t*1.25)*9+j%2*17, .9-.09*j, .1*sin(t+j));
        oval(0,0,11,4.7,"#011d44");
        ctx.scale(1+.14*sin(6*t+j),1);
        shape("M-8 0L-17-6L-16 6Z","#011d44",null);
        ctx.restore();
      }
      ctx.restore();
    }
    if(depth>75) {
      for(let i=0;i<4;i++) {
        const cy=h+70-((travel*.64+i*(h+160)*.29+t*8)%(h+160));
        local(w*[.10,.9,.18,.84][i]+sin(t*.7+i)*12,cy,.64+.22*i);
        ctx.globalAlpha=clamp((depth-75)/90)*(w<640?.14:.5);
        for (let j=-1;j<=1;j++) {
          const bend=6*sin(t*2+i+j);
          ctx.beginPath();ctx.moveTo(j*11,0);ctx.bezierCurveTo(j*11+bend,16,j*11-bend*1.7,23,10*j+bend,36);
          paint(null,"#d2ccff",2);
        }
        ctx.scale(1+.08*sin(t*2+i),1-.12*sin(t*2+i));
        shape("M-21 0C-21-34 21-34 21 0Q15 8 10 1Q5 8 0 1Q-5 8-10 1Q-15 8-21 0","#e6bfff","#ffffff",1.6);
        ctx.restore();
      }
    }
    ctx.globalAlpha=1;
    for (let i=0;i<Math.min(85, w*.068);i++) {
      const x=(i*.618034%1)*w+9*sin(t*.61+i*2);
      const py=h+12-((i*89.31+t*(8+i%8)+travel*(.42+.16*(i%5)))%(h+24));
      const k=i%5;
      ctx.globalAlpha= Math.abs(x-w/2)<Math.min(w*.34,265) ? .11 : .48;
      if (k===2) {
        const r=3+i%6;
        oval(x,py,r,r,"#b0fdff24","#c5fcff",1.3);
        oval(x-r*.36,py-r*.37,r*.22,r*.22,"#fff");
      } else oval(x,py,1+k*.27,1+k*.27,"#c4faff");
    }
    ctx.globalAlpha=1;
    if (y>-20) {
      for(let i=1;i<15;i++) {
        const x=w*(i*.38196%1)+sin(t+i)*19;
        if(Math.abs(x-w/2)>95) oval(x,y+12+i%6*6+3*sin(t+i),6+i%4*7,1.4,"#c6feff85");
      }
    }
    if (d>.25) {
      for (const side of [-1,1]) {
        local(side<0?0:w,h,.8);
        ctx.scale(-side,1);
        ctx.globalAlpha=.55*clamp((d-.25)/.25);
        for(let j=0;j<8;j++) {
          const len=(60+100*d)*(1+.35*sin(42*j)), x=12+j*14;
          const bend=sin(t*1.2+j)*14;
          ctx.beginPath();ctx.moveTo(x,0);ctx.bezierCurveTo(x-15,-len*.4,x+bend,-len*.6,x+bend-5,-len);
          ctx.bezierCurveTo(x+bend+24,-len*.6,x+6,-len*.45,x+15,0);
          paint(j%2?"#123763":"#03506c");
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // Coast between a short acceleration and a soft stop. The same curve drives
  // the depth gauge, the rolling water and the distance reported to the game.
  function distance(u) {
    const ramp = .19;
    if (u < ramp) return u*u / (2*ramp*(1-ramp));
    if (u > 1-ramp) return 1-distance(1-u);
    return (u-ramp/2)/(1-ramp);
  }
  function advance(now) {
    const run = descent;
    const elapsed = (now-run.began)/1000;
    const u = clamp((elapsed-.17) / run.duration);
    run.travel = run.points * distance(u);
    run.elapsed = elapsed;
    run.landed = elapsed-.17-run.duration;
    depth = run.from + run.travel;
    // Never round up to an award before crossing its actual mark.
    const earned = Math.floor(run.travel);
    if (run.shown !== earned) {
      run.shown = earned;
      $("score").textContent = (run.from + earned) + " m";
      run.update(earned);
    }
    if (run.landed >= .21 && run.done) {
      const done = run.done;
      run.done = null;
      done();
    }
  }

  // A short graduated line rolls past Pip. Its marks measure this answer,
  // while the top of the page keeps the running total for all five.
  function gauge(cy, run) {
    const opacity = ease(run.elapsed/.2)*(1-ease(run.landed/.55));
    if (!opacity) return;
    const left = w/2 - Math.min(w*.45, 237);
    const step = Math.max(7, Math.min(11, h/79));
    const low = diverY - stageHeight*.52, high = diverY + stageHeight*.4;
    ctx.save();
    ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e3fcff";
    for (let n=0; n<=100; n+=5) {
      const y = cy + (n-run.travel)*step;
      if (y<low || y>high) continue;
      const major = n===0 || PennPicks.tiers.some(tier=>tier.points===n);
      const active = Math.abs(n-run.travel)<1;
      const alpha = opacity * ease((y-low)/25) * ease((high-y)/25);
      ctx.globalAlpha = alpha * (major ? 1 : .43);
      ctx.fillStyle = active ? "#ffe399" : "#dcfaff";
      ctx.fillRect(left,y-1,major ? 18 : n%10===0 ? 11 : 5,2);
      if (major) {
        ctx.fillText(n+" m",left+25,y);
        ctx.globalAlpha = alpha * (active ? .65 : .24);
        ctx.fillRect(left+76,y,w-2*left-76,1.3);
      }
    }
    ctx.restore();
  }

  function sparkle(x,y,r,color) {
    local(x,y,r);
    shape("M0-1Q.12-.1.8 0Q.12.1 0 1Q-.12.1-.8 0Q-.12-.1 0-1",color,null);
    ctx.restore();
  }

  function wake(x,cy,s,t,run,speed) {
    ctx.save();
    // Two curved streams stretch out from the kicking fins.
    for (let i=0;i<34;i++) {
      const f = (i*.618 + run.travel*.041 + t*.4)%1;
      const side = i%2 ? 1 : -1;
      const bx = x + s*(side*(20+f*49+12*sin(t*6+i))+sin(run.travel*.09-f*3)*27*f);
      const by = cy - s*(40+f*244);
      const r = (1.6+i%6)*s*(1-.6*f);
      ctx.globalAlpha = speed*(1-f)*.82;
      if (i%4) oval(bx,by,r,r,"#c5ffff38","#cdfaff",1.1);
      else oval(bx,by,1.6,12*s,"#ccffff");
    }
    // Fast foreground flecks give long dives a sense of scale.
    for (let i=0;i<26;i++) {
      const bx = (i*.618034%1)*w;
      if (Math.abs(bx-w/2)<Math.min(158,w*.32)) continue;
      const by = h+40-(run.travel*22*(1+i%4*.22)+i*103)%(h+80);
      ctx.globalAlpha = .12*speed;
      oval(bx,by,1+i%2,(7+5*(i%5))*speed,"#b3feff");
    }
    ctx.restore();
  }

  function burst(x,cy,s,t,run) {
    const rare = run.points>=85;
    const gold = run.points===100;
    const age = run.landed;
    if (age<0 || !run.points || motion.matches) return;
    ctx.save();
    if (age<1.1) {
      const k = clamp(age/(rare ? 1.08 : .68));
      const radius = (1-(1-k)**3)*Math.min(w*.45,(89+run.points*.97)*s);
      const count = 8+Math.floor(run.points*.26);
      for (let i=0;i<count;i++) {
        const a = i*2.4;
        const r = radius*(.8+.27*sin(i*137));
        const bx = x+cos(a)*r, by = cy+sin(a)*r*.77-k*32;
        ctx.globalAlpha = (1-ease((k-.4)/.6))*.95;
        if (rare && i%2) sparkle(bx,by,5+i%9,gold?"#ffe079":"#b2ffff");
        else oval(bx,by,2+i%6,2+i%6,"#c2ffff29","#ceffff",1.6);
      }
    }
    if (rare) {
      for (let i=0;i<8;i++) {
        const a = i*2.4;
        const r = s*(i%2 ? 96 : 108);
        ctx.globalAlpha = ease(age/.45)*(.5+.48*sin(t*3+i*8));
        sparkle(x+cos(a)*r,cy+sin(a)*r*.82,8+i%4,gold?"#ffdf76":"#a3faff");
      }
    }
    ctx.restore();
  }

  function awardDive(t, run) {
    const {points, travel, elapsed, landed} = run;
    const rare = points >= 85;
    const power = points/100;
    const entry = ease(elapsed/.42);
    const speed = ease((elapsed-.16)/.3)*(1-ease((landed+.34)/.34));
    const arrival = ease((landed+.3)/.56);
    const spring = landed>0 ? sin(landed*10)*Math.exp(-landed*4) : 0;
    const s = mix(run.initialSize,diverScale,entry)*(1-.13*speed+.18*spring);
    const swing = Math.min(65,w*.102)*(.5+.5*power);
    const x = w/2+18*sin(t*.94) - swing*sin(travel*.084)*speed;
    const drop = mix(run.initialY,diverY, .44*entry+.56*travel/points);
    const cy = drop + sin(t*2.4)*4 - 13*sin(entry*Math.PI) - spring*27;
    const turn = Math.PI*(entry+arrival) + .28*speed*cos(travel*.084) + .13*sin(t*1.7);
    gauge(cy,run);
    if (speed>0) wake(x,cy,s,t,run,speed);
    if (rare && travel>55) {
      const radius = 154*s;
      const light = ctx.createRadialGradient(x,cy,0,x,cy,radius);
      light.addColorStop(0,travel>=99?"#ffdf7fb5":"#55fbffc9");
      light.addColorStop(1,"#58dcff00");
      ctx.globalAlpha = ease((travel-55)/30);
      oval(x,cy,radius,radius,light);
      ctx.globalAlpha = 1;
    }
    burst(x,cy,s,t,run);
    pip(x-9*s,cy,s,turn,t+travel*.055, speed*(.87+.1*sin(t*13)),0,
      (rare ? 1.94+.22*sin(t*6) : .4)*arrival);
  }

  function swim(t, sinceEntry) {
    const x=w/2+18*sin(t*.94)+flight*(1-ease(sinceEntry));
    const cy=diverY+sin(t*2.4)*4;
    if (cy < -110 || diverScale===0) return;
    if (!motion.matches) {
      for(let i=0;i<6;i++) {
        const age=(t*.57+i*.187)%1, r=2+(i%4)+2*age;
        const bx=x+diverScale*((i%2?1:-1)*(37+30*age+sin(t*2+i)*6));
        const by=cy-diverScale*(12+100*age);
        ctx.globalAlpha=.7*(1-age);
        oval(bx,by,r,r,"#c5ffff26","#e4ffff",1.3);
      }
      ctx.globalAlpha=1;
    }
    const angle=.13*sin(t*1.7)+TAU*.43*(ease(sinceEntry)-1);
    pip(x-9*diverScale,cy,diverScale,angle,t,(1-ease(sinceEntry))*.75,0,
      phase==="end" ? 1.9+.24*sin(t*7) : 0);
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
    const keyboard = phase==="play" && window.visualViewport &&
      window.visualViewport.height < window.innerHeight - 110;
    document.body.classList.toggle("keyboard", Boolean(keyboard));
    if(keyboard) document.body.style.setProperty("--space", (window.visualViewport.height-295)+"px");
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    ratio = Math.min(window.devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)) {
      canvas.width=Math.round(w*ratio);
      canvas.height=Math.round(h*ratio);
    }
    const homeHeight=phase==="surface" ? $("home").offsetHeight : Math.max(540,h);
    horizon=homeHeight*.46-window.scrollY;
    flight=Math.min(w*.25,144);
    scale=Math.min(1.44,w/320,homeHeight/558);
    const rect=$(phase==="end"?"finisher":"swimmer").getBoundingClientRect();
    stageHeight=rect.height;
    diverScale=descent ? Math.min(1.32,w/263,stageHeight/174) : Math.min(1.18,stageHeight/173);
    diverY=rect.top+stageHeight*(descent ? .56 : .51);
    if (motion.matches) requestDraw();
  }
  function requestDraw() {
    if (!frame) frame=requestAnimationFrame(render);
  }
  function render(now) {
    frame=0;
    const still=motion.matches;
    const dt=last ? Math.min((now-last)/1000,.065) : 0;
    if (!still) clock+=dt;
    last=now;
    const t=still?1.85:clock+.86;
    const age=phase==="launch"?(now-launchTime)/1000:phase==="surface"?0:10;
    const dive=still && phase==="launch"?1:ease((age-.79)/.75);
    if (descent?.done && still) completeDive();
    else if (descent && (descent.done || descent.landed < 1.2)) advance(now);
    if (descent) shade=ease((descent.travel-28)/72);
    else shade=still ? 0 : Math.max(0,shade-dt*2.6);
    const y=mix(horizon,-40,dive);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.lineJoin="round";ctx.lineCap="round";
    if (y>-22) {
      sky(y,t);
      wave(y-8,t,5,3,"#60d5d6");
    }
    underwater(y,t,depth*14+dive*horizon,dive);
    if (y>-22) surface(t,age,y);
    if (phase==="launch" && age>=.82 && !still) {
      const k=clamp((age-.82)/.72);
      // The controls are hidden until the camera settles. Use their future
      // position for the last part of the dive, then hand off to the round.
      const target=diverY;
      diverY=mix(horizon+scale*66,target,ease(k)) + sin(Math.PI*k)*Math.min(68,h*.075);
      const size=diverScale;
      diverScale=mix(scale,size,ease(k));
      swim(t,k);
      diverY=target;diverScale=size;
    } else if (descent) awardDive(t,descent);
    else if (phase==="play" || phase==="end") swim(t,1);
    if (phase==="launch" && dive>=1) {
      phase="play";
      document.body.dataset.scene="play";
      entered();
      layout();
    }
    if(!still) requestDraw();
  }

  function begin(callback) {
    if (phase==="launch") return;
    phase="launch"; document.body.dataset.scene="launch";
    launchTime=performance.now();
    entered=callback;
    descent=null;
    shade=depth=0;
    splash=Array.from({length:32},(_,i)=>({
      v:(i%2?1:-1)*(35+Math.random()*162), s:125+Math.random()*265,r:1+Math.random()*4.5,
    }));
    layout();
    requestDraw();
  }
  function descend(to, update, done) {
    const points=to-depth;
    if (!points || motion.matches) {
      depth=to;
      $("score").textContent=depth+" m";
      update(points);
      done();
    } else {
      descent={
        points, from:depth, began:performance.now(), duration:.4+points*.021,
        initialSize:diverScale, initialY:diverY, shown:0, update, done,
      };
    }
    layout();
    requestDraw();
  }
  function completeDive() {
    if (!descent?.done) return;
    const run=descent;
    run.began=performance.now()-(run.duration+1.4)*1000;
    advance(performance.now());
    requestDraw();
  }
  function resetDive() {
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
  motion.addEventListener("change",layout);
  new ResizeObserver(layout).observe($("swimmer"));
  layout();
  requestDraw();
  return {begin,descend,completeDive,resetDive,finish};
})();
