import { drawPlush, portrait } from '../corgi-curling/plush.mjs?v=4';
import { DOGS, FLOOR, ROOMS, SLOTS, pieceHeight, roofShape } from './fort.mjs?v=2';
import { drawCover, drawRoom } from './room-art.mjs';

const W = 820, H = 420, TAU = Math.PI * 2;
const cap = x => Math.max(0, Math.min(1, x));
const ease = x => { const t = cap(x); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const pillows = [
  ['#e4a26f', '#f9c390', '#8c5d53'], ['#8ba8a6', '#b6c9b7', '#526c76'],
  ['#c399ae', '#e1bac8', '#795f7c'], ['#d9b560', '#ecd28c', '#887346'],
];
const bindings = ['#697e93','#b87375','#76968a','#9984a4','#c49560'];

function stroke(c, points, color, width = 2) {
  c.beginPath(); c.moveTo(...points[0]);
  for (const p of points.slice(1)) c.lineTo(...p);
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}
function poly(c, points, color) {
  c.beginPath(); c.moveTo(...points[0]); for (const p of points.slice(1)) c.lineTo(...p);
  c.closePath(); c.fillStyle = color; c.fill();
}
function ellipse(c, x, y, rx, ry, color) {
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fillStyle = color; c.fill();
}
function book(c, width, h, color, ribbon) {
  const x = -width / 2;
  c.fillStyle = '#534756'; c.fillRect(x - 1, -h, width + 2, h);
  c.fillStyle = color; c.fillRect(x, -h + .8, width, h - 1.6);
  c.fillStyle = '#dfc9a4'; c.fillRect(x + 10, -h + 2.6, width - 10, Math.max(2, h - 5));
  stroke(c, [[x+16,-h*.44],[x+width-3,-h*.44]], '#a79583', .8);
  stroke(c, [[x+5,-h+2],[x+5,-2]], '#efe0bd', 1);
  if (ribbon) poly(c, [[19,-h+2],[25,-h+2],[25,2],[22,0],[19,2]], '#ad585b');
}
function piece(c, kind, height, seed) {
  if (kind === 'b') {
    c.save(); c.translate(-2, 0);
    book(c, 95, height*.52, bindings[seed % bindings.length], false);
    c.translate(5, -height*.52); book(c, 85, height*.48, bindings[(seed+2)%bindings.length], true);
    c.restore(); return;
  }
  const [main, light, edge] = pillows[seed % pillows.length];
  c.save(); c.scale(1, height / 49);
  c.beginPath(); c.moveTo(-43,-4); c.bezierCurveTo(-48,-10,-41,-14,-46,-32);
  c.quadraticCurveTo(-52,-49,-36,-41); c.bezierCurveTo(-20,-48,16,-49,35,-42);
  c.quadraticCurveTo(50,-50,45,-35); c.bezierCurveTo(40,-20,49,-12,45,-4);
  c.quadraticCurveTo(40,2,33,-3); c.bezierCurveTo(13,2,-13,1,-34,-3);
  c.quadraticCurveTo(-41,1,-43,-4); c.closePath();
  c.fillStyle=main; c.fill(); c.lineWidth=2; c.strokeStyle=edge; c.stroke();
  c.beginPath(); c.moveTo(-39,-34); c.bezierCurveTo(-22,-43,16,-44,35,-36);
  c.strokeStyle=light; c.lineWidth=3; c.stroke();
  c.beginPath(); c.moveTo(-38,-7); c.bezierCurveTo(-19,-4,17,-3,35,-7);
  c.setLineDash([3,3.6]); c.lineWidth=1.2; c.strokeStyle=edge; c.stroke(); c.setLineDash([]);
  stroke(c,[[-39,-12],[-34,-16]],edge,1.2); stroke(c,[[40,-28],[35,-24]],edge,1.2);
  c.restore();
}

export function paintIcons(root = document) {
  for (const cv of root.querySelectorAll('canvas[data-piece]')) {
    const c=cv.getContext('2d'); c.clearRect(0,0,cv.width,cv.height); c.save();
    c.scale(cv.width/120,cv.height/80); c.translate(60,60); c.rotate(-.08);
    if (cv.dataset.piece === 'blanket') {
      poly(c,[[-46,-15],[-25,-35],[43,-31],[39,-4],[-42,0]],'#a95854');
      poly(c,[[-46,-15],[-26,-37],[47,-32],[34,-12]],'#eab593');
      c.save(); c.beginPath(); c.moveTo(-46,-15); c.lineTo(-26,-37); c.lineTo(47,-32); c.lineTo(34,-12); c.closePath(); c.clip();
      for (let i=-49;i<50;i+=14) stroke(c,[[i,-10],[i+10,-40]],'#c97865',5);
      stroke(c,[[-46,-25],[48,-21]],'#b86b63',5); c.restore();
      stroke(c,[[-41,-8],[32,-6],[41,-14]],'#f5d9ae',2);
    } else piece(c,cv.dataset.piece,pieceHeight(cv.dataset.piece),cv.dataset.piece==='p'?1:0);
    c.restore();
  }
  for (const cv of root.querySelectorAll('canvas[data-dog]')) portrait(cv,cv.dataset.dog,cv.dataset.happy==='true');
}
function canvasBox(cv, width, height) {
  const box=cv.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const w=Math.round(box.width*dpr), h=Math.round(box.height*dpr);
  if (cv.width!==w || cv.height!==h) { cv.width=w; cv.height=h; }
  const c=cv.getContext('2d');
  c.setTransform(w/width,0,0,h/height,0,0); c.lineCap='round'; c.lineJoin='round'; return c;
}
export function paintCover(canvas) {
  const c=canvasBox(canvas,680,510); if (!c) return;
  const scale=Math.max(canvas.width/680,canvas.height/510);
  c.setTransform(scale,0,0,scale,(canvas.width-680*scale)/2,(canvas.height-510*scale)/2);
  drawCover(c);
}
function stitchMat(c,x,dog) {
  c.save(); c.translate(x,FLOOR+4);
  ellipse(c,0,0,47,9,'#46334436'); ellipse(c,0,-2,43,8,'#ead5b4');
  c.beginPath(); c.ellipse(0,-2,37,5.3,0,0,TAU); c.strokeStyle=dog.color; c.lineWidth=2;
  c.setLineDash([3,4]); c.stroke(); c.setLineDash([]);
  c.restore();
}
const roofDepth=44;
function lining(c, room, roof, left, right) {
  const base=FLOOR-10;
  const edge=[];
  for(let x=left;x<right;x+=7) edge.push([x+17,FLOOR-roof.heightAt(x)-roofDepth+2]);
  edge.push([right+17,FLOOR-roof.heightAt(right)-roofDepth+2]);
  c.save();
  c.beginPath(); c.moveTo(left-8,base); for(const p of edge)c.lineTo(...p); c.lineTo(right+26,base); c.closePath(); c.clip();
  const glow=c.createLinearGradient(0,base-165,0,base);
  glow.addColorStop(0,room.colors[3]); glow.addColorStop(.58,room.colors[3]); glow.addColorStop(1,room.colors[2]);
  c.fillStyle=glow; c.fillRect(left-15,base-230,right-left+60,234);
  for(let x=left+44;x<right;x+=79) {
    const y=FLOOR-roof.heightAt(x)-roofDepth;
    c.beginPath(); c.moveTo(x+14,y); c.quadraticCurveTo(x+18,(y+base)/2,x+2,base);
    c.strokeStyle='#382b492e';c.lineWidth=4;c.stroke();
  }
  // The little bound window looks out onto the room behind the fort.
  const wx=room.mats[1]+12, wy=base-40;
  if(wx>left+35 && wx<right-35) {
    c.save(); c.translate(wx,wy);
    c.beginPath();c.roundRect(-21,-24,42,36,6);c.fillStyle='#68647e';c.fill();
    c.lineWidth=3;c.strokeStyle=room.colors[1];c.stroke();
    stroke(c,[[-18,-4],[18,-4]],room.colors[1],1.6);stroke(c,[[0,-22],[0,10]],room.colors[1],1.6);
    ellipse(c,9,-14,2,2,'#ffdead');c.restore();
  }
  stroke(c,edge.map(([x,y])=>[x,y+20]),'#473648',1.6);
  for(let x=left+28;x<right-10;x+=54) {
    const y=FLOOR-roof.heightAt(x)-roofDepth+23;
    ellipse(c,x+17,y,5.8,5.8,'#ffe1a34a');ellipse(c,x+17,y,2.9,3.7,'#ffe3a3');
  }
  c.restore();
}
function quilt(c, room, roof, left, right) {
  const depth=roofDepth;
  // The near hem follows the same curve used to test each corgi's headroom.
  function hem(x) {
    if (x<left) return FLOOR-roof.heightAt(left)+4+(left-x)*.85;
    if (x>right) return FLOOR-roof.heightAt(right)+4+(x-right)*.85;
    return FLOOR-roof.heightAt(x);
  }
  const start=left-17, end=right+17;
  const samples=[start,left,...Array.from({length:Math.ceil((right-left)/8)-1},(_,i)=>left+(i+1)*8),right,end];
  for (let i=1;i<samples.length;i++) {
    const a=samples[i-1], b=samples[i], ya=hem(a), yb=hem(b);
    poly(c,[[a,ya-1],[b+.6,yb-1],[b+17.6,yb-depth],[a+17,ya-depth]],room.colors[0]);
  }
  c.save();
  c.beginPath(); c.moveTo(start,hem(start));
  for (const x of samples.slice(1)) c.lineTo(x,hem(x));
  for (const x of [...samples].reverse()) c.lineTo(x+17,hem(x)-depth);
  c.closePath(); c.clip();
  for (let x=start-28;x<end+10;x+=26) {
    const y=hem(x), y2=hem(x+9);
    poly(c,[[x,y+1],[x+9,y2+1],[x+27,y2-depth-2],[x+17,y-depth-2]],room.colors[1]);
  }
  for (const v of [.30,.73]) {
    const pts=samples.map(x=>[x+17*v,hem(x)-depth*v]); stroke(c,pts,room.colors[2],3);
  }
  const patchX=(left+right)/2+37, patchY=hem(patchX)-depth*.51;
  c.save();c.translate(patchX+8,patchY);c.rotate(-.10);
  c.fillStyle='#536c77';c.fillRect(-13,-10,26,20);
  c.strokeStyle='#ecd5ac';c.lineWidth=1;c.setLineDash([2,2]);c.strokeRect(-11,-8,22,16);c.setLineDash([]);
  const star=[];for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?3:7;star.push([Math.cos(a)*r,Math.sin(a)*r]);}
  poly(c,star,'#f4d393');c.restore();
  c.restore();
  stroke(c,samples.map(x=>[x,hem(x)]),room.colors[3],4);
  stroke(c,samples.map(x=>[x+17,hem(x)-depth]),room.colors[3],1.6);
  for (let x=start+4;x<end;x+=12) stroke(c,[[x,hem(x)+1],[x-1,hem(x)+5]],room.colors[1],2.6);
  for (const x of [left,right]) {
    const y=FLOOR-roof.heightAt(x)-2;
    stroke(c,[[x-2,y-8],[x+1,y+2]],'#714d49',6);
    stroke(c,[[x-2,y-8],[x+1,y+2]],'#e5ba81',3.5);
  }
}
function dogsAtTheirBeds(c, room, preview) {
  for (const [i, dog] of DOGS.entries()) {
    const ground=FLOOR+(preview?.dogs[i].status==='low'?16:0);
    c.save(); c.translate(room.mats[i],ground);
    ellipse(c,0,2,dog.radius*.9,4,'#48354936'); c.translate(0,-dog.radius);
    drawPlush(c,dog.id,dog.radius*106/48); c.restore();
  }
}
function rollingDogs(c, report, p) {
  report.dogs.forEach((dog,i)=>{
    const t=ease(p/.57);
    const direction=i===1?-1:1, startX=[-70,890,300][i];
    const resting=p>=.83 && dog.status==='cozy';
    const retreat=dog.status==='low'?ease((p-.61)/.24):0;
    const x=mix(startX,dog.x,t)+direction*retreat*7;
    const entrance=Math.sin(Math.PI*t)*(i===2?21:10);
    const ground=FLOOR+(1-t)*(i===2?87:26)+retreat*28;
    c.save(); c.translate(x,ground); ellipse(c,0,1,dog.radius*.90,5,'#48354940');
    c.translate(0,-dog.radius-entrance);
    c.rotate(direction*(1-t)*(-TAU*1.25)+Math.sin(p*32)*(1-ease((p-.50)/.30))*.047);
    drawPlush(c,dog.id,dog.radius*106/48,resting); c.restore();
    if (resting && p>.92) {
      c.save(); c.translate(x+dog.radius*.68,ground-dog.radius*2.24);
      c.fillStyle='#fff2c4'; c.strokeStyle='#76617a'; c.lineWidth=2.5; c.font='bold 13px Nunito, sans-serif';
      c.strokeText('z',0,0); c.fillText('z',0,0); c.restore();
    }
  });
}
function windowCurtains(c,room,pepper,p) {
  // When the other bays fall, the loose checked fabric frames Pepper's face.
  const slide=ease((p-.57)/.28);
  if(!slide) return;
  const w=pepper.radius+7, h=2*pepper.radius+8;
  c.save(); c.translate(pepper.x,FLOOR); c.globalAlpha=slide;
  for(const side of [-1,1]) {
    c.save();c.scale(side,1);
    const x=w+9*(1-slide);
    poly(c,[[x-9,-h],[x+8,-h-2],[x+6,-4],[x-2,-3],[x+2,-h*.47]],room.colors[0]);
    stroke(c,[[x-9,-h],[x+2,-h*.47],[x-2,-3]],room.colors[1],2.4);
    stroke(c,[[x+1,-h*.47],[x+7,-h*.47]],'#e6b676',3);c.restore();
  }
  stroke(c,[[-w-6,0],[w+6,0]],room.colors[3],4);c.restore();
}

export function createStage(canvas) {
  const back=document.createElement('canvas');
  let lastKey='';
  function draw(fort,roomIndex,progress=null,report=null,anchor=null,drop=null) {
    const c=canvasBox(canvas,W,H); if (!c) return;
    const room=ROOMS[roomIndex], key=[canvas.width,canvas.height,roomIndex].join('-');
    if (lastKey!==key) {
      back.width=canvas.width; back.height=canvas.height;
      const b=back.getContext('2d'); b.setTransform(back.width/W,0,0,back.height/H,0,0);
      drawRoom(b,roomIndex);
      room.mats.forEach((x,i)=>stitchMat(b,x,DOGS[i])); lastKey=key;
    }
    c.save(); c.setTransform(1,0,0,1,0,0); c.drawImage(back,0,0); c.restore();
    const test=progress!==null, load=test?ease((progress-.34)/.36):0;
    const slide=test?ease((progress-.45)/.36):0;
    const heights=[], standing=[], fallen=[];
    fort.stacks.forEach((stack,i)=>{
      const x=SLOTS[i], support=report?.supports[i]; let y=FLOOR, tossed=0;
      if (!test) {
        c.save(); c.translate(x,FLOOR); c.beginPath(); c.ellipse(0,1,48,8,0,0,TAU);
        c.setLineDash([5,5]); c.strokeStyle=anchor===i?'#fff1af':'#f0dbbba8'; c.lineWidth=anchor===i?4:2; c.stroke(); c.restore();
      }
      if (stack) ellipse(c,x+3,FLOOR+2,49,6,'#4e364242');
      let attachedHeight=0;
      [...stack].forEach((kind,j)=>{
        const natural=pieceHeight(kind);
        const rise=drop?.slot===i && drop.layer===j ? drop.rise : 1;
        const h=mix(natural,support?.heights[j]??natural,load)*rise;
        const loose=test && support.slip>=0 && j>=support.slip;
        if (loose) {
          const direction=i===4?-1:i%2?-1:1;
          const dx=direction*slide*(62+8*(j-support.slip));
          const end=FLOOR+7-tossed;
          fallen.push({kind,h,seed:i*3+j,x:x+dx,y:mix(y,end,slide)-8*Math.sin(slide*Math.PI),angle:direction*slide*.21});
          tossed+=h*.80;
        } else {
          const offset=drop?.slot===i && drop.layer===j?drop.offset:0;
          standing.push({kind,h,seed:i*3+j,x,y:y-offset});
        }
        attachedHeight+=h*(loose?1-slide:1); y-=h;
      });
      heights.push(attachedHeight);
    });
    let roof=fort.clips?roofShape(fort,room,heights,load):null, left, right;
    if (roof) {
      [left,right]=fort.clips.map(i=>SLOTS[i]);
      if(drop?.fromClips) {
        const old=roofShape({...fort,clips:drop.fromClips},room,heights,load), next=roof;
        const [oldLeft,oldRight]=drop.fromClips.map(i=>SLOTS[i]);
        const newLeft=left, newRight=right, t=drop.pull;
        left=mix(oldLeft,newLeft,t); right=mix(oldRight,newRight,t);
        roof={heightAt(x) {
          const f=cap((x-left)/(right-left));
          return mix(old.heightAt(mix(oldLeft,oldRight,f)),next.heightAt(mix(newLeft,newRight,f)),t);
        }};
      }
      lining(c,room,roof,left,right);
    }
    for (const f of standing) { c.save(); c.translate(f.x,f.y); piece(c,f.kind,f.h,f.seed); c.restore(); }
    if (roof) quilt(c,room,roof,left,right);
    for (const f of fallen) {
      c.save(); c.translate(f.x,f.y); c.rotate(f.angle); piece(c,f.kind,f.h,f.seed); c.restore();
    }
    if (test) {
      rollingDogs(c,report,progress);
      if(report.windowSeat) windowCurtains(c,room,report.dogs[1],progress);
    }
    else dogsAtTheirBeds(c,room,report);
  }
  return { draw };
}
