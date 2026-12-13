// All the toys use the same stuffed body. The origin is the middle of the
// ball, so a change of pose never moves its center on the curling rink.
const coats = {
  pepsi: { fur: '#dda86b', light: '#e8b87d', shade: '#c18d59', edge: '#896443', seam: '#a47a52' },
  pepper: { fur: '#a1a4a5', light: '#b4b6b5', shade: '#898e90', edge: '#5c6363', seam: '#787d7e' },
  poop: { fur: '#9b87b2', light: '#b8a4cd', shade: '#7b6991', edge: '#574568', seam: '#725f87' },
  pee: { fur: '#e8d485', light: '#f2e2a2', shade: '#cfb972', edge: '#8d7c4e', seam: '#ae9b63' },
};

const body = new Path2D();
body.arc(0, 0, 48, 0, Math.PI * 2);
const belly = new Path2D(
  'M-53 24 C-39 28-30 28-20 25 C-14 23-12 18-4 15 C5 12 12 8 13 0 ' +
  'C15-10 8-20 10-28 C11-33 16-35 20-29 C26-20 23-8 31-1 ' +
  'C36 4 43 0 52-1 L60 55 H-56 Z',
);
const backEar = new Path2D('M-33-23 C-35-30-33-50-29-54 C-25-60-14-49-9-35 Z');
const frontEar = new Path2D('M17-35 C22-46 31-60 37-55 C42-51 43-32 40-22 Z');
const backLining = new Path2D('M-29-33 Q-30-50-27-49 Q-22-49-17-37 Z');
const frontLining = new Path2D('M25-37 Q34-54 35-49 Q37-43 37-33 Z');
const sideSeam = new Path2D('M-13-47 C-32-32-40-4-31 17 Q-29 22-26 25');
const nose = new Path2D('M14 6 Q18 3 22 6 Q23 9 18 11 Q14 10 14 6 Z');
const mouth = new Path2D('M18 10.5 V13.3 Q15.4 17 12.6 14 M18 13.3 Q20.5 16.7 23 13.4');
const smileEyes = new Path2D('M-7 .2 Q-4-4 0-.3 M31-4.2 Q34-8 37-4.6');
const heart = new Path2D('M0 3 C-6-.8-8-4.8-4.8-6.8 Q-1.8-8.5 0-5.2 Q2-8.4 4.7-6.7 C8-4.8 6-.6 0 3Z');
const ink = '#382f2a';
const cream = '#fcf3e2';

function fill(c, path, color, outline, weight = 1.3) {
  c.fillStyle = color;
  c.fill(path);
  if (outline) {
    c.strokeStyle = outline;
    c.lineWidth = weight;
    c.stroke(path);
  }
}

function oval(c, x, y, rx, ry, angle, color, outline, weight = 1.2) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  if (outline) {
    c.lineWidth = weight;
    c.strokeStyle = outline;
    c.stroke();
  }
}

export function lookFor(name, theme) {
  if (theme !== 'b2b') return theme;
  return name === 'pepsi' || name === 'pee' ? 'isoxo' : 'isoknock';
}

// Accessories share the toy's local coordinates so they follow its tilt and scale.
const black = '#181620', red = '#ef303e', white = '#fffefa';
const band = new Path2D('M-43-6 C-46-66 35-72 46-12');
const cross = new Path2D('M-49-11 L-38 0 M-39-13 L-48 2');
const scarf = new Path2D('M-48 8 Q-22 32 42 18 L37 26 Q19 39 9 45 Q-20 39-44 25Z');
const xo = new Path2D('M-6 28 L2 36 M2 27 L-6 37');
const jersey = new Path2D('M-50 3 C-39 22 2 23 15 27 Q28 26 47 12 L50 55 H-50Z');
const piping = new Path2D('M-49 10 Q-38 23 13 31 M23 30 Q35 26 45 19 M-45 20 L-18 49 M-40 19 L-14 49');
const patch = new Path2D('M-9 0 L-13 5 H-7 M-9 2 V8 M0 0 H-5 V8 H0 M-5 4 H-1 M2 0 L4 8 H5 L8 0 M10 8 V0 H13 Q17 2 13 4 H10 M12 4 L16 8');
const shades = new Path2D('M-35-15 Q-5-22 16-18 Q32-23 47-19 L46-13 Q45 3 31 4 Q23 5 20-4 Q18-8 15-3 Q12 9-6 9 Q-20 9-22-6 L-34-10Z');
const glint = new Path2D('M0-10 L2-2 L9 0 L2 2 L0 10 L-2 2 L-9 0 L-2-2Z');
const shine = new Path2D('M-15-15 L-5-16 L-14 2 Q-18 0-18-5Z M0-16 L4-16 L-7 6 H-11Z M30-18 L36-19 L26-2 L23-7Z');

function stroke(c, path, color, width) {
  c.strokeStyle = color; c.lineWidth = width; c.stroke(path);
}

function headphones(c) {
  stroke(c, band, black, 8);
  stroke(c, band, red, 4);
  // Padded ear cups and a stitched cross on the near side.
  oval(c, 46, -12, 6, 13, -.18, red, black, 3);
  oval(c, -39, -3, 15, 19, -.14, black);
  oval(c, -42, -4, 12, 16, -.14, '#a81428', black, 2);
  oval(c, -43, -6, 10, 13, -.14, red);
  stroke(c, cross, white, 3.8);
  c.save(); c.clip(body);
  fill(c, scarf, '#c81128', black, 2);
  stroke(c, xo, white, 2.6);
  oval(c, 10, 32, 4.4, 4.2, -.2, '#c81128', white, 2.5);
  c.restore();
}

const sweatband = new Path2D('M-47-14 Q-39-28-32-35 Q-1-27 36-37 Q44-29 46-19 Q4-6-47-14Z');
const stripe = new Path2D('M-40-24 Q-4-16 41-28');
const kitColors = { pepsi: '#cd481f', pepper: '#2364ab', pee: '#117452', poop: '#733d9a' };

function hoopsKit(c, name) {
  const color = kitColors[name];
  c.save(); c.clip(body);
  fill(c, jersey, color);
  stroke(c, piping, cream, 2.6);
  c.restore();
  fill(c, sweatband, color, ink, 1.5);
  stroke(c, stripe, cream, 3.6);
  // A tiny embroidered basketball over the stripe.
  c.save(); c.translate(11, -23); c.rotate(-.33);
  oval(c, 0, 0, 8.2, 8.2, 0, '#ff9944', ink, 1.5);
  stroke(c, ballSeams, ink, 1.25);
  c.restore();
}
const ballSeams = new Path2D('M-8 0H8 M0-8V8 M-6-5Q-1 0-6 5 M6-5Q1 0 6 5');

function racingKit(c) {
  c.save(); c.clip(body);
  fill(c, jersey, black);
  stroke(c, piping, white, 1.55);
  c.translate(6, 34); c.rotate(.09); c.transform(1.1, 0, -.2, 1.1, 0, 0);
  stroke(c, patch, white, 1.85);
  c.restore();
  const lens = c.createLinearGradient(0, -20, 3, 8);
  lens.addColorStop(0, '#181830'); lens.addColorStop(.38, '#364482');
  lens.addColorStop(.65, '#81ddff'); lens.addColorStop(.76, '#eaecff');
  lens.addColorStop(1, '#7162be');
  stroke(c, shades, '#f7f6ff', 5);
  fill(c, shades, lens, black, 3);
  fill(c, shine, '#ffffffa6');
  oval(c, -28, -12.5, 2, 1.4, 0, white);
  c.save(); c.translate(37, -18); c.rotate(.13);
  fill(c, glint, white, '#292742', 1);
  c.restore();
}

export function drawPlush(c, name, width, happy = false, theme = 'classic') {
  const coat = coats[name];
  const look = lookFor(name, theme);
  c.save();
  c.scale(width / 106, width / 106);
  c.lineCap = 'round';
  c.lineJoin = 'round';

  fill(c, backEar, coat.fur, coat.edge);
  fill(c, frontEar, coat.fur, coat.edge);
  fill(c, backLining, '#f1e5d8');
  fill(c, frontLining, '#f1e5d8');

  const fabric = c.createLinearGradient(-24, -38, 15, 46);
  fabric.addColorStop(0, coat.light);
  fabric.addColorStop(.58, coat.fur);
  fabric.addColorStop(1, coat.shade);
  fill(c, body, fabric);
  c.save();
  c.clip(body);
  fill(c, belly, cream);
  c.strokeStyle = coat.seam;
  c.lineWidth = .95;
  c.globalAlpha = .65;
  c.setLineDash([1.5, 2.8]);
  c.stroke(sideSeam);
  c.restore();
  c.lineWidth = 1.45;
  c.strokeStyle = coat.edge;
  c.stroke(body);

  if (happy) {
    c.lineWidth = 2.3;
    c.strokeStyle = ink;
    c.stroke(smileEyes);
  } else {
    oval(c, -3.5, -.9, 3.65, 4.1, .12, ink);
    oval(c, 34.4, -5.4, 3.15, 3.7, -.08, ink);
    oval(c, -4.4, -2, .65, .65, 0, '#fff2db');
    oval(c, 33.7, -6.4, .6, .6, 0, '#fff2db');
  }
  oval(c, 17.7, 11, 10, 8.3, -.09, '#fff8eb', '#deceba', .9);
  fill(c, nose, ink);
  c.lineWidth = 1.25;
  c.strokeStyle = ink;
  c.stroke(mouth);
  if (look === 'huss') hoopsKit(c, name);
  if (look === 'isoxo') headphones(c);
  if (look === 'isoknock') racingKit(c);
  c.restore();
}

export function portrait(canvas, name, happy = false, theme = 'classic') {
  const c = canvas.getContext('2d');
  const size = Math.min(canvas.width, canvas.height);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.save();
  c.translate(canvas.width * .51, canvas.height * .51);
  drawPlush(c, name, size * .86, happy, theme);
  if (happy) {
    c.translate(size * .37, -size * .35);
    c.rotate(.16);
    c.scale(size / 100, size / 100);
    fill(c, heart, '#bd715c');
  }
  c.restore();
}
