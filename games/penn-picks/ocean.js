// A single camera follows Ben. Scenery moves in world space as answers add depth.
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
  let swimmer, origin, reward, card, finalBen;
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

  // Ben swings his feet on the bench, then kicks as he swims.
  function ben(x, y, size, angle, t, stroke, seated, wave) {
    local(x, y, size, angle);
    local(26, 26, 1, .09 * sin(t*2.6-.7) + stroke*.48);
    shape("M-5 14C45 23 72-9 61-45Q46-79 65-79C46-106 9-91 13-60C15-35 38-26-6-13Z",fur);
    shape("M6 9Q48 2 35-40C20-77 35-86 51-84C29-75 49-55 53-34Q61-1 6 9",cream,null);
    shape("M24-58Q22-75 36-78M42-9Q52-19 45-40",null,ink,2.2);
    ctx.restore();
    for (const side of [-1,1]) {
      local(14*side, 34, 1, -side*.21+.32*sin(t*5+side*1.6)*(1-seated)+.14*seated*sin(t*4+side));
      ctx.scale(1,1-.1*seated);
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
      local(25*side,9,1,-side*(paddle*(1-seated)+seated*.13+1.87*stroke+(side<0?wave:0)));
      ctx.scale(side,1);
      shape("M-3 14Q-5 26 4 26Q14 25 10 14Z",fur);
      shape("M-4-7Q10-8 11 13L-5 16L-8 8",red);
      shape("M-3 10L8 8",null,cream,2.3);
      ctx.restore();
    }

    local(0, 0, 1, .045*sin(t*2.9)+.1*seated*sin(t*1.7));
    shape("M-34-43Q-45-63-36-67Q-28-70-15-55Q0-60 15-55Q28-70 36-67Q45-63 34-43Q41-35 41-25C54 13-54 13-41-25Q-41-35-34-43Z",fur);
    shape("M-32-50Q-36-55-35-61L-24-54M24-54L35-61Q36-55 32-50","#df7857",null);
    shape("M-12-56Q-8-62 0-63L-1-58Q7-63 12-61L9-56",fur);
    oval(0,-14,38,15,cream);
    // Dive mask, glass and the two white lens reflections.
    shape("M-41-35L40-35L40-25L-41-25Z",red);
    shape("M-36-36Q-35-44-26-44Q0-48 26-44Q35-44 36-36L35-25Q34-16 22-16H11Q4-17 0-22Q-4-17-11-16H-22Q-34-16-35-25Z","#66dced");
    shape("M-31-35Q-29-41-9-40H9Q29-41 31-35Q34-21 22-20H11Q4-21 0-26Q-4-21-11-20H-22Q-34-21-31-35","#ceeff0",null);
    const blink = !motion.matches && Math.abs(sin(t*.96)) < .06 ? .12 : 1;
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

  // Locust Walk slides out of frame as the camera tracks the leap.
  // Coordinates are relative to the middle of the bank at water level.
  function locustWalk(x,y,s,t) {
    local(x,y,s);
    const left=-Math.ceil(w/s);
    const edge=85;
    // The last stretch of red brick path, with a sandstone cap and a
    // reflection that breaks into short horizontal ripples.
    ctx.fillStyle="#0d35576b";
    ctx.fillRect(left,6,edge-left,17);
    ctx.fillStyle="#934442";
    ctx.fillRect(left,-9,edge-left,25);
    for (let row=0;row<2;row++) {
      for (let i=0;i<(edge-left)/29;i++) {
        const end=edge-i*29-(row&&i ? 14 : 0);
        ctx.fillStyle=["#c16452","#d87b61","#b35349","#cf6954"][(i+row*2)%4];
        const width=row && !i ? 13 : 28;
        ctx.fillRect(end-width,row*9-2,width,8);
      }
    }
    ctx.fillStyle="#efac7a";ctx.fillRect(left,-19,edge-left,11);
    ctx.fillStyle="#623c41";ctx.fillRect(left,-5,edge-left,3);
    ctx.fillStyle="#ffda9e";ctx.fillRect(left,-10,edge-left+3,5);
    ctx.fillStyle="#f0ffff";
    for (let j=0;j<4;j++) ctx.fillRect(edge-21-j*29+4*sin(t*2+j),16+3*(j%2),14+j*3,1.8);

    // Cast iron lamp and street blade.
    local(-133,-12,1);
    shape("M-9 0V-5L-5-8L-3-24V-113H3V-24L5-8L9-5V0Z","#27405a",ink,2);
    shape("M-1-106V-26M-4-5H4",null,"#68869a",1.6);
    shape("M-7-110L-12-134H12L7-110Z","#ffebac",ink,3);
    shape("M-9-131H7L-4-118Z","#fffbe0",null);
    shape("M-14-134Q-10-141 0-142Q10-141 14-134ZM-8-110H8L4-105H-4Z",ink,ink,2);
    oval(0,-144,2.6,3.2,ink);
    shape("M-10-101H82L87-91L82-81H-10Z","#162e51",ink,1.6);
    shape("M-8-99H81L85-91L81-83H-8Z",null,"#f5ca7b",1);
    ctx.fillStyle="#fff4d9";ctx.font="bold 13px Georgia, serif";ctx.textAlign="center";
    ctx.fillText("Locust Walk",37,-86.8,82);
    ctx.restore();

    // Iron bench, curved feet and individually beveled wooden slats.
    local(-20,-12,1);
    oval(0,-1,95,4,"#75303159");
    for (const side of [-1,1]) {
      local(side*70,0,1);
      ctx.scale(side,1);
      shape("M-1-60V-24Q0-9 8-3H12V0H1L-9-23V-60Z","#203847",ink,2);
      shape("M-29-22Q-2-22-17-2H-12L-2-23",ink,ink,2);
      ctx.restore();
    }
    for (let j=0;j<3;j++) {
      local(0,-62+j*11,1);
      shape("M-83 0H83Q85 0 85 2V8Q85 10 83 10H-83Q-85 10-85 8V2Q-85 0-83 0Z","#ab5735","#5c3330",1.6);
      shape("M-83 2H83",null,"#edab64",2);
      for (const x of [-70,70]) oval(x,5,1.4,1.4,"#523129");
      ctx.restore();
    }
    shape("M-83-30H83L89-21H-89Z","#de8c4b","#5c3330",2);
    shape("M-89-21H89V-15H-89Z","#90472f","#512e2e",2);
    shape("M-84-26H84",null,"#a95c39",1.5);
    for(const side of [-1,1]){
      local(side*77,-24,1);
      ctx.scale(side,1);
      shape("M-5 0C-3-35 19-18 7-11Q3-9 4-14M12 0L10-14",null,ink,4);
      ctx.restore();
    }
    // A folded Gazette saved Ben's seat.
    local(-43,-31,1,-.13);
    shape("M-20-14H18L22 5H-17Z","#f6ebcf","#684632",1.5);
    ctx.textAlign="center";ctx.font="bold 8px Georgia, serif";ctx.fillStyle=ink;
    ctx.fillText("Gazette",0,-6);
    shape("M-14-4H16M-13-1H1M-13 1H2M-12 3H2",null,"#76746b",1);
    ctx.fillRect(5,-2,11,5);
    ctx.restore();
    ctx.restore();

    // Two windblown leaves echo the autumn colors on the walk.
    for (let i=0;i<2;i++){
      const k=(t*.16+i*.48)%1;
      local(-159+i*36+16*k+10*sin(k*11),-104+87*k,.87,.6+sin(k*13));
      ctx.globalAlpha=sin(k*Math.PI);
      shape("M-9 0Q-3-9 7-3Q6 6-9 0Z",i?"#ffac36":"#d55432",null);
      shape("M-6 0L9-3",null,"#9e4930",1.2);
      ctx.restore();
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
      local(w*(.73+i*.032)+sin(t*.18)*14,y*.53+i%2*13+4*sin(t+i),s*(1-i*.14),-.18);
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

  function riverbank(y,t) {
    const s=Math.min(1.22,w/810);
    // A line of boathouses with steep gables and lit boat bays.
    local(0,y+3,s);
    for (let i=0;i<5;i++) {
      local(24+i*52,0,1);
      const height=[43,52,36,59,41][i];
      ctx.fillStyle=i%2?"#994950":"#d88261";
      ctx.fillRect(-25,-height,50,height);
      local(0,-height,1);
      shape("M-29 1L-7-19H8L29 1Z","#243c60",null);
      shape("M-17 0L0-18L17 0Z","#fff2cb",null);
      oval(0,-6,3,3,ink);
      ctx.restore();
      for (const x of [-16,0,16]) {
        ctx.fillStyle="#fff1ba";ctx.fillRect(x-4,5-height,8,10);
        ctx.fillStyle=ink;ctx.fillRect(x-6,-17,12,17);
      }
      ctx.restore();
    }
    ctx.restore();
    // A red and blue four rows beneath the skyline.
    const dock=w/2+88*scale;
    const boatScale=Math.min(1,(w-dock)/237);
    const course=Math.max(0,w-dock-218*boatScale);
    const boatX=dock+103*boatScale+course*(.5+.48*sin(t*.27));
    const swell=6*(sin(boatX*.025+t*1.45+1)+.56*sin(boatX*.039-t*1.8));
    local(boatX,y-5+swell*(1-boatScale),boatScale);
    shape("M-99-5Q0-1 99-5L72 4H-73Z",ink,null);
    shape("M-89-4H89",null,"#d6254a",3);
    for(let i=0;i<4;i++){
      local(i*34-51,-6,1);
      const stroke=sin(t*3.1);
      local(0,0,1,stroke*.47);
      shape("M-7 0V-13Q0-18 7-13V0Z",i%2?ink:red,null);
      oval(0,-20,5,5,ink);
      shape("M-6-23H8",null,"#fff",3);
      ctx.restore();
      shape("M0-8L32 7",null,ink,2);
      local(0,-8,1,.24+stroke*.42);
      shape("M-9 0H37",null,"#e1eaf0",2);
      shape("M31-3H44V3H31Z",red,null);
      ctx.restore();ctx.restore();
    }
    ctx.restore();
  }

  const regions = [
    [0,[18,86,103]], [120,[20,77,102]], [350,[13,42,78]], [500,[6,20,40]],
    [850,[7,18,34]], [1200,[16,23,56]], [1800,[14,42,68]], [2600,[9,19,44]],
    [3400,[27,19,60]], [4300,[8,20,43]], [5200,[6,12,32]],
    [6100,[17,14,52]], [7200,[5,33,54]],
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

  // Fixed depths let friends spot the same lost items on different dives.
  const lostItems = [
    [152, "card", .18], [380, "left", .79], [735, "scooter", .14],
    [1740, "right", .82],
  ];
  function lostAndFound(y,t) {
    for (const [z,item,side] of lostItems) {
      const cy=y+z*pixels+6*sin(t+z);
      if (cy < -60 || cy > h+60) continue;
      const x=w*side+5*sin(.8*t+z);
      local(x,cy,Math.min(1.1,w/590),.24*sin(t*.85+z)+(side<.5?-.3:.36));
      ctx.globalAlpha=.76*ease(cy/100)*ease((h-cy)/100);
      if (item==="card") {
        shape("M-31-21H31Q35-21 35-17V17Q35 21 31 21H-31Q-35 21-35 17V-17Q-35-21-31-21Z","#fffbed",ink,2);
        ctx.fillStyle=ink;ctx.fillRect(-34,-18,68,11);
        ctx.fillStyle=red;ctx.fillRect(-34,-7,68,3);
        ctx.fillStyle="#fff";ctx.font="bold 10px sans-serif";ctx.fillText("PennCard",-30,-9);
        local(-22,8,.119);
        ben(0,0,1,0,t,0,0,0);
        ctx.restore();
        ctx.fillStyle=ink;ctx.font="bold 11px "+mono;ctx.fillText("BEN",-7,8);
        for (let j=0;j<17;j++) ctx.fillRect(-7+2*j,11,1+j%2,5);
      } else if (item==="scooter") {
        for(const dx of [-30,30]) oval(dx,25,8,8,ink,"#adc8db",3);
        shape("M-30 24L-19 28H16L28 16",null,"#70d7bb",6);
        shape("M30 24L20-32M10-32H30",null,"#deefff",5);
        shape("M21-25L24-10",null,red,6);
      } else {
        if (item==="right") ctx.scale(-1,1);
        shape("M-12-5C-27-19 12-32 12-10V19Q7 26 2 19V-1Z","#fafaff","#bfdeee",2);
        oval(-10,-11,5,7,ink);
        oval(7,-12,2,3,ink);
        ctx.fillStyle=ink;ctx.font="bold 8px "+mono;ctx.fillText(item==="left"?"L":"R",4,16);
      }
      ctx.restore();
    }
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
    // Schools move a little slower than the ruler. Lost campus souvenirs drift below them.
    for (let i=0;i<7;i++) {
      const side=i%2?1:-1;
      const x=((w*(.131+i*.371)+t*(12+i)*side)%(w+300)+w+300)%(w+300)-110;
      const cy=h+50-((.24+i*.273)*h+travel*.61)%(h+100);
      const edge=clamp((Math.abs(x-w/2)-Math.min(w*.24,220))/110);
      ctx.globalAlpha=.1+.32*edge+.29*submerged-d*.25;
      for(let j=0;j<5;j++) fish(x-side*j*34,cy+sin(j*4+i+t*1.25)*9+j%2*17,
        (.52+i*.088)*(1-.09*j),side,t+i+j,depth>1250 && i%3===1?"#59ccc9":"#010d1f");
    }
    if (phase==="play") lostAndFound(y,t);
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
      const label=tier.stop.toUpperCase()+" · "+tier.points;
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
    // Move the tracking point down as Ben gathers speed, then lock the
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

  function keepsake(points,x,y,size,t) {
    local(x,y,size,.17*sin(t*2));
    ctx.shadowBlur=0;
    if(points===10) {
      shape("M0 19L-20 7L-13 4L-22-10L-8-7L0-24L8-7L22-10L13 4L20 7Z","#ef5940","#ffba6e",2);
      shape("M0 24V-12M0 9L11-2M0 9L-11-2",null,"#ffdaa0",2);
    } else if(points===30) {
      shape("M-17-5C-37-26 37-26 17-5V16Q17 20 13 20H-13Q-17 20-17 16Z","#ffce84","#ba602c",5);
      shape("M-9-2L2-8L9 1L-2 7Z","#fff6a2",null);
      oval(-8,12,2,2,"#c67935");oval(11,9,2,2,"#c67935");
    } else if(points===60) {
      shape("M-5-22C-32-19-32 19-5 22L-1 5Z","#f5fcff","#bcdce9",2);
      shape("M3-22C34-19 34 19 3 22L7 5Z","#d7f2ff","#a2c8db",2);
      for (const dx of [-11,14]) for (const dy of [-6,6]) oval(dx,dy,3,3,ink);
    } else if(points===85) {
      shape("M-23 19L16-18Q25-26 26-16",null,"#d68842",4);
      oval(0,7,26,7,"#ffdf99","#fff0c2",2);
      shape("M-17 6L-15-12Q0-17 15-12L17 6Q0 11-17 6Z","#ffe4a7",null);
      shape("M-17-2Q0 3 17-2V5Q0 10-17 5Z",red,null);
      oval(0,-12,15,4,"#fff0be");
    } else {
      shape("M0-27L19-12L0 12L-19-12Z",red,"#ffe49b",2);
      shape("M0-26V-12H18ZM-18-12H0V11Z","#224888",null);
      shape("M0 12Q7 20-5 18",null,cream,2);
      oval(-7,18,4,4,null,"#ffdc65",3);
      shape("M-3 18H12V22M6 18V21",null,"#ffdc65",3);
    }
    ctx.restore();
  }

  function souvenirs(t,run,x,y,awarded) {
    const s=awarded?Math.min(1.26,reward.height/65):.37;
    const count=awarded?1:run.points===10?2:6;
    ctx.save();
    for(let i=0;i<count;i++){
      const a=TAU*i/count+.23*sin(t*3);
      const bx=awarded?x:x+cos(a)*(card.width*.5+20);
      const by=awarded?y+sin(t*3)*3:y+sin(a)*(card.height*.5+17)+4*sin(t*4+i);
      if (!awarded && i%2 && run.points>=85) sparkle(bx,by,7+3*sin(t*5+i),run.tier.color);
      else keepsake(run.points,bx,by,s,t+i);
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
      souvenirs(t,run,x,y,false);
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
    souvenirs(t,run,w/2,ry,true);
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
    ben(x-10*size,y,size,angle,t,stroke,0,waveArm);
  }

  function swim(t) {
    const s=Math.min(.56,w/840,h/896);
    const bob=sin(t*2.2)*6;
    if (phase==="end") {
      swimmerAt(w/2,finalBen.top+finalBen.height*.5+bob,finalBen.height/169,.12*sin(t),t,0,1.9+.24*sin(t*7));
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
    const center=w/2;
    const u=clamp((age-.14)/.68);
    // Track the jump horizontally, leaving the bench behind on the bank.
    const pan=(center+112*scale)*ease(u/.90);
    if (pan<center+88*scale) locustWalk(center-pan,y,scale,t);
    if (age<.82) {
      const crouch=sin(Math.PI*clamp(age/.18));
      const seated=1-ease(u*4);
      const reach=ease((u-.12)/.48);
      const waveArm=Math.max(0,sin(t*1.1))*(1.75+.28*sin(9*t));
      const size=scale*mix(.73,1,ease((u-.2)/.8));
      const px=center-10*size + flight*ease(u);
      const py=y+scale*(-67+9*crouch+133*u-552*u*(1-u));
      const tilt=-.1*crouch+3.58*ease((u-.08)/.94);
      ben(px,py,size,tilt,t,reach*.75,seated,waveArm*seated);
    }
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
    const homeHeight=phase==="surface" ? $("home").offsetHeight : Math.max(558,h);
    horizon=homeHeight*.46-window.scrollY;
    flight=Math.min(w*.22,144);
    scale=Math.min(1.52,w/336,homeHeight/610);
    if (phase==="end") finalBen=$("finisher").getBoundingClientRect();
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
      riverbank(y,t);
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
