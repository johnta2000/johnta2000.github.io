import { drawPlush } from '../corgi-curling/plush.mjs?v=4';

const W = 1000, H = 500, TAU = Math.PI * 2;
const terracotta = { ink: '#ad5945', bed: '#b46c57', welt: '#d78d73', dark: '#794f43', line: '#bb715d' };
const jade = { ink: '#377268', bed: '#578679', welt: '#85a695', dark: '#35574e', line: '#58887b' };

// The enamel and the two padded end pockets share one continuous cutout.
const well = new Path2D(
  'M70 26H930Q958 26 958 54V156H975Q992 156 992 173V327Q992 344 975 344H958V446' +
  'Q958 474 930 474H70Q42 474 42 446V344H25Q8 344 8 327V173Q8 156 25 156H42V54Q42 26 70 26Z'
);
const bed = new Path2D('M42 156H26Q8 156 8 174V326Q8 344 26 344H42Z');
const bolster = new Path2D('M43 159H28Q14 159 14 175V325Q14 341 28 341H43');
const stick = new Path2D('M-31 -22L12 19Q14 21 18 21L34 18');
const biscuit = new Path2D();
for (let i = 0; i < 120; i++) {
  const angle = i / 120 * TAU;
  const radius = .966 + .034 * Math.cos(angle * 12);
  const x = radius * Math.cos(angle), y = radius * Math.sin(angle);
  if (i) biscuit.lineTo(x, y); else biscuit.moveTo(x, y);
}
biscuit.closePath();

function line(c, x1, y1, x2, y2, color, width = 1) {
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
  c.lineWidth = width; c.strokeStyle = color; c.stroke();
}

function oval(c, x, y, rx, ry, color) {
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fillStyle = color; c.fill();
}

function ring(c, x, y, radius, color, width, start = 0, end = TAU) {
  c.beginPath(); c.arc(x, y, radius, start, end);
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}

function plate(c, x, y, w, h, curve, color) {
  c.beginPath(); c.roundRect(x, y, w, h, curve); c.fillStyle = color; c.fill();
}

function enamel(c) {
  const paint = c.createLinearGradient(35, 20, 860, 500);
  paint.addColorStop(0, '#f5f1dd');
  paint.addColorStop(.40, '#edf0df');
  paint.addColorStop(1, '#dce9da');
  c.fillStyle = paint; c.fill(well);
  c.save(); c.clip(well);

  // Actual-looking air holes, with a little lip catching the light below.
  c.fillStyle = '#fffdf16e';
  c.beginPath();
  for (let row = 0; row < 32; row++) {
    const y = 35 + row * 14.5;
    for (let x = 49 + (row % 2) * 7.25; x < 957; x += 14.5) {
      c.moveTo(x + 1.05, y + .7); c.arc(x, y + .7, 1.05, 0, TAU);
    }
  }
  c.fill();
  c.fillStyle = '#5476643d';
  c.beginPath();
  for (let row = 0; row < 32; row++) {
    const y = 35 + row * 14.5;
    for (let x = 49 + (row % 2) * 7.25; x < 957; x += 14.5) {
      c.moveTo(x + .83, y); c.arc(x, y, .83, 0, TAU);
    }
  }
  c.fill();

  // A shallow shadow inside the pressed rim gives the cushion an edge.
  c.strokeStyle = '#536b5433'; c.lineWidth = 9; c.stroke(well);
  c.strokeStyle = '#3e56463b'; c.lineWidth = 4; c.stroke(well);
  c.restore();
}

function centerMark(c) {
  c.save(); c.translate(W / 2, H / 2);
  line(c, 0, -224, 0, -66, '#6c938477', 2.3);
  line(c, 0, 66, 0, 224, '#6c938477', 2.3);
  ring(c, 0, 0, 64, '#6c938486', 2.5);
  ring(c, 0, 0, 59.5, '#8aa09350', .9);

  // A small screened hockey-club crest on the center face-off spot.
  c.strokeStyle = '#73938260'; c.lineWidth = 5.5; c.lineJoin = 'round'; c.lineCap = 'round';
  for (const flip of [1, -1]) {
    c.save(); c.scale(flip, 1); c.stroke(stick);
    for (const x of [-28, -24]) line(c, x - 1, x + 11, x + 2, x + 7, '#f8f6e4', 1.4);
    c.restore();
  }
  c.fillStyle = '#cfddce'; c.strokeStyle = '#8da99b80'; c.lineWidth = .1;
  c.save(); c.translate(0, 9); c.scale(10.8, 10.8); c.fill(biscuit); c.stroke(biscuit); c.restore();
  for (const [x, y] of [[0, 9], [-4, 6], [4, 6], [0, 13]]) oval(c, x, y, 1, 1, '#93ac9b');
  c.restore();
}

function endMarkings(c, team) {
  // This is drawn for the left end, then mirrored for the right end.
  c.save();
  c.beginPath(); c.ellipse(42, 250, 115, 124, 0, -Math.PI / 2, Math.PI / 2);
  c.fillStyle = team.ink + '0c'; c.fill();
  c.strokeStyle = team.line + '9c'; c.lineWidth = 2.3; c.stroke();
  c.setLineDash([3.4, 6]);
  c.beginPath(); c.ellipse(42, 250, 109.5, 118.5, 0, -Math.PI / 2, Math.PI / 2); c.strokeStyle = team.line + '80'; c.lineWidth = 1; c.stroke();
  c.setLineDash([]);
  for (const y of [132, 368]) {
    ring(c, 264, y, 28, team.line + '4f', 1.35);
    oval(c, 264, y, 3.4, 3.4, team.line + '98');
    for (const direction of [-1, 1]) {
      line(c, 264 + direction * 22, y - 3.5, 264 + direction * 22, y + 3.5, team.line + '82', 1.5);
    }
  }
  c.restore();
}

function dogBed(c, team) {
  // The welt runs around three sides. The fourth side opens straight onto the rink.
  c.save(); c.clip(bed);
  const cushion = c.createLinearGradient(8, 0, 42, 0);
  cushion.addColorStop(0, team.dark); cushion.addColorStop(.45, team.bed); cushion.addColorStop(1, team.welt);
  c.fillStyle = cushion; c.fill(bed);
  for (let y = 134; y < 367; y += 18) {
    line(c, 15, y, 43, y + 17, '#fff0d532', 1.4);
    line(c, 15, y + 17, 43, y, '#55372922', 1.2);
  }
  c.restore();

  c.save(); c.lineCap = 'round';
  for (const [width, color] of [[13, team.dark], [9, team.bed], [5.5, team.welt]]) {
    c.lineWidth = width; c.strokeStyle = color; c.stroke(bolster);
  }
  c.strokeStyle = '#fff0d2be'; c.lineWidth = 1.3; c.setLineDash([2.5, 4.2]); c.stroke(bolster);
  c.setLineDash([]);
  // A little woven tag sits on the back of the bed, away from the opening.
  plate(c, 8.7, 239, 9.2, 21, 2, '#f0d6a2');
  for (const y of [244, 248, 252, 256]) line(c, 11, y, 15.4, y, team.dark + '9c', .9);
  c.setLineDash([4, 6]);
  line(c, 42, 167, 42, 333, team.dark + '68', 1.4);
  c.restore();
}

function rivet(c, x, y, angle) {
  c.save(); c.translate(x, y); c.rotate(angle);
  oval(c, 0, .8, 4.6, 4.6, '#153831');
  oval(c, 0, 0, 3.8, 3.8, '#bfaa75');
  ring(c, 0, 0, 3.1, '#e5ce92', .8, Math.PI, Math.PI * 1.84);
  line(c, -1.8, .4, 1.8, .4, '#ebd69c', 1);
  line(c, -1.8, -.2, 1.8, -.2, '#6a6551', 1.2);
  c.restore();
}

function paintTable(c) {
  const green = c.createLinearGradient(0, 0, 95, H);
  green.addColorStop(0, '#486c59'); green.addColorStop(.38, '#32584c'); green.addColorStop(1, '#244a41');
  plate(c, 0, 0, W, H, 32, '#173b34');
  plate(c, 1.5, 1.5, W - 3, H - 4, 30.5, '#69816a');
  plate(c, 3, 3, W - 6, H - 7, 29.5, green);
  c.beginPath(); c.roundRect(7.5, 7.5, 985, 484, 25);
  c.strokeStyle = '#c8b98aaf'; c.lineWidth = 1.2; c.stroke();
  c.strokeStyle = '#16372f'; c.lineWidth = 6; c.stroke(well);
  c.strokeStyle = '#b1a47c'; c.lineWidth = 2.8; c.stroke(well);
  enamel(c);

  centerMark(c);
  for (const [i, team] of [terracotta, jade].entries()) {
    c.save();
    if (i) { c.translate(W, 0); c.scale(-1, 1); }
    endMarkings(c, team);
    dogBed(c, team);
    // Enamel racing stripes inset on each player's rail.
    for (const y of [15.8, 484.1]) {
      for (const [offset, length] of [[0, 70], [78, 12], [97, 6]]) {
        line(c, 87 + offset, y, 87 + offset + length, y, team.welt, 2.6);
      }
    }
    rivet(c, 25, 17, -.5); rivet(c, 25, 482.1, .35);
    c.restore();
  }
  for (const x of [369, 631]) {
    rivet(c, x, 16.5, -.36); rivet(c, x, 483, .53);
  }
  // Narrow inlays face both seats across the table.
  for (const y of [16.4, 482.8]) {
    line(c, 454, y, 489, y, '#c8b98b80', 1);
    line(c, 511, y, 546, y, '#c8b98b80', 1);
    c.save(); c.translate(500, y); c.rotate(Math.PI / 4);
    c.fillStyle = '#d9c991'; c.fillRect(-2.4, -2.4, 4.8, 4.8); c.restore();
  }
}

/** A scalloped, docked biscuit with a browned edge, centered at (x, y). */
export function drawBiscuit(c, x, y, radius, angle = 0) {
  c.save(); c.translate(x, y); c.scale(radius, radius); c.rotate(angle);
  c.fillStyle = '#a66332'; c.fill(biscuit);
  c.strokeStyle = '#854c2d'; c.lineWidth = .085; c.stroke(biscuit);
  c.scale(.95, .95);
  const baked = c.createLinearGradient(-.65, -.85, .5, .9);
  baked.addColorStop(0, '#ffe0a0'); baked.addColorStop(.46, '#eeb76c'); baked.addColorStop(1, '#d69146');
  c.fillStyle = baked; c.fill(biscuit);
  c.save(); c.scale(.85, .85); c.strokeStyle = '#b9783e'; c.lineWidth = .045; c.stroke(biscuit); c.restore();
  for (const [px, py] of [[0, 0], [-.43, 0], [.43, 0], [-.21, -.38], [.21, -.38], [-.21, .38], [.21, .38]]) {
    oval(c, px, py + .037, .075, .072, '#ffe0a5');
    oval(c, px, py, .072, .068, '#985d32');
  }
  c.restore();
}

function toy(c, id, x, y, width, mirror, tilt, happy) {
  c.save(); c.translate(x, y); c.rotate(tilt);
  if (mirror) c.scale(-1, 1);
  drawPlush(c, id, width, happy); c.restore();
}

function striker(c, paddle, index, held, happy, faceAngle) {
  const { x, y } = paddle, team = index ? jade : terracotta;
  if (held) {
    c.save(); c.setLineDash([4, 7]); ring(c, x, y, 45.5, team.ink + 'b0', 2.4); c.restore();
  }
  oval(c, x + 1, y + 3.7, 40.8, 39.4, '#3a514039');
  oval(c, x, y + 1.1, 40, 39.4, team.dark);
  oval(c, x, y - .5, 38.8, 38.8, team.ink);
  ring(c, x, y - 1, 37.5, team.welt, 1.7);
  toy(c, index ? 'pepper' : 'pepsi', x, y - 1, 79, index === 1, faceAngle, happy);
}

function seatScore(c, player, score) {
  c.save();
  c.translate(player ? 979 : 21, player ? 400 : 100);
  c.rotate(player ? -Math.PI / 2 : Math.PI / 2);
  plate(c, -18, -13.5, 36, 27, 4, '#b9a27b');
  plate(c, -17, -12.5, 34, 25, 3, '#173b35');
  plate(c, -13, -10.3, 26, 21, 2, '#ecdfbd');
  c.font = 'bold 20px ui-monospace, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#294940'; c.fillText(String(score), 0, 1);
  c.restore();
}

function guest(c, x, y, attached, angle, reduceMotion, faceAngle) {
  const tilt = reduceMotion ? 0 : Math.sin(angle) * (attached ? .26 : .14);
  oval(c, x + 1.5, y + 5, 31.8, 30, '#35493837');
  c.save(); c.translate(x, y); c.rotate(faceAngle + tilt);
  drawPlush(c, 'pee', 71.5, attached);
  if (attached) drawBiscuit(c, -6, 15, 11.5, -.29);
  c.restore();
}

function speedLines(c, puck, radius) {
  const speed = Math.hypot(puck.vx, puck.vy);
  if (speed < 240) return;
  const length = Math.min(33, (speed - 150) / 18);
  c.save(); c.translate(puck.x, puck.y); c.rotate(Math.atan2(puck.vy, puck.vx)); c.lineCap = 'round';
  line(c, -radius - 4, -radius * .31, -radius - length, -radius * .31, '#b6905e7d', 2.4);
  line(c, -radius - 7, radius * .17, -radius - length * .68 - 5, radius * .17, '#b6905e60', 1.6);
  c.restore();
}

export function createRink(canvas) {
  const c = canvas.getContext('2d'), background = document.createElement('canvas');
  let cachedWidth = 0, cachedHeight = 0;
  return function draw(state, options = {}) {
    // client dimensions stay in landscape world space when the wrapper is CSS-rotated.
    const density = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * density), height = Math.round(canvas.clientHeight * density);
    if (width < 1 || height < 1) return;
    if (width !== cachedWidth || height !== cachedHeight) {
      canvas.width = background.width = cachedWidth = width;
      canvas.height = background.height = cachedHeight = height;
      const b = background.getContext('2d'); b.setTransform(width / W, 0, 0, height / H, 0, 0);
      paintTable(b);
    }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, width, height); c.drawImage(background, 0, 0);
    c.setTransform(width / W, 0, 0, height / H, 0, 0);
    const { puck, pee } = state;
    const faceAngle = options.portrait ? -Math.PI / 2 : 0;
    for (const [i, paddle] of state.paddles.entries()) {
      seatScore(c, i, state.scores[i]);
      striker(c, paddle, i, i ? options.rightHeld : options.leftHeld,
        (state.phase === 'goal' || state.phase === 'finished') && state.scorer === i, faceAngle);
    }
    if (pee.mode === 'approach' || pee.mode === 'exit') {
      guest(c, pee.x, pee.y, false, (pee.x + pee.y) / 28, options.reduceMotion, faceAngle);
    }
    const attached = pee.mode === 'puck';
    if (!options.reduceMotion) speedLines(c, puck, attached ? 33 : 21);
    if (attached) {
      guest(c, puck.x, puck.y, true, puck.angle, options.reduceMotion, faceAngle);
    } else {
      oval(c, puck.x + 1.1, puck.y + 2.9, 21.7, 21.1, '#53462f42');
      drawBiscuit(c, puck.x, puck.y, 20.4, options.reduceMotion ? 0 : puck.angle);
    }
  };
}
