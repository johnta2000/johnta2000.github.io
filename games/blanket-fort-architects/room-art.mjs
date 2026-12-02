import { drawPlush } from '../corgi-curling/plush.mjs?v=4';

const ink = '#493e50';
const chalk = '#f6dfb0';
const tau = Math.PI * 2;

function shape(c, outline, color, edge, weight = 1.5) {
  const path = typeof outline === 'string' ? new Path2D(outline) : outline;
  if (color) { c.fillStyle = color; c.fill(path); }
  if (edge) { c.strokeStyle = edge; c.lineWidth = weight; c.stroke(path); }
}

function oval(c, x, y, rx, ry, color, tilt = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, tilt, 0, tau);
  c.fillStyle = color;
  c.fill();
}

function line(c, x, y, x2, y2, color, weight = 1.5) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x2, y2);
  c.strokeStyle = color;
  c.lineWidth = weight;
  c.stroke();
}

function wash(c, x, y, radius, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(255,208,128,0)');
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function sparkle(c, x, y, radius, color) {
  c.save(); c.translate(x, y); c.scale(radius, radius);
  shape(c, 'M0-1 Q.16-.14 .73 0 Q.15 .12 0 1 Q-.16 .12-.73 0 Q-.15-.13 0-1Z', color);
  c.restore();
}

// Fixed specks make the inks look printed, including when the picture is redrawn.
const grain = [new Path2D(), new Path2D()];
let paperSeed = 37681;
function paperRandom() {
  paperSeed = (Math.imul(paperSeed, 1664525) + 1013904223) >>> 0;
  return paperSeed / 4294967296;
}
for (let i = 0; i < 3500; i++) {
  const x = paperRandom() * 822, y = paperRandom() * 512;
  grain[i % 2].rect(x, y, .35 + paperRandom() * 1.08, .35 + paperRandom() * .78);
}
function printGrain(c) {
  shape(c, grain[0], '#2c233011');
  shape(c, grain[1], '#ffeacc29');
}

const palettes = [
  { wall: '#767491', low: '#aea0a6', floor: '#a27c70', near: '#c29880', sky: '#3d4965', rug: '#b67b7b', woven: '#cc9490' },
  { wall: '#68788d', low: '#a0a4ac', floor: '#927971', near: '#b79178', sky: '#354e68', rug: '#94758a', woven: '#b395a1' },
  { wall: '#827287', low: '#b69e9e', floor: '#9e776d', near: '#c5997b', sky: '#50506c', rug: '#b6786e', woven: '#cb9182' },
];

function roomShell(c, width, height, horizon, p) {
  let g = c.createLinearGradient(0, 0, 0, horizon);
  g.addColorStop(0, p.wall); g.addColorStop(1, p.low);
  c.fillStyle = g; c.fillRect(0, 0, width, horizon);
  const leaves = new Path2D();
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 20; col++) {
      const x = col * 49 + row % 2 * 24 - 8, y = 15 + row * 41;
      if (y > horizon - 20) continue;
      leaves.moveTo(x, y + 4); leaves.quadraticCurveTo(x - 6, y + 1, x - 5, y - 4);
      leaves.quadraticCurveTo(x, y - 2, x, y + 4);
      leaves.moveTo(x + 2, y + 1); leaves.quadraticCurveTo(x + 2, y - 5, x + 7, y - 7);
      leaves.quadraticCurveTo(x + 7, y - 1, x + 2, y + 1);
    }
  }
  shape(c, leaves, '#eee3cc17');
  g = c.createLinearGradient(0, horizon, 0, height);
  g.addColorStop(0, p.floor); g.addColorStop(1, p.near);
  c.fillStyle = g; c.fillRect(0, horizon, width, height - horizon);
  const depth = height - horizon;
  for (const fraction of [.18, .45, .83]) {
    const y = horizon + depth * fraction;
    line(c, 0, y + .9, width, y + .9, '#eed0aa55', 1.3);
    line(c, 0, y, width, y, '#5a47502b', 1.5);
  }
  for (const [x, yOctave, lean] of [[.13,0,-10],[.73,.18,12],[.31,.45,-17],[.94,.45,26],[.52,.83,-3]]) {
    const start = horizon + depth * yOctave;
    const end = horizon + depth * ({0:.18,.18:.45,.45:.83,.83:1}[yOctave]);
    line(c, x * width, start, x * width + lean, end, '#67515b44', 1.5);
  }
  // Small open grain marks follow the boards across the floor.
  for (let i = 0; i < 43; i++) {
    const x = (137 * i + 31) % width, y = horizon + 9 + (41 * i) % (depth - 12);
    const length = 5 + i % 6 * 4;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + length / 2, y - 1.5, x + length, y);
    c.strokeStyle = i % 2 ? '#6f515b32' : '#efc9a342'; c.lineWidth = 1; c.stroke();
  }
  c.fillStyle = '#6b626f'; c.fillRect(0, horizon - 16, width, 16);
  c.fillStyle = '#b2a1a4'; c.fillRect(0, horizon - 16, width, 3);
  c.fillStyle = '#827482'; c.fillRect(0, horizon - 11, width, 8);
  c.fillStyle = '#5447554d'; c.fillRect(0, horizon, width, 4);
}

function nightWindow(c, x, y, scale, sky, rainy = false) {
  c.save(); c.translate(x, y); c.scale(scale, scale);
  c.fillStyle = '#3d354735'; c.fillRect(5, 6, 152, 140);
  c.fillStyle = '#66596d'; c.fillRect(-3, -3, 152, 143);
  c.fillStyle = '#dfbb9b'; c.fillRect(0, 0, 146, 136);
  const glass = c.createLinearGradient(0, 7, 0, 132);
  glass.addColorStop(0, sky); glass.addColorStop(1, '#77809a');
  c.fillStyle = glass; c.fillRect(6, 6, 134, 124);
  // A narrow crescent, printed in warm cream against the night sky.
  shape(c, 'M113 19 C101 18 96 27 98 34 C101 46 114 49 122 39 C110 41 102 30 113 19Z', '#f7daa0');
  for (const [sx, sy, r] of [[16,37,2.8],[35,18,1.7],[49,51,3],[68,28,2.1],[80,45,1.8],[126,57,2.1],[22,74,2],[95,65,1.7],[58,72,1.4]]) {
    sparkle(c, sx, sy, r, '#ead4ae');
  }
  shape(c, 'M6 99 L16 95 16 90 24 90 24 93 37 89 49 98 61 98 61 92 70 92 70 86 81 86 81 94 95 94 108 84 123 94 139 94 139 129 6 129Z', '#626881');
  shape(c, 'M6 114 L22 101 38 114 45 114 45 109 58 109 58 104 76 104 76 114 90 114 105 103 117 113 138 112 138 130 6 130Z', '#4f566f');
  c.fillStyle = '#d7bd92';
  for (const [wx, wy] of [[18,115],[23,115],[60,112],[67,113],[103,118],[115,97]]) c.fillRect(wx, wy, 2, 3);
  if (rainy) {
    for (let i = 0; i < 26; i++) {
      const rx = 11 + (i * 39) % 123, ry = 12 + (i * 23) % 108;
      line(c, rx, ry, rx - 2, ry + 6, '#c7d7df75', 1.2);
    }
  }
  c.fillStyle = '#b09587'; c.fillRect(70, 5, 5, 126); c.fillRect(6, 76, 134, 4);
  line(c, 71, 5, 71, 129, '#eed2ac', 1.4);
  line(c, 6, 76, 139, 76, '#eed2ac', 1.3);
  shape(c, 'M-7 133 H151 L154 138 H-9Z', '#e4c5a0', '#806d74', 1.3);
  shape(c, 'M-5 139 H151 L149 143 H-5Z', '#9b8382');
  c.restore();
}

function plant(c, x, y, s = 1) {
  c.save(); c.translate(x, y); c.scale(s, s);
  shape(c, 'M0 0 Q-2-19-12-31 M1-2 Q0-35 9-43 M0-3 Q5-19 19-25', null, '#4f5860', 1.6);
  for (const [lx, ly, rx, ry, rotation, tone] of [
    [-10,-25,4.3,10,-.85,'#76847e'],[-13,-33,3.8,10,-.47,'#9ba28a'],[2,-25,4.4,11,.3,'#849582'],
    [8,-39,4,10,.62,'#a4aa90'],[12,-19,4.5,10,.86,'#869783'],[-5,-14,4.7,9,-.97,'#657a73'],
  ]) oval(c, lx, ly, rx, ry, tone, rotation);
  shape(c, 'M-13-3 Q0-6 13-3 L10 15 Q0 20-10 15Z', '#c58a77', '#735e69', 1.4);
  shape(c, 'M-13-2 Q0 1 13-2', null, '#ecd1aa', 2);
  for (const xx of [-6,0,6]) line(c, xx, 3, xx * .83, 12, '#ab746c', 1.2);
  c.restore();
}

function shelf(c, x, y, scale) {
  c.save(); c.translate(x, y); c.scale(scale, scale);
  shape(c, 'M6 9 H17 V22 Q11 16 6 16 Z M132 9 H143 V22 Q138 14 132 15Z', '#746775');
  shape(c, 'M0 0 H151 L147 5 H-3Z', '#d9b39b', '#705e6b');
  c.fillStyle = '#a28280'; c.fillRect(-2, 5, 149, 4);
  const books = [[13,10,26,'#b48183'],[25,7,31,'#c2a182'],[34,10,24,'#7d8995'],[46,7,33,'#ada0aa']];
  for (const [bx, bw, bh, col] of books) {
    c.fillStyle = col; c.fillRect(bx, -bh, bw, bh);
    line(c, bx + 1, -5, bx + bw - 1, -5, '#e9cdad99', 1.5);
    line(c, bx + 1, -bh + 3, bx + bw - 1, -bh + 3, '#dec1a8', .9);
  }
  shape(c, 'M54-26 L61-29 73-2 66 0Z', '#ac8981', '#7d6a75', 1);
  plant(c, 118, -12, .86);
  c.restore();
}

function readingLamp(c, x, y, scale) {
  c.save(); c.translate(x, y); c.scale(scale, scale);
  wash(c, -1, 7, 123, 'rgba(255,214,141,.34)');
  shape(c, 'M-27 22 Q-9 65-39 129 L36 129 Q19 74 31 22Z', '#ffdda614');
  line(c, 1, 10, 1, 147, '#635361', 5);
  line(c, 0, 31, 0, 145, '#bd9e86', 1.5);
  oval(c, 1, 148, 22, 4.5, '#79646c'); oval(c, 0, 146, 18, 3, '#bea087');
  shape(c, 'M-32 20 L-20-19 Q-2-24 18-20 L33 21 Q1 31-32 20Z', '#d9ab82', '#836777', 1.4);
  shape(c, 'M-18-18 L-26 20 Q-4 26 22 22 L12-19Z', '#efd09a');
  for (const lx of [-15,-5,6,16]) line(c, lx, -16, lx * 1.35, 20, '#b7847160', 1);
  shape(c, 'M-32 20 Q-1 30 33 21 Q3 37-32 20Z', '#f7dc9d');
  line(c, 16, 29, 16, 46, '#886e6c', 1);
  oval(c, 16, 47, 1.5, 2.2, '#e3bc7c');
  c.restore();
}

function framedPrint(c, x, y, s, rotation = 0) {
  c.save(); c.translate(x, y); c.rotate(rotation); c.scale(s, s);
  shape(c, 'M-1 0 H46 V55 H-1Z', '#99818a', '#6c5e73', 1.5);
  c.fillStyle = '#ddc4a9'; c.fillRect(2, 3, 40, 48);
  c.fillStyle = '#a7a0a1'; c.fillRect(6, 7, 32, 40);
  shape(c, 'M7 40 Q16 32 23 37 Q31 41 37 30 V46 H7Z', '#7a7e80');
  oval(c, 27, 18, 6, 6, '#e7c496');
  shape(c, 'M16 40 Q19 32 16 25 M17 32 Q12 30 12 26 Q17 27 17 32 M17 29 Q21 28 21 23 Q17 25 17 29', null, '#666f75', 1.1);
  c.restore();
}

// A woven rug in perspective. The fringe extends along both short ends.
function rug(c, p, hero) {
  c.save();
  if (hero) c.transform(1, -.055, .32, 1, -48, 367);
  else c.transform(1, 0, .23, 1, -20, 287);
  const width = hero ? 695 : 839, depth = hero ? 130 : 101;
  const edge = '#815d6b';
  for (let y = 6; y < depth; y += 5) {
    line(c, 14, y, 4 + y % 3, y + 2, '#d9b098', 2.5);
    line(c, width - 20, y, width - 8 - y % 2, y + 2, '#d9b098', 2.5);
  }
  c.fillStyle = '#654b592b'; c.fillRect(14, 3, width - 32, depth);
  c.fillStyle = edge; c.fillRect(13, 0, width - 32, depth);
  c.fillStyle = p.rug; c.fillRect(15, 2, width - 36, depth - 5);
  c.fillStyle = p.woven; c.fillRect(24, 10, width - 54, depth - 21);
  const trim = hero ? '#e5b095' : '#d4a49a';
  for (const y of [5, depth - 6]) line(c, 17, y, width - 23, y, trim, 1.5);
  for (const x of [28, width - 34]) line(c, x, 11, x, depth - 13, trim, 2);
  for (const y of [14, depth - 15]) {
    for (let x = 36; x < width - 38; x += 17) {
      shape(c, 'M' + x + ' ' + y + 'l4-2 4 2-4 2Z', '#f1c3a682');
    }
  }
  for (let y = 28; y < depth - 22; y += 20) {
    for (let x = 52 + y % 40; x < width - 42; x += 72) {
      line(c, x - 4, y, x + 4, y, '#8f64734a', 1.2);
      line(c, x - 1, y + 2, x + 4, y + 2, '#e8b8a377', 1);
    }
  }
  c.restore();
}

export function drawRoom(c, roomIndex = 0) {
  const p = palettes[roomIndex] ?? palettes[0];
  c.save(); c.beginPath(); c.rect(0, 0, 820, 420); c.clip();
  c.lineCap = 'round'; c.lineJoin = 'round';
  roomShell(c, 820, 420, 260, p);
  nightWindow(c, 48, 23, .98, p.sky, roomIndex === 1);
  shelf(c, 580, 81, .96);
  framedPrint(c, 260, 42, .84, -.045);
  framedPrint(c, 315, 53, .60, .025);
  readingLamp(c, 762, 119, .94);
  rug(c, p, false);
  printGrain(c);
  c.restore();
}

function book(c, x, y, width, height, angle, cover, spine = false) {
  c.save(); c.translate(x, y); c.rotate(angle);
  const left = -width / 2, right = width / 2;
  const outline = new Path2D();
  outline.moveTo(left, -height / 2); outline.lineTo(right, -height / 2);
  outline.lineTo(right + 6, -height / 2 - 4); outline.lineTo(left + 6, -height / 2 - 4); outline.closePath();
  shape(c, outline, cover, ink, 1.4);
  c.fillStyle = spine ? cover : '#dfc59f'; c.fillRect(left, -height / 2, width, height);
  if (spine) {
    for (const bx of [left + 8, left + 11, right - 14, right - 11]) {
      line(c, bx, -height / 2 + 1, bx, height / 2 - 1, '#ecd29c', 1);
    }
    line(c, left + 19, -height / 2 + 2, right - 22, -height / 2 + 2, '#ffdbb260', 1);
    shape(c, 'M-4 0q4-5 8 0-4 5-8 0Z', null, '#e3c793', 1);
  } else {
    for (let n = -height / 2 + 3; n < height / 2 - 1; n += 3) {
      line(c, left + 12 + Math.abs(n) % 5, n, right - Math.abs(n) % 11 - 2, n, '#b39b82', .8);
    }
    c.fillStyle = cover; c.fillRect(left, -height / 2, 10, height);
    line(c, left + 8, -height / 2 + 1, left + 8, height / 2 - 1, '#d5b099', .9);
  }
  line(c, left - 1, -height / 2, right + 1, -height / 2, ink, 2.4);
  line(c, left - 1, height / 2, right + 1, height / 2, ink, 2.6);
  line(c, left, height / 2, right + 1, height / 2, cover, 1.25);
  line(c, left, -height / 2, left, height / 2, ink, 1.2);
  line(c, right, -height / 2, right, height / 2, ink, 1.15);
  c.restore();
}

const cushion = new Path2D('M-47-17 Q-54-25-45-24 Q-36-20-30-22 Q-5-30 31-22 Q39-20 45-23 Q53-25 50-17 Q46-9 49 1 Q53 10 47 17 Q54 25 46 24 Q37 21 28 24 Q-4 30-31 23 Q-38 21-45 24 Q-54 27-49 17 Q-55 7-50-3 Q-45-9-47-17Z');
function pillow(c, x, y, width, height, angle, base, light, dark, striped = false) {
  c.save(); c.translate(x, y); c.rotate(angle); c.scale(width / 104, height / 52);
  shape(c, cushion, base);
  c.save(); c.clip(cushion);
  shape(c, 'M-56 3 Q-27 19 2 16 Q38 17 56 3 V30 H-56Z', dark);
  if (striped) {
    for (let xx = -72; xx < 61; xx += 15) {
      const band = new Path2D();
      band.moveTo(xx, -34); band.quadraticCurveTo(xx + 9, -2, xx + 5, 32);
      c.strokeStyle = light; c.lineWidth = 3.2; c.stroke(band);
    }
  }
  c.restore();
  c.save(); c.scale(.95, .87);
  shape(c, cushion, null, light, 1.4);
  c.setLineDash([2.1, 3.5]); shape(c, 'M-39 17 C-18 25 16 24 39 16', null, dark, 1);
  c.restore();
  shape(c, 'M-47-17q7 2 10 7m-10 27q5-5 10-6m84-28q-5 3-9 8m9 25q-4-4-10-5', null, dark, 1.5);
  shape(c, cushion, null, ink, 1.55);
  c.restore();
}

function lights(c, from, to, sag, count) {
  const [x1, y1] = from, [x2, y2] = to;
  const cord = new Path2D();
  cord.moveTo(x1, y1);
  cord.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + 2 * sag, x2, y2);
  shape(c, cord, null, '#524750', 1.7);
  for (let n = 0; n < count; n++) {
    const t = (n + .48) / count;
    const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t + 4 * sag * t * (1 - t);
    wash(c, x, y + 5, 10, 'rgba(255,214,126,.35)');
    line(c, x, y, x + .5, y + 3.1, '#665349', 2.2);
    oval(c, x + .5, y + 5.6, 2.45, 3.15, n % 3 === 0 ? '#ffe3a1' : '#ffdc8d', -.12);
    oval(c, x, y + 4.9, .78, 1.14, '#fff2c5');
  }
}

// The coordinates follow the ridge and hem in perspective. Checks and
// stitching follow the same folds as the silhouette of the blanket.
function clothPoint(u, v) {
  const frontX = 302 + 147 * v - 11 * Math.sin(Math.PI * v);
  const backX = 455 + 136 * v - 6 * Math.sin(Math.PI * v);
  const frontY = 116 + 249 * v, backY = 86 + 239 * v;
  return {
    x: frontX + (backX - frontX) * u + 3 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v),
    y: frontY + (backY - frontY) * u + 12 * Math.sin(Math.PI * u) * (1 - v) + 4 * Math.sin(5 * Math.PI * u) * v,
  };
}
function clothLine(path, fromU, fromV, toU, toV, begin = false) {
  const count = 12;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const point = clothPoint(fromU + (toU - fromU) * t, fromV + (toV - fromV) * t);
    if (!i && begin) path.moveTo(point.x, point.y); else path.lineTo(point.x, point.y);
  }
}
function panel(u1, v1, u2, v2) {
  const path = new Path2D();
  clothLine(path, u1, v1, u2, v1, true); clothLine(path, u2, v1, u2, v2);
  clothLine(path, u2, v2, u1, v2); clothLine(path, u1, v2, u1, v1);
  path.closePath(); return path;
}

function plaidBlanket(c) {
  const fabric = panel(0, 0, 1, 1);
  shape(c, fabric, '#efca8d', '#6f5360', 3);
  c.save(); c.clip(fabric);
  const cols = 5, rows = 8;
  const weave = [['#f0cd94', '#dea171'], ['#dd9a70', '#c57857']];
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < rows; row++) {
      const color = weave[col % 2][row % 2];
      shape(c, panel(col / cols, row / rows, (col + 1) / cols, (row + 1) / rows), color, color, .65);
    }
  }
  // Thin double threads crossing the broad colored yarn.
  const fine = new Path2D(), glints = new Path2D();
  for (let i = 0; i < cols; i++) {
    clothLine(fine, (i + .19) / cols, 0, (i + .19) / cols, 1, true);
    clothLine(glints, (i + .27) / cols, 0, (i + .27) / cols, 1, true);
  }
  for (let i = 0; i < rows; i++) {
    clothLine(fine, 0, (i + .18) / rows, 1, (i + .18) / rows, true);
    clothLine(glints, 0, (i + .24) / rows, 1, (i + .24) / rows, true);
  }
  shape(c, fine, null, '#a45f5259', 1.1);
  shape(c, glints, null, '#ffe3b79c', 1.2);
  shape(c, panel(.05, 0, .10, 1), '#fff0bd39');
  shape(c, panel(.32, 0, .38, 1), '#854c4a1c');
  shape(c, panel(.82, 0, .85, 1), '#80504f20');
  // A small hand-sewn star patch on the outer blanket.
  const a = clothPoint(.46, .44), b = clothPoint(.74, .44), d = clothPoint(.46, .63);
  c.save(); c.transform((b.x - a.x) / 42, (b.y - a.y) / 42, (d.x - a.x) / 42, (d.y - a.y) / 42, a.x, a.y);
  shape(c, 'M1 2L39 0 41 39 2 41Z', '#737f8d', '#685d68', 1.4);
  c.setLineDash([2.5, 2.5]); shape(c, 'M4 5L36 3 38 36 5 38Z', null, '#e2cdb1', .9); c.setLineDash([]);
  shape(c, 'M21 6l4 10 11 1-8 7 3 11-10-6-10 6 3-11-8-7 11-1Z', '#efd49a');
  c.restore(); c.restore();
  shape(c, panel(0, .965, 1, 1), '#dca47a', '#8a655f', 1.15);
  const seam = new Path2D(); clothLine(seam, 0, .98, 1, .98, true);
  c.save(); c.setLineDash([2.3, 3.1]); shape(c, seam, null, '#ffe3ae', 1.2); c.restore();
  for (let i = 0; i <= 20; i++) {
    const pt = clothPoint((i + .4) / 21, 1);
    line(c, pt.x, pt.y + 1, pt.x + 1.5, pt.y + 6 + i % 3, '#9c7168', 2);
    line(c, pt.x + .6, pt.y + 1.7, pt.x + 1.7, pt.y + 5.2 + i % 3, '#e9bf8b', 1.1);
  }
}

function fortInterior(c) {
  const opening = new Path2D('M300 116 Q253 208 181 279 Q138 326 86 345 L124 379 Q268 406 443 380 L451 357 Q361 226 300 116Z');
  const glow = c.createRadialGradient(282, 318, 2, 279, 317, 207);
  glow.addColorStop(0, '#a37367'); glow.addColorStop(.55, '#745463'); glow.addColorStop(1, '#403a50');
  shape(c, opening, glow, '#564357', 2);
  c.save(); c.clip(opening);
  shape(c, 'M288 104 Q260 231 193 351 L116 385 73 348Z', '#493c5559');
  shape(c, 'M309 126 Q334 225 395 320 L453 384 451 292Z', '#513b533f');
  shape(c, 'M115 369 Q236 341 344 332 Q393 335 451 354 L453 390H111Z', '#8a6566');
  shape(c, 'M135 374 Q264 352 344 343 Q404 346 430 354', null, '#d5a38566', 1.7);
  for (const [sx, sy, r] of [[260,228,3],[225,275,2.5],[277,190,2.7],[314,258,3.5],[349,299,2.6],[241,317,2.4],[327,215,2.2]]) {
    sparkle(c, sx, sy, r, '#eed09a88');
  }
  pillow(c, 274, 342, 95, 33, -.055, '#959b90', '#bfd1b7', '#727d77', true);
  lights(c, [151, 286], [296, 150], 20, 8);
  lights(c, [296, 150], [407, 302], 12, 7);
  c.restore();
}

function frontCurtains(c) {
  const outer = new Path2D('M302 116 Q273 163 228 217 Q184 270 138 305 Q109 327 76 335 Q74 347 85 354 Q98 365 111 356 Q119 368 132 360 Q146 358 154 342 Q166 324 178 319 Q198 291 214 270 Q270 210 302 135Z');
  shape(c, outer, '#ca8368', '#785861', 2);
  c.save(); c.clip(outer);
  shape(c, 'M295 120 Q236 231 158 292 Q122 336 108 372 L89 365 Q115 324 152 286 Q227 216 295 120Z', '#e3a883');
  shape(c, 'M275 161 Q228 231 175 287 Q142 325 130 373 L121 373 Q141 322 166 287 Q226 225 275 161Z', '#9f655e');
  shape(c, 'M295 137 Q248 231 184 293 Q167 312 152 349', null, '#f2c18a', 2.1);
  c.save(); c.setLineDash([3, 5]);
  shape(c, 'M298 123 Q223 226 155 296 Q112 330 77 343', null, '#f6d39b', 2);
  c.restore(); c.restore();
  // The gathered edge of the second cloth frames the front of the den.
  shape(c, 'M302 113 Q317 117 324 141 Q364 218 411 291 Q429 325 458 358 Q458 368 450 374 L439 368 Q431 375 422 365 Q408 345 396 316 Q347 223 310 166 Q299 145 294 130Z', '#dbab77', '#795e60', 1.8);
  shape(c, 'M307 127 Q347 208 400 294 Q417 333 442 363', null, '#f2c994', 5.1);
  c.save(); c.setLineDash([3.6, 4]);
  shape(c, 'M309 128 Q346 207 399 296 Q416 332 439 361', null, '#9c7266', 1.25);
  c.restore();
  shape(c, 'M148 314 Q158 306 168 306 L176 312 Q164 314 157 322Z', '#e5bb83', '#896960', 1);
  shape(c, 'M167 313 Q165 329 160 343 M169 314 Q173 329 168 338', null, '#f2cb92', 1.6);
}

function seatedPlush(c, name, x, floor, width, tilt = 0, faceLeft = false, happy = false) {
  oval(c, x + 2, floor - .8, width * .41, width * .075, '#503e4c38');
  c.save(); c.translate(x, floor - width * 48 / 106);
  c.rotate(tilt); if (faceLeft) c.scale(-1, 1);
  drawPlush(c, name, width, happy);
  c.restore();
}

function threadSpool(c, x, y) {
  c.save(); c.translate(x, y); c.rotate(.25);
  shape(c, 'M-8-7 Q-5-10 7-9 L9 9 Q3 13-5 10Z', '#b67470', '#715b66', 1.05);
  oval(c, 0, -8.4, 10.5, 3.1, '#d6aa84'); oval(c, .2, -8.7, 3.1, 1.15, '#98766c');
  shape(c, 'M-9 10 Q0 15 10 8', null, '#dfb98c', 3.4);
  for (let n = -5; n < 8; n += 3) shape(c, 'M-7 ' + n + 'q7 3 15-1', null, '#df9c87', .95);
  c.restore();
}

export function drawCover(c) {
  c.save(); c.beginPath(); c.rect(0, 0, 680, 510); c.clip();
  c.lineCap = 'round'; c.lineJoin = 'round';
  roomShell(c, 680, 510, 304, palettes[0]);
  nightWindow(c, 38, 29, 1.08, palettes[0].sky);
  framedPrint(c, 252, 31, .79, -.055);
  shelf(c, 487, 63, .97);
  readingLamp(c, 631, 170, .95);
  rug(c, palettes[0], true);
  oval(c, 348, 382, 258, 26, '#5344533d', -.042);
  oval(c, 573, 349, 49, 9, '#56424e3d', -.04);
  book(c, 567, 341, 83, 15, -.03, '#888a9a', true);
  book(c, 577, 325, 84, 12, .015, '#a16a68');
  fortInterior(c);

  // The front left eave rests on books, the far eave on a squashed pillow.
  pillow(c, 110, 390, 129, 36, -.075, '#7c9091', '#adbbb0', '#64777c', true);
  book(c, 116, 369, 121, 16, -.052, '#a65f68', true);
  book(c, 124, 350, 101, 14, .035, '#77798d');
  pillow(c, 452, 391, 111, 34, .035, '#ba867a', '#e2b3a0', '#a26f6c');
  book(c, 455, 372, 107, 13, -.028, '#7d8389', true);
  book(c, 453, 357, 91, 10.5, .04, '#bd9277');
  plaidBlanket(c);
  frontCurtains(c);
  // The blanket's corners are held with little wooden pegs.
  shape(c, 'M294 119L298 105 304 105 301 122Z', '#ceae84', '#725f67', 1.2);
  line(c, 297, 115, 302, 117, '#7a6362', 1.25);
  shape(c, 'M450 89L453 78 459 77 457 92Z', '#cfac80', '#765f64', 1.2);
  line(c, 452, 86, 457, 87, '#786261', 1.15);

  // Three familiar, completely round stuffies grouped at the warm entrance.
  seatedPlush(c, 'pepper', 213, 389, 88, -.07);
  seatedPlush(c, 'pee', 372, 388, 76, .065, true, true);
  seatedPlush(c, 'pepsi', 293, 408, 111, -.065);
  // Sewing supplies in the foreground pick up the rug's warm tones.
  shape(c, 'M563 436 C538 443 515 431 520 424 C525 415 553 428 537 439 Q513 454 488 445 Q468 438 461 446', null, '#9b626a', 1.4);
  threadSpool(c, 565, 432);
  printGrain(c);
  c.restore();
}
