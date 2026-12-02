export const SLOTS = [100, 255, 410, 565, 720];
export const FLOOR = 342;
export const LETTERS = 'ABCDE';
export const ROOMS = [
  { id: 'reading', name: 'The Reading Nook', fabric: 'Picnic quilt', books: 3, pillows: 4, sag: 21, squeeze: 7, mats: [178, 488, 642], colors: ['#df8b68', '#f5bf91', '#af5c55', '#824a52'] },
  { id: 'rain', name: 'The Rainy Window', fabric: 'Wool blanket', books: 4, pillows: 3, sag: 30, squeeze: 9, mats: [178, 332, 642], colors: ['#71a29b', '#b1cbbb', '#4c797c', '#355b68'] },
  { id: 'sleepover', name: 'The Midnight Sleepover', fabric: 'Star quilt', books: 4, pillows: 4, sag: 34, squeeze: 10, mats: [178, 488, 642], colors: ['#9f91c0', '#d5bfd9', '#786b9b', '#554a73'] },
];
export const DOGS = [
  { id: 'pepsi', name: 'Pepsi', radius: 27, color: '#d59461' },
  { id: 'pepper', name: 'Pepper', radius: 29, color: '#9093a2' },
  { id: 'pee', name: 'Pee', radius: 24, color: '#d6b852' },
];
export const pieceHeight = kind => kind === 'b' ? 33 : 49;
export const emptyFort = () => ({ stacks: ['', '', '', '', ''], clips: null, turn: 0 });
const slotOK = i => Number.isInteger(i) && i >= 0 && i < SLOTS.length;

export function stock(fort, room) {
  const pieces = fort.stacks.join('');
  return {
    b: room.books - (pieces.match(/b/g) || []).length,
    p: room.pillows - (pieces.match(/p/g) || []).length,
  };
}

// A link contains the whole, bounded blueprint, so a second device can open it.
export function pack(fort) {
  return [...fort.stacks, fort.clips ? fort.clips.join('') : '', String(fort.turn)].join('.');
}
export function unpack(raw, room) {
  if (typeof raw !== 'string' || raw.length > 26) return null;
  const parts = raw.split('.');
  if (parts.length !== 7) return null;
  const stacks = parts.slice(0, 5), clips = parts[5], turn = parts[6];
  if (stacks.some(s => !/^[bp]{0,3}$/.test(s)) || !/^[01]$/.test(turn)) return null;
  if (clips && (!/^[0-4]{2}$/.test(clips) || clips[0] >= clips[1] || !stacks[clips[0]] || !stacks[clips[1]])) return null;
  const fort = { stacks, clips: clips ? [...clips].map(Number) : null, turn: Number(turn) };
  const left = stock(fort, room);
  return left.b >= 0 && left.p >= 0 ? fort : null;
}

// Moves return a new fort only after the whole action is legal.
export function change(fort, room, action, a, b) {
  if (!slotOK(a)) return { error: 'Choose a building spot on the rug.' };
  const stacks = [...fort.stacks];
  let clips = fort.clips;
  if (action === 'b' || action === 'p') {
    if (!stock(fort, room)[action]) return { error: 'The kit is out of those. Choose another material.' };
    if (stacks[a].length >= 3) return { error: 'Three pieces fill a stack. Try another spot.' };
    stacks[a] += action;
  } else if (action === 'blanket') {
    if (!slotOK(b) || a === b || !stacks[a] || !stacks[b]) return { error: 'Clip the blanket to two different stacks.' };
    clips = [Math.min(a, b), Math.max(a, b)];
    if (fort.clips?.join() === clips.join()) return { error: 'The blanket already hangs between those stacks.' };
  } else if (action === 'move' || action === 'lift') {
    if (!stacks[a]) return { error: 'Choose a stack with a piece to pick up.' };
    if (action === 'move') {
      if (!slotOK(b) || a === b) return { error: 'Choose a different spot for the piece.' };
      if (stacks[b].length >= 3) return { error: 'That stack is full. Choose another spot.' };
      stacks[b] += stacks[a].at(-1);
    }
    stacks[a] = stacks[a].slice(0, -1);
    if (!stacks[a] && clips?.includes(a)) clips = null;
  } else return { error: 'Choose a building material.' };
  return { fort: { stacks, clips, turn: 1 - fort.turn } };
}

export function occupied(fort) {
  return fort.stacks.flatMap((s, i) => s ? [i] : []);
}

// Books keep their height. Cloth compresses pillows. A hard bundle above a
// soft pillow slides off with everything balanced on it when the dogs arrive.
function stackUnderLoad(stack, covered, room) {
  const layers = [...stack];
  const slip = covered ? layers.findIndex((k, i) => k === 'b' && stack.slice(0, i).includes('p')) : -1;
  const held = slip < 0 ? layers.length : slip;
  const heights = layers.map((k, i) => {
    if (!covered || k === 'b') return pieceHeight(k);
    return pieceHeight(k) - room.squeeze - 3 * Math.max(0, held - i - 1);
  });
  return { slip, held, heights, height: heights.slice(0, held).reduce((sum, h) => sum + h, 0) };
}

function between(room, x, left, right, heights, load) {
  const span = SLOTS[right] - SLOTS[left], t = (x - SLOTS[left]) / span;
  const sag = room.sag * (span / 310) ** 2 * (.52 + .48 * load);
  return Math.max(4, heights[left] * (1 - t) + heights[right] * t - 4 * t * (1 - t) * sag);
}

// A short middle stack supports the blanket only if the sagging fabric
// actually reaches it. Add contact points until the whole span clears them.
export function roofShape(fort, room, heights, load = 1) {
  if (!fort.clips) return null;
  const contacts = [...fort.clips];
  for (let n = 0; n < SLOTS.length; n++) {
    let insert = -1, best = 0, at = -1;
    for (let j = 1; j < contacts.length; j++) {
      const left = contacts[j - 1], right = contacts[j];
      for (let i = left + 1; i < right; i++) {
        const protrusion = heights[i] - between(room, SLOTS[i], left, right, heights, load);
        if (protrusion > best + .01) { best = protrusion; insert = i; at = j; }
      }
    }
    if (insert < 0) break;
    contacts.splice(at, 0, insert);
  }
  function heightAt(x) {
    if (x < SLOTS[contacts[0]] || x > SLOTS[contacts.at(-1)]) return 0;
    for (let j = 1; j < contacts.length; j++) {
      if (x <= SLOTS[contacts[j]]) return between(room, x, contacts[j - 1], contacts[j], heights, load);
    }
    return 0;
  }
  return { contacts, heightAt };
}

export function inspect(fort, room) {
  if (!fort.clips) return null;
  const [left, right] = fort.clips;
  const supports = fort.stacks.map(stack => stackUnderLoad(stack, false, room));
  const loaded = new Set();
  let roof;
  // When a bearing slips, the fabric can settle onto a previously untouched
  // middle stack. Short piles that never touch the roof keep their shape.
  for (;;) {
    roof = roofShape(fort, room, supports.map(s => s.height));
    const newContacts = roof.contacts.filter(i => !loaded.has(i));
    if (!newContacts.length) break;
    for (const i of newContacts) {
      loaded.add(i); supports[i] = stackUnderLoad(fort.stacks[i], true, room);
    }
  }
  const dogs = DOGS.map((dog, i) => {
    const x = room.mats[i];
    const inside = x - dog.radius >= SLOTS[left] && x + dog.radius <= SLOTS[right];
    // Check the crown and both shoulders of each round toy against the roof.
    const fits = [-.65, 0, .65].every(offset => {
      const needed = dog.radius * (1 + Math.sqrt(1 - offset * offset)) + 3;
      return roof.heightAt(x + offset * dog.radius) >= needed;
    });
    return { ...dog, x, status: !inside ? 'outside' : fits ? 'cozy' : 'low' };
  });
  const slips = supports.flatMap((s, i) => s.slip < 0 ? [] : [i]);
  const count = dogs.filter(d => d.status === 'cozy').length;
  const windowSeat = count === 1 && dogs[1].status === 'cozy' && slips.length > 0;
  const verdict = windowSeat ? 'Pepper got the window seat!' : count === 3 ? 'Room for three!' : count === 2 ? 'Two snug corgis' :
    count === 1 ? dogs.find(d => d.status === 'cozy').name + ' found a nook!' : 'Time for a little repair';
  const outside = dogs.filter(d => d.status === 'outside');
  let note;
  if (outside.length) {
    const direction = outside.every(d => d.x < SLOTS[left]) ? 'left edge' :
      outside.every(d => d.x > SLOTS[right]) ? 'right edge' : 'ends';
    const who = outside.length === dogs.length ? 'All three corgis' : outside.map(d => d.name).join(' and ');
    note = who + ' rolled past the ' + direction + ' of the blanket.';
    const covered = dogs.filter(d => d.status !== 'outside');
    if (covered.length === 1) note += ' Only ' + covered[0].name + '’s bed was underneath it.';
  } else if (slips.length) {
    const names = slips.map(i => LETTERS[i]).join(' and ');
    note = 'The books at ' + names + ' slipped off a pillow. Put the books underneath for a steadier stack.';
  } else if (count === 3) {
    note = 'All three fit beneath the blanket. The stacks held when the corgis rolled in.';
  } else {
    const low = dogs.filter(d => d.status === 'low');
    const who = low.length === dogs.length ? 'all three corgis' : low.map(d => d.name).join(' and ');
    note = 'The blanket reached every bed, but it sagged too low for ' + who + ' to fit underneath.';
  }
  return { dogs, count, supports, slips, windowSeat, verdict, note };
}
