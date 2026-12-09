const post = (x, y, r) => ({ x, y, r });
const patch = (x, y, w, h) => ({ x, y, w, h });

// All positions use the rink's 800 by 420 coordinate system, including on a
// phone where the whole board rotates. IDs are stored in links and matches.
export const STAGES = [
  { id: 'freezer-aisle', name: 'Freezer Aisle', theme: 'ice',
    tip: 'A long strip of ice carries a gentle flick past the chairs.',
    target: { x: 681, y: 210 }, legs: [post(350, 88, 23), post(538, 329, 26)],
    patches: [patch(208, 145, 423, 132)] },
  { id: 'hall-runner', name: 'Hall Runner', theme: 'rug',
    tip: 'Cut across the rug to brake, or skim along its bare edges.',
    target: { x: 679, y: 208 }, legs: [post(358, 87, 24), post(502, 323, 25)],
    patches: [patch(276, 154, 321, 112)] },
  { id: 'toy-box', name: 'Toy Box Pinball', theme: 'bumper',
    tip: 'Bank around a triangle of springy toy bumpers.',
    target: { x: 674, y: 210 }, legs: [post(364, 210, 31), post(502, 99, 29), post(513, 318, 29)] },
  { id: 'ice-floes', name: 'Ice Floes', theme: 'ice',
    tip: 'Two offset ice sheets give diagonal shots extra reach.',
    target: { x: 670, y: 111 }, legs: [post(335, 258, 25), post(505, 123, 23)],
    patches: [patch(233, 53, 181, 132), patch(457, 201, 229, 132)] },
  { id: 'laundry-landing', name: 'Laundry Landing', theme: 'rug',
    tip: 'Aim long and let the bathmat catch you in the sunbeam.',
    target: { x: 657, y: 269 }, legs: [post(343, 239, 23), post(514, 118, 27)],
    patches: [patch(270, 49, 162, 103), patch(551, 202, 202, 137)] },
  { id: 'squeaky-gates', name: 'Squeaky Gates', theme: 'bumper',
    tip: 'Thread two crooked gates or use a bumper to change lanes.',
    target: { x: 685, y: 126 }, legs: [post(310, 120, 26), post(320, 288, 27), post(505, 185, 32), post(537, 345, 25)] },
  { id: 'sunny-kitchen', name: 'Sunny Kitchen', theme: 'kitchen',
    tip: 'A clear shot down the middle of the original kitchen.',
    target: { x: 645, y: 210 }, legs: [post(337, 104, 24), post(469, 305, 27)] },
  { id: 'window-seat', name: 'Window Seat', theme: 'kitchen',
    tip: 'Slip past the first chair to reach the window-side sunbeam.',
    target: { x: 644, y: 128 }, legs: [post(337, 186, 27), post(504, 293, 25)] },
  { id: 'breakfast-nook', name: 'Breakfast Nook', theme: 'kitchen',
    tip: 'Curl around the chair leg guarding the sunny corner.',
    target: { x: 659, y: 288 }, legs: [post(314, 274, 25), post(497, 173, 28)] },
];

export const CLASSIC_LINEUP = ['sunny-kitchen', 'window-seat', 'breakfast-nook'];
export const HOUSE_MIX = ['freezer-aisle', 'hall-runner', 'toy-box'];
export const ROUNDS = CLASSIC_LINEUP.length;
const byId = new Map(STAGES.map(stage => [stage.id, stage]));
export const stageById = id => byId.get(id);
export const stageFor = (game, round = game.round) =>
  stageById(game.practice ? 'sunny-kitchen' : (game.stages ?? CLASSIC_LINEUP)[round]);

export function validLineup(ids) {
  return Array.isArray(ids) && ids.length === ROUNDS && Array.from(ids).every(id => byId.has(id));
}

export function shuffledLineup(previous, random = Math.random) {
  const pool = STAGES.map(stage => stage.id);
  const picked = [];
  while (picked.length < ROUNDS) {
    const index = Math.floor(random() * pool.length);
    picked.push(pool.splice(index, 1)[0]);
  }
  if (picked.every((id, i) => id === previous[i])) picked.push(picked.shift());
  return picked;
}

export const TILE_DRAG = 162;
export const PATCH_CORNER = 12;
export function dragAt(stage, x, y) {
  if (stage.patches) {
    for (const p of stage.patches) {
      if (x < p.x || y < p.y || x > p.x + p.w || y > p.y + p.h) continue;
      const dx = Math.max(p.x + PATCH_CORNER - x, 0, x - (p.x + p.w - PATCH_CORNER));
      const dy = Math.max(p.y + PATCH_CORNER - y, 0, y - (p.y + p.h - PATCH_CORNER));
      if (dx * dx + dy * dy <= PATCH_CORNER * PATCH_CORNER) return stage.theme === 'ice' ? 78 : 329;
    }
  }
  return TILE_DRAG;
}
