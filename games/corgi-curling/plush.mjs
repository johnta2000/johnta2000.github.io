// All three toys use the same stuffed body. The origin is the middle of the
// ball, so a change of pose never moves its center on the curling rink.
const coats = {
  pepsi: { fur: '#dda86b', light: '#e8b87d', shade: '#c18d59', edge: '#896443', seam: '#a47a52' },
  pepper: { fur: '#a1a4a5', light: '#b4b6b5', shade: '#898e90', edge: '#5c6363', seam: '#787d7e' },
  pee: { fur: '#e8d485', light: '#f2e2a2', shade: '#cfb972', edge: '#8d7c4e', seam: '#ae9b63' },
};

const body = new Path2D(
  'M-49 4 C-49-20-34-38-13-42 C9-47 32-39 44-21 C57-1 51 24 35 36 ' +
  'C22 46 4 49-15 45 C-37 41-50 28-49 4 Z',
);
const belly = new Path2D(
  'M-53 24 C-39 28-30 28-20 25 C-14 23-12 18-4 15 C5 12 12 8 13 0 ' +
  'C15-10 8-20 10-28 C11-33 16-35 20-29 C26-20 23-8 31-1 ' +
  'C36 4 43 0 52-1 L60 55 H-56 Z',
);
const backEar = new Path2D('M-33-23 C-35-30-33-50-29-54 C-25-60-14-49-9-35 Z');
const frontEar = new Path2D('M17-35 C22-46 31-60 37-55 C42-51 43-32 40-22 Z');
const backLining = new Path2D('M-29-33 Q-30-50-27-49 Q-22-49-17-37 Z');
const frontLining = new Path2D('M25-37 Q34-54 35-49 Q37-43 37-33 Z');
const sideSeam = new Path2D('M-17-40 C-33-28-39-2-31 17 Q-29 22-26 25');
// The back legs trail to the left in a little corgi sploot. The two nearer
// paws have open seams where they join the cream fabric of the belly.
const farHindPaw = new Path2D('M-40 10 C-45 13-49 11-54 12 C-61 13-62 20-57 23 C-52 26-45 22-39 20 Z');
const nearHindPaw = new Path2D('M-33 29 C-35 32-42 33-46 35 C-52 38-51 44-46 47 C-40 50-31 45-26 39 Q-24 36-24 34');
const nearForepaw = new Path2D('M3 36 C3 41 2 46 6 50 C9 54 16 54 20 50 C24 46 22 40 20 36');
const forepawStitch = new Path2D('M9 48 Q8 50 9 51');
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

export function drawPlush(c, name, width, happy = false) {
  const coat = coats[name];
  c.save();
  c.scale(width / 106, width / 106);
  c.lineCap = 'round';
  c.lineJoin = 'round';

  fill(c, backEar, coat.fur, coat.edge);
  fill(c, frontEar, coat.fur, coat.edge);
  fill(c, backLining, '#f1e5d8');
  fill(c, frontLining, '#f1e5d8');

  fill(c, farHindPaw, '#efe2cb', '#a68e73');
  oval(c, -55.1, 17.9, 2.35, 1.65, -.21, '#ceab98');
  oval(c, 48, 17, 9.5, 7.1, -.22, '#f3e7d2', '#a68e73');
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
  fill(c, nearHindPaw, cream, '#ad977e');
  oval(c, -40.7, 41.5, 3.4, 2.45, -.44, '#dcb4a3');
  oval(c, -46.1, 40.3, 1.25, 1.5, -.3, '#dcb4a3');
  oval(c, -43.4, 37.7, 1.3, 1.3, -.3, '#dcb4a3');
  fill(c, nearForepaw, cream, '#ad977e');
  c.lineWidth = 1.05;
  c.strokeStyle = '#d2bea1';
  c.stroke(forepawStitch);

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
  c.restore();
}

export function portrait(canvas, name, happy = false) {
  const c = canvas.getContext('2d');
  const size = Math.min(canvas.width, canvas.height);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.save();
  c.translate(canvas.width * .51, canvas.height * .51);
  drawPlush(c, name, size * .86, happy);
  if (happy) {
    c.translate(size * .37, -size * .35);
    c.rotate(.16);
    c.scale(size / 100, size / 100);
    fill(c, heart, '#bd715c');
  }
  c.restore();
}
