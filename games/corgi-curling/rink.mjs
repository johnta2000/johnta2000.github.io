import { COATS, WIDTH, HEIGHT, TILE, launchSpot, pieceRadius, playerCount, turn } from './engine.mjs?v=20';
import { PATCH_CORNER, stageFor } from './stages.mjs?v=7';
import { drawPlush, lookFor } from './plush.mjs?v=20';

const TAU = Math.PI * 2;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function circle(c, x, y, r, fill, stroke, width = 1) {
  c.beginPath(); c.arc(x, y, r, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}
function line(c, x, y, xx, yy, color, width) {
  c.beginPath(); c.moveTo(x, y); c.lineTo(xx, yy);
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}
function polygon(c, points, color) {
  c.beginPath();
  for (const [i, point] of points.entries()) i ? c.lineTo(...point) : c.moveTo(...point);
  c.closePath(); c.fillStyle = color; c.fill();
}
function wood(c, { x, y, r }) {
  c.save(); c.translate(x, y);
  c.scale(r / 24, r / 24);
  c.fillStyle = '#67512e36'; c.beginPath(); c.ellipse(-10, 8, 37, 15, -.36, 0, TAU); c.fill();
  const g = c.createLinearGradient(-24, 0, 24, 0);
  g.addColorStop(0, '#a5673a'); g.addColorStop(.28, '#e8ac63'); g.addColorStop(.52, '#d08b4c'); g.addColorStop(1, '#99582e');
  // A turned chair foot. The bottom bulb sits over the circular collision footprint.
  c.beginPath(); c.moveTo(-15, -37); c.quadraticCurveTo(-18, -31, -12, -26);
  c.bezierCurveTo(-6, -17, -11, -15, -18, -11);
  c.bezierCurveTo(-32, -2, -23, 15, -9, 17);
  c.quadraticCurveTo(5, 22, 18, 12); c.bezierCurveTo(29, 2, 22, -7, 15, -12);
  c.quadraticCurveTo(4, -20, 12, -28); c.quadraticCurveTo(18, -34, 15, -37); c.closePath();
  c.fillStyle = g; c.fill(); c.lineWidth = 2.2; c.strokeStyle = '#70452b'; c.stroke();
  c.beginPath(); c.ellipse(0, -37, 15.7, 5.8, 0, 0, TAU); c.fillStyle = '#eeb778'; c.fill(); c.stroke();
  c.beginPath(); c.ellipse(0, -36.6, 9, 2.5, 0, .15, 5.45); c.lineWidth = 1; c.strokeStyle = '#b47c48'; c.stroke();
  for (const [cy, rx, ry] of [[-31,14,4],[-15,11,4],[3,22,8],[9,19,6]]) {
    c.beginPath(); c.ellipse(0, cy, rx, ry, 0, .15, Math.PI - .15); c.strokeStyle = '#986035'; c.lineWidth = 1.4; c.stroke();
  }
  c.beginPath(); c.moveTo(-9, -27); c.quadraticCurveTo(-6, -23, -9, -18);
  c.moveTo(-15, -6); c.quadraticCurveTo(-19, -3, -18, 2); c.strokeStyle = '#f5c583'; c.lineWidth = 2.5; c.lineCap = 'round'; c.stroke();
  c.restore();
}
function sun(c, target) {
  const { x, y } = target;
  const glow = c.createRadialGradient(x, y, 20, x, y, 115);
  glow.addColorStop(0, '#ffe882c2'); glow.addColorStop(.72, '#ffdb727d'); glow.addColorStop(1, '#ffe77a00');
  circle(c, x, y, 115, glow);
  circle(c, x, y, 67, '#f5c45db3', '#b97f2d', 1.8);
  circle(c, x, y, 61, null, '#fff0b0', 2.5);
  circle(c, x, y, 44, '#ffe6a1b8', '#cb963e', 1.7);
  c.save(); c.translate(x, y);
  for (let i = 0; i < 12; i++) {
    c.rotate(TAU / 12);
    polygon(c, [[-3, -23], [0, -30], [3, -23]], '#bd842c');
  }
  circle(c, 0, 0, 19, '#efbc51', '#b78231', 1.5);
  circle(c, -6, -1.5, 1.6, '#85572b'); circle(c, 6, -1.5, 1.6, '#85572b');
  c.beginPath(); c.arc(0, 1, 5, .35, Math.PI - .35); c.strokeStyle = '#85572b'; c.lineWidth = 1.6; c.stroke();
  c.restore();
}

const floorColors = {
  kitchen: ['#e1c394', '#f0d9ad', '#dfc294', '#efd7a8'],
  ice: ['#a9c7cd', '#c4dbdb', '#adcbd1', '#d2dfe0'],
  rug: ['#d9ae7b', '#ebc998', '#e1b988', '#f1d1a4'],
  bumper: ['#a9c9b3', '#bfd8be', '#b1cdb9', '#c8dfc3'],
};
function surface(c, p, icy) {
  const { x, y, w, h } = p;
  if (!icy) {
    for (let yy = y + 9; yy < y + h - 5; yy += 6) {
      line(c, x - 6, yy + 1, x + 3, yy, '#fff0c5', 2.8);
      line(c, x + w - 3, yy, x + w + 6, yy + 1, '#fff0c5', 2.8);
    }
  }
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, PATCH_CORNER);
  c.fillStyle = icy ? '#8dcfdd' : '#c47761'; c.fill();
  c.strokeStyle = icy ? '#538f9f' : '#885447'; c.lineWidth = 2.6; c.stroke();
  c.clip();
  if (icy) {
    for (let xx = x - h; xx < x + w; xx += 83) {
      polygon(c, [[xx,y+h],[xx+14,y+h],[xx+h+14,y],[xx+h,y]], '#e2f8f74a');
      line(c, xx + 22, y + h, xx + h + 22, y, '#ecffff70', 1.7);
    }
    for (const [fx, fy] of [[x+w*.21,y+h*.69],[x+w*.79,y+h*.3]]) {
      for (let i = 0; i < 3; i++) {
        const dx = 8 * Math.cos(i * Math.PI / 3), dy = 8 * Math.sin(i * Math.PI / 3);
        line(c, fx-dx, fy-dy, fx+dx, fy+dy, '#f0ffffca', 1.8);
      }
    }
  } else {
    for (let xx = x + 10; xx < x + w; xx += 9) line(c, xx, y, xx, y+h, '#edd5b12e', 2);
    for (const edge of [x+12, x+w-18]) {
      line(c, edge, y+2, edge, y+h-2, '#693f38', 3);
      line(c, edge+5, y+2, edge+5, y+h-2, '#f8dcab', 2);
    }
    for (let xx = x+39; xx < x+w-20; xx += 42) {
      const mid = y+h/2;
      polygon(c, [[xx-9,mid],[xx,mid-8],[xx+9,mid],[xx,mid+8]], '#eebd8e');
      polygon(c, [[xx-4,mid],[xx,mid-3],[xx+4,mid],[xx,mid+3]], '#94614d');
    }
  }
  c.strokeStyle = icy ? '#e7fcf6c7' : '#efc899'; c.lineWidth = 2;
  c.beginPath(); c.roundRect(x+4, y+4, w-8, h-8, PATCH_CORNER-3); c.stroke(); c.restore();
}
function obstacle(c, stage, leg, x, y, scale) {
  c.save(); c.translate(x, y); c.scale(scale, scale);
  if (stage.theme === 'bumper') {
    const r = leg.r;
    const colors = ['#e79470', '#73b4aa', '#dfb967', '#c49ab1'];
    circle(c, -3, 5, r+1, '#6c614344');
    circle(c, 0, 0, r, '#f3deb8', '#5b5a43', 2.5);
    circle(c, 0, -1, r*.82, colors[stage.legs.indexOf(leg) % colors.length], '#786e51', 1.8);
    c.lineCap = 'round'; c.beginPath(); c.arc(0,-1,r*.66,3.55,4.95);
    c.lineWidth = 3; c.strokeStyle = '#fff5cea6'; c.stroke();
    polygon(c, [[0,-10],[3,-3],[10,0],[3,3],[0,10],[-3,3],[-10,0],[-3,-3]], '#fff2c6');
  } else wood(c, { x: 0, y: 0, r: leg.r });
  c.restore();
}
function court(c, { x, y }) {
  c.save();
  const paint = '#fff9e7bc';
  line(c, WIDTH / 2, 6, WIDTH / 2, HEIGHT - 6, paint, 3);
  circle(c, WIDTH / 2, HEIGHT / 2, 49, null, paint, 3);
  c.strokeStyle = paint; c.lineWidth = 3;
  c.strokeRect(x - 148, y - 72, WIDTH - x + 142, 144);
  circle(c, x - 148, y, 72, null, paint, 3);
  c.beginPath(); c.arc(x, y, 194, Math.PI / 2, Math.PI * 1.5); c.stroke();
  c.restore();
}

function floor(c, course, preview = false, hoops = false) {
  const { theme } = course;
  const tiles = floorColors[theme];
  const plank = theme === 'rug';
  const tw = plank ? 212 : TILE, th = plank ? 47 : TILE;
  c.fillStyle = theme === 'kitchen' ? '#d1b081' : tiles[0]; c.fillRect(0, 0, WIDTH, HEIGHT);
  for (let row = -1; row < HEIGHT / th; row++) {
    for (let col = -2; col < WIDTH / tw; col++) {
      const x = col * tw + 12 + (plank && row % 2 ? 95 : 0), y = row * th + 4;
      c.fillStyle = tiles[((row + col) % 4 + 4) % 4]; c.fillRect(x + 1, y + 1, tw - 1.4, th - 1.4);
      line(c, x + 2, y + 2, x + tw - 1, y + 2, '#fff5d142', 1);
      if (plank) line(c, x+12, y+th-9, x+49, y+th-10, '#96683d40', 1.2);
    }
  }
  let seed = 41911;
  const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < (preview ? 250 : 4100); i++) {
    const x = noise() * WIDTH, y = noise() * HEIGHT;
    c.fillStyle = i % 3 ? '#825e3822' : '#fffae683';
    c.fillRect(x, y, .45 + noise() * 1.3, .45 + noise() * .8);
  }
  const beam = c.createLinearGradient(530, 0, 705, 380);
  beam.addColorStop(0, '#fff0a932'); beam.addColorStop(.52, '#fff6b88a'); beam.addColorStop(1, '#fff0ab52');
  for (const offset of [0, 113]) {
    polygon(c, [[636 + offset, 0], [741 + offset, 0], [571 + offset, HEIGHT], [465 + offset, HEIGHT]], beam);
  }
  if (hoops) court(c, course.target);
  for (const patch of course.patches ?? []) surface(c, patch, theme === 'ice');
  // Scuffed, double-painted starting line and center marks.
  line(c, 119, 8, 119, HEIGHT - 8, '#a9613a58', 2.6);
  line(c, 123, 8, 123, HEIGHT - 8, '#ffebbf84', 1.5);
  c.save(); c.setLineDash([3, 9]); line(c, 181, HEIGHT / 2, 501, HEIGHT / 2, '#9f85593c', 2); c.restore();
  sun(c, course.target);
  if (hoops) {
    const { x, y } = course.target;
    line(c, x + 79, y - 59, x + 79, y + 59, '#6f3c27', 9);
    line(c, x + 79, y - 58, x + 79, y + 58, '#fffcf1', 5);
    line(c, x + 66, y, x + 76, y, '#bb411b', 8);
    circle(c, x, y, 67, null, '#b53c18', 6);
    circle(c, x, y, 67, null, '#ff803e', 3);
  }
  c.strokeStyle = '#8b633b'; c.lineWidth = 7; c.strokeRect(0, 0, WIDTH, HEIGHT);
  c.strokeStyle = '#ffe8bb'; c.lineWidth = 1.7; c.strokeRect(4.5, 4.5, WIDTH - 9, HEIGHT - 9);
  for (let x = 27; x < WIDTH - 9; x += 34) {
    const len = x % 2 ? 5 : 8;
    line(c, x, 5, x, 5 + len, '#8f724d77', 1.4);
    line(c, x, HEIGHT - 5, x, HEIGHT - 5 - len, '#8f724d77', 1.4);
  }
}

export function drawStagePreview(canvas, stage, theme) {
  const c = canvas.getContext('2d');
  c.save(); c.scale(canvas.width / WIDTH, canvas.height / HEIGHT);
  floor(c, stage, true, theme === 'huss');
  for (const leg of stage.legs) obstacle(c, stage, leg, leg.x, leg.y, 1);
  c.translate(79, 210); drawPlush(c, 'pepsi', 58, false, theme);
  c.restore();
}

function guide(c, spot, aim, active) {
  const length = 48 + aim.power * 117;
  const start = 33;
  c.save(); c.translate(spot.x, spot.y); c.rotate(aim.angle);
  for (let pos = start; pos < length - 7; pos += 12) {
    circle(c, pos, 0, active ? 3.4 : 2.6, active ? '#294c37' : '#456345bd');
  }
  polygon(c, [[length - 9, -5], [length, 0], [length - 9, 5]], '#31563e');
  c.restore();
}

export function createRink(canvas) {
  const c = canvas.getContext('2d');
  const background = document.createElement('canvas');
  let roundKey = '';
  function geometry() {
    const rect = canvas.getBoundingClientRect();
    const vertical = rect.height > rect.width;
    return { rect, vertical, sx: rect.width / (vertical ? HEIGHT : WIDTH), sy: rect.height / (vertical ? WIDTH : HEIGHT) };
  }
  function worldTransform(ctx, g) {
    ctx.scale(g.sx, g.sy);
    if (g.vertical) { ctx.translate(0, WIDTH); ctx.rotate(-Math.PI / 2); }
  }
  function screen(x, y, g) {
    return g.vertical ? { x: y * g.sx, y: (WIDTH - x) * g.sy } : { x: x * g.sx, y: y * g.sy };
  }
  function pointer(event) {
    const g = geometry(), x = (event.clientX - g.rect.left) / g.sx, y = (event.clientY - g.rect.top) / g.sy;
    return g.vertical ? { x: WIDTH - y, y: x } : { x, y };
  }
  function draw(game, aim, dragging, puff, now) {
    const g = geometry(), w = g.rect.width, h = g.rect.height;
    if (!w || !h) return;
    const ratio = Math.min(2.5, window.devicePixelRatio || 1);
    const width = Math.round(w * ratio), height = Math.round(h * ratio);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const stage = stageFor(game);
    const hoops = game.theme === 'huss';
    const key = [width, height, stage.id, g.vertical, hoops].join('/');
    if (key !== roundKey) {
      roundKey = key; background.width = width; background.height = height;
      const bc = background.getContext('2d'); bc.scale(ratio, ratio); worldTransform(bc, g); floor(bc, stage, false, hoops);
    }
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(background, 0, 0); c.scale(ratio, ratio);
    const scale = Math.min(g.sx, g.sy), pieces = [...game.dogs];
    const radius = pieceRadius(game.mode), numbered = playerCount(game.mode) > 2;
    if (game.phase === 'aim') {
      const spot = launchSpot(game);
      c.save(); worldTransform(c, g);
      circle(c, spot.x, spot.y, radius + 10, '#ffedbb55', '#48704f', 2);
      if (game.difficulty !== 'hard') guide(c, spot, aim, dragging);
      c.restore();
      pieces.push({ ...spot, team: turn(game), vx: 0, vy: 0 });
    }
    const figures = [...pieces, ...stage.legs];
    figures.sort((a, b) => screen(a.x, a.y, g).y - screen(b.x, b.y, g).y);
    for (const dog of figures) {
      const pt = screen(dog.x, dog.y, g);
      if ('r' in dog) {
        obstacle(c, stage, dog, pt.x, pt.y, scale);
        continue;
      }
      const motion = g.vertical ? { x: dog.vy, y: -dog.vx } : { x: dog.vx, y: dog.vy };
      const moving = Math.hypot(motion.x, motion.y) > 28;
      c.save(); c.translate(pt.x, pt.y); c.scale(scale, scale);
      c.fillStyle = '#6543233b'; c.beginPath(); c.ellipse(0, radius * .98, radius * 1.04, 5, 0, 0, TAU); c.fill();
      const look = lookFor(COATS[dog.team], game.theme);
      if (moving && !reduced.matches) {
        c.save(); c.rotate(Math.atan2(motion.y, motion.x)); c.lineCap = 'round';
        const trail = look === 'isoxo' ? '#df2443cc' : look === 'isoknock' ? '#5e65e6cc' : '#fff6d9dd';
        line(c, -24, -5, -44, -5, trail, 2.2); line(c, -26, 3, -35, 3, '#fff6d9cc', 1.7); c.restore();
        const lean = Math.min(.14, Math.hypot(motion.x, motion.y) / 2400);
        c.rotate(Math.sin((dog.x + dog.y) / 24) * lean);
      }
      drawPlush(c, COATS[dog.team], radius * 2.28, false, look);
      if (numbered) {
        circle(c, -radius * .75, radius * .72, 9.5, '#fff5de', '#354637', 1.5);
        c.font = '900 13px Nunito, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#233c2e'; c.fillText(String(dog.team + 1), -radius * .75, radius * .72 + 1);
      }
      c.restore();
    }
    if (puff && now < puff.until) {
      const pt = screen(puff.x, puff.y, g);
      const age = 1 - (puff.until - now) / 950;
      c.save(); c.translate(pt.x, pt.y); c.scale(scale, scale);
      c.globalAlpha = Math.min(1, (1 - age) * 2);
      const drift = reduced.matches ? 0 : age * 15;
      const cameoX = pt.x < 52 * scale ? 33 : -38;
      c.save();
      c.translate(cameoX, -29 - drift);
      drawPlush(c, 'pee', 32, true, game.theme);
      c.restore();
      for (const [x, y, r] of [[-20,-4,12],[-32,-5,9],[-26,-16,10]]) circle(c, x - drift, y - drift, r, '#c0cf81');
      c.font = 'bold italic 17px Nunito, sans-serif'; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = '#fff5ca';
      c.strokeText('pfft!', -27 - drift, -21 - drift); c.fillStyle = '#49613b'; c.fillText('pfft!', -27 - drift, -21 - drift); c.restore();
    }
  }
  return { draw, pointer };
}
