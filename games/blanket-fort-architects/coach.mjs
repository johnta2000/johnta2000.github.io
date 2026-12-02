import { DOGS, change, emptyFort, inspect, stock } from './fort.mjs?v=2';

const spots = ['far left', 'left', 'middle', 'right', 'far right'];
const byTheEdges = [0, 4, 2, 1, 3];
const pieces = { b: 'books', p: 'pillow' };

export function openingFort(room) {
  // One real edit widens the quilt. A second one lifts it over Pepper.
  return room === 0
    ? { stacks: ['bp', '', 'bp', '', 'bp'], clips: [0, 2], turn: 0 }
    : emptyFort();
}

export function names(dogs) {
  return dogs.map(d => d.name).join(' and ');
}

function prefixLength(pile, target) {
  let n = 0;
  while (n < pile.length && n < target.length && pile[n] === target[n]) n++;
  return n;
}

function nextEdit(fort, room) {
  const stacks = fort.stacks;
  if (stacks[0] && stacks[4] && (fort.clips?.[0] !== 0 || fort.clips[1] !== 4)) {
    return { kind: 'blanket', a: 0, b: 4 };
  }

  // End as soon as their own design works, including a one-move fix using
  // a spare piece or the top piece of any stack.
  if (fort.clips?.[0] === 0 && fort.clips[1] === 4) {
    for (const to of [2, 0, 4, 1, 3]) {
      const edits = [{ kind: 'p', a: to }, { kind: 'b', a: to }];
      for (const from of byTheEdges) edits.push({ kind: 'move', a: from, b: to });
      for (const edit of edits) {
        const candidate = change(fort, room, edit.kind, edit.a, edit.b).fort;
        if (candidate?.clips && inspect(candidate, room).count === DOGS.length) return edit;
      }
    }
  }

  // With a crowded rug, build toward a known stable fort one legal move at
  // a time. Never dismantle a correct bottom layer. Every placement gains a
  // correct layer and every return removes a surplus one.
  const target = room.id === 'reading' ? ['bp', '', 'bpp', '', 'bp']
    : [room.id === 'sleepover' ? 'bpp' : 'bp', '', 'bbp', '', 'bp'];
  const prefix = stacks.map((s, i) => prefixLength(s, target[i]));
  const spare = byTheEdges.filter(i => stacks[i].length > prefix[i]);
  const left = stock(fort, room);
  const ready = byTheEdges.filter(i => stacks[i].length === prefix[i] && prefix[i] < target[i].length);
  // Establish both ends before decorating an existing stack.
  ready.sort((a, b) => Number(!!stacks[a]) - Number(!!stacks[b]));
  let best, bestScore = -1;
  for (const to of ready) {
    const needed = target[to][prefix[to]];
    const edits = spare.filter(i => stacks[i].at(-1) === needed).map(from => ({ kind: 'move', a: from, b: to }));
    if (left[needed]) edits.push({ kind: needed, a: to });
    for (const edit of edits) {
      const next = change(fort, room, edit.kind, edit.a, edit.b).fort;
      const score = (inspect(next, room)?.count || 0) + ((!stacks[to] && (to === 0 || to === 4)) ? 4 : 0);
      if (score > bestScore) { best = edit; bestScore = score; }
    }
  }
  return best || { kind: 'lift', a: spare[0] };
}

export function stepFor(fort, room, report = inspect(fort, room)) {
  if (report?.count === DOGS.length) {
    return { kind: 'test', title: 'There’s room for all three!', text: 'Send the corgis rolling in to claim their beds.', label: 'Roll in the corgis' };
  }
  const edit = nextEdit(fort, room);
  const { kind, a, b } = edit;
  const outside = report?.dogs.filter(d => d.status === 'outside') || [];
  const low = report?.dogs.filter(d => d.status === 'low') || [];
  let title = 'Build a roof over the three beds';
  if (outside.length === DOGS.length) title = 'All three beds are outside';
  else if (outside.length) title = names(outside) + (outside.length === 1 ? ' is' : ' are') + ' outside';
  else if (low.length === DOGS.length) title = 'The roof is too low for their ears';
  else if (low.length) title = 'The roof is too low for ' + names(low);
  if (kind === 'blanket') {
    const end = fort.clips?.includes(4) ? 0 : 4;
    const label = fort.clips?.includes(0) ? 'Pull the blanket right'
      : fort.clips?.includes(4) ? 'Pull the blanket left' : 'Spread the blanket';
    return { ...edit, target: end, title, label, tag: 'Pull here',
      text: 'Tap the glowing stack on the ' + spots[end] + ' to stretch the blanket across the beds.' };
  }
  if (kind === 'move') {
    const piece = pieces[fort.stacks[a].at(-1)];
    return { ...edit, target: b, title, label: 'Move the ' + piece + ' to the ' + spots[b], tag: 'Move here',
      text: 'Tap the glowing spot to move the top ' + piece + ' from the ' + spots[a] + ' to the ' + spots[b] + '.' };
  }
  if (kind === 'lift') {
    const piece = pieces[fort.stacks[a].at(-1)];
    return { ...edit, target: a, title, label: 'Lift off the ' + piece, tag: 'Lift here',
      text: 'Tap the ' + spots[a] + ' stack to return its top ' + piece + ' to the kit. That frees the layer underneath.' };
  }
  const location = 'the ' + spots[a] + (fort.stacks[a] ? ' stack' : ' spot');
  return { ...edit, target: a, title, label: (kind === 'p' ? 'Add a pillow' : 'Add books') + ' to the ' + spots[a],
    tag: kind === 'p' ? '+ Pillow' : '+ Books',
    text: 'Tap ' + location + ' to ' + (kind === 'p' ? 'raise the roof with a pillow.' : 'make a firm base with books.') };
}
