import { drawPlush } from './plush.mjs?v=20';

// A quiet kitchen seen from corgi height. The room fills the available frame;
// the two stuffed toys keep their proportions at every screen size.
const horizon = 161;
const tau = Math.PI * 2;

function shape(c, outline, color, edge, weight = 2) {
  const path = new Path2D(outline);
  c.fillStyle = color;
  c.fill(path);
  if (edge) {
    c.lineWidth = weight;
    c.strokeStyle = edge;
    c.stroke(path);
  }
}

function box(c, x, y, w, h, radius, color, edge) {
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fillStyle = color;
  c.fill();
  if (edge) {
    c.lineWidth = 2;
    c.strokeStyle = edge;
    c.stroke();
  }
}

function oval(c, x, y, rx, ry, color) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, tau);
  c.fillStyle = color;
  c.fill();
}

function kitchen(c) {
  c.fillStyle = '#f1e4c7';
  c.fillRect(0, 0, 720, 500);
  c.lineWidth = 1.7;
  c.strokeStyle = '#ded0b5';
  c.beginPath();
  for (let y = -16; y < horizon; y += 45) {
    c.moveTo(0, y);
    c.lineTo(720, y);
    for (let x = ((y + 16) % 90 ? -45 : 0); x <= 720; x += 90) {
      c.moveTo(x, y);
      c.lineTo(x, y + 45);
    }
  }
  c.stroke();

  // A low window, a cream sill and a pair of hills outside.
  box(c, 451, -35, 190, 126, 5, '#e7c495', '#aa8d68');
  box(c, 461, -28, 170, 108, 2, '#c6dcce');
  oval(c, 591, 17, 15, 15, '#fff1ba');
  shape(c, 'M461 54 Q496 20 531 50 Q553 60 582 38 Q609 26 631 43 V79 H461Z', '#a3bc99');
  shape(c, 'M461 62 Q500 46 538 63 Q574 76 631 51 V79 H461Z', '#829f80');
  box(c, 540, -26, 8, 106, 0, '#fff3d5');
  box(c, 461, 30, 170, 6, 0, '#fff3d5');
  box(c, 441, 85, 212, 10, 3, '#f5dfb5', '#b49870');

  const rows = [horizon, 196, 242, 305, 391, 504];
  const vanishingX = 348;
  const tileX = (column, y) => vanishingX + (column + .24) * (y + 65) * .34;
  for (let row = 0; row < rows.length - 1; row++) {
    const top = rows[row], bottom = rows[row + 1];
    for (let col = -6; col < 6; col++) {
      c.beginPath();
      c.moveTo(tileX(col, top), top);
      c.lineTo(tileX(col + 1, top), top);
      c.lineTo(tileX(col + 1, bottom), bottom);
      c.lineTo(tileX(col, bottom), bottom);
      c.closePath();
      c.fillStyle = (row + col) % 2 ? '#ead8b8' : '#f6eacf';
      c.fill();
      c.strokeStyle = '#d5c1a0';
      c.lineWidth = 1.2;
      c.stroke();
    }
  }
  box(c, -5, horizon - 8, 735, 9, 0, '#b5a17c');
  shape(c, 'M493 162 H567 L313 500 H157Z', '#fff3bc75');
  shape(c, 'M583 162 H651 L505 500 H342Z', '#fff3bc75');

  // Green cupboards, a striped dish towel and a little mug on the counter.
  box(c, -16, 75, 371, 101, 3, '#41634f', '#355340');
  box(c, -12, 84, 165, 78, 3, '#58785f', '#385b46');
  box(c, 162, 84, 180, 78, 3, '#58785f', '#385b46');
  box(c, 4, 93, 138, 60, 2, '#66846a');
  box(c, 172, 93, 160, 60, 2, '#66846a');
  oval(c, 135, 107, 4.5, 4.5, '#e4c680');
  oval(c, 181, 107, 4.5, 4.5, '#e4c680');
  box(c, -12, 69, 374, 15, 4, '#d9ab75', '#9c7957');
  box(c, -8, 68, 365, 6, 2, '#efcd98');
  shape(c, 'M247 71 H287 L284 125 Q272 129 244 125Z', '#f7edcf', '#b8a783', 1.3);
  shape(c, 'M248 113 H285 V116 H247Z M246 120 H284 V122 H246Z', '#9baf8b');
  oval(c, 92, 68, 29, 3, '#ad956c65');
  c.strokeStyle = '#a56648';
  c.lineWidth = 5;
  c.beginPath(); c.ellipse(114, 49, 8, 8, 0, 0, tau); c.stroke();
  shape(c, 'M70 37 Q87 34 107 37 L105 60 Q104 69 90 69 Q76 69 74 61Z', '#c98561', '#a56648');
  oval(c, 89, 37, 18, 3, '#e0a582');
  oval(c, 89, 37, 14.5, 1.5, '#825e47');

  // Two turned legs identify the bank-shot obstacle from the rink.
  oval(c, 684, 216, 43, 6, '#917c5840');
  shape(c, 'M643 125 L654 126 643 199 Q641 203 635 201Z', '#b78455', '#97704e');
  shape(c, 'M693 127 L706 127 718 213 Q714 218 707 215Z', '#bf8956', '#97704e');
  box(c, 636, 118, 85, 14, 4, '#b38053', '#916846');
  oval(c, 679, 117, 47, 10, '#d7a575');
}

function toy(c, name, x, foot, width, tilt, theme) {
  oval(c, x - width * .035, foot + width * .011, width * .45, width * .064, '#77664c2e');
  oval(c, x, foot, width * .33, width * .035, '#7c644e33');
  c.save();
  c.translate(x, foot - width * 48 / 106);
  c.rotate(tilt);
  drawPlush(c, name, width, false, theme);
  c.restore();
}

export function mountCover(canvas) {
  const c = canvas.getContext('2d');
  let theme = 'classic';
  function paint() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const density = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    c.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.save();
    c.scale(width / 720, height / 500);
    kitchen(c);
    c.restore();

    const size = Math.min(width * .42, height * .60);
    const x = width * .635, foot = height * .858;
    // The sunny rings lie on the tiles and the plush sits upright over them.
    const ringX = width * .755, ringY = height * .836;
    for (const [radius, color] of [[1, '#ebc078'], [.94, '#fae5b1'], [.72, '#e9c681'], [.67, '#fbebc5'], [.36, '#e6b95e']]) {
      oval(c, ringX, ringY, size * .68 * radius, size * .185 * radius, color);
    }
    toy(c, 'pepper', width * .243, height * .61, size * .61, -.045, theme);
    c.save();
    c.translate(x, foot);
    c.scale(size / 100, size / 100);
    c.strokeStyle = '#fff9e7';
    c.lineWidth = 1.55;
    c.beginPath();
    c.moveTo(-88, -12); c.quadraticCurveTo(-72, -10, -54, -14);
    c.moveTo(-74, -6); c.quadraticCurveTo(-65, -5, -54, -7);
    c.stroke();
    c.restore();
    toy(c, 'pepsi', x, foot, size, -.105, theme);
  }
  paint();
  new ResizeObserver(paint).observe(canvas.parentElement);
  return look => { theme = look; paint(); };
}
