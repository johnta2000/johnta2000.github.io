const TAU = Math.PI * 2;
const lengths = { flick: .21, dribble: .27, wall: .16, post: .14, bumper: .24, bump: .13, toot: .52, win: .45 };

function sweep(time, length, start, end) {
  return TAU * (start * time + (end - start) * time * time / (2 * length));
}

function envelope(time, length, attack, decay) {
  return Math.min(1, time / attack, (length - time) / .013) * Math.exp(-time / decay);
}

// Render each cue once, then reuse the buffer for every flick or collision.
export function makeEffect(context, name) {
  const length = lengths[name];
  if (!length) return null;
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(length * rate), rate);
  const samples = buffer.getChannelData(0);
  let seed = 127, low = 0, mid = 0;
  const lowSpeed = 1 - Math.exp(-TAU * 300 / rate);
  const midSpeed = 1 - Math.exp(-TAU * 3400 / rate);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += (noise - low) * lowSpeed;
    mid += (noise - mid) * midSpeed;
    const brush = mid - low;
    if (name === 'flick') {
      // A short release snap followed by a swish across the tiles.
      const snap = Math.sin(sweep(t, length, 465, 145)) * .25 + brush * .35;
      const swish = brush * .30 + Math.sin(sweep(t, length, 840, 310)) * .078;
      samples[i] = snap * envelope(t, length, .002, .022) + swish * envelope(t, length, .021, .068);
    } else if (name === 'dribble') {
      // A hollow leather thump with a higher rubber overtone.
      const ring = TAU * (165 * t + 1.25 * (1 - Math.exp(-68 * t)));
      const ball = Math.sin(ring) + .46 * Math.sin(2.09 * ring) + .28 * Math.sin(3.14 * ring);
      samples[i] = .23 * ball * envelope(t, length, .002, .055) + brush * .58 * envelope(t, length, .001, .017);
    } else if (name === 'wall' || name === 'post') {
      const wall = name === 'wall';
      const lowNote = wall ? 150 : 245;
      const strike = Math.sin(sweep(t, length, lowNote * 1.35, lowNote)) * (wall ? .33 : .24);
      const rattle = Math.sin(TAU * lowNote * 3.25 * t) * .21 + brush * .43;
      samples[i] = strike * envelope(t, length, .002, .052) + rattle * envelope(t, length, .001, .016);
    } else if (name === 'bumper') {
      const phase = sweep(t, length, 285, 520);
      const spring = Math.sin(phase + .52 * Math.sin(phase * 2.28));
      samples[i] = (spring * .26 + brush * .12) * envelope(t, length, .004, .082);
    } else if (name === 'bump') {
      const thud = Math.sin(sweep(t, length, 198, 94));
      samples[i] = (thud * .24 + low * .58 + brush * .11) * envelope(t, length, .006, .042);
    } else if (name === 'toot') {
      // A loose, fluttering buzz with a little breath at the end.
      const phase = sweep(t, length, 133, 55) + .63 * Math.sin(TAU * 19 * t);
      const buzz = Math.sin(phase) + .59 * Math.sin(2 * phase) + .27 * Math.sin(3 * phase) + .12 * Math.sin(5 * phase);
      const flutter = .72 + .28 * Math.cos(TAU * (17 * t - 8 * t * t));
      samples[i] = buzz * flutter * .48 * envelope(t, length, .021, .215) +
        (low * .72 + brush * .17) * envelope(t, length, .069, .159);
    } else {
      for (const [index, note] of [440, 554, 659].entries()) {
        const age = t - index * .095;
        if (age < 0) continue;
        samples[i] += (Math.sin(TAU * note * age) + .20 * Math.sin(TAU * note * 2 * age)) *
          .13 * envelope(age, length - index * .095, .012, .095);
      }
    }
  }
  return buffer;
}
