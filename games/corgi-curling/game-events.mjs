import { TILE, heatIndex, heatPlan, playerCount, totals } from './engine.mjs?v=15';
import { ROUNDS, stageFor } from './stages.mjs?v=7';

// Report actual gameplay transitions, never renders, restored scorecards or Pepper's simulations.
export function trackPlay(event, game, details = {}) {
  const players = playerCount(game.mode);
  const heat = details.heat_number ?? heatIndex(game) + 1;
  window.SiteAnalytics?.capture(event, {
    mode: game.mode,
    player_count: players,
    difficulty: game.difficulty ?? 'normal',
    scoring: game.scoring ?? 'closest',
    stage_id: stageFor(game).id,
    practice: Boolean(game.practice),
    round_number: game.practice ? 0 : game.round + 1,
    heat_number: heat,
    heat_flicks: heatPlan(game)[heat - 1] * players,
    ...details,
  });
}

function distance(dog, target) {
  return Math.hypot(dog.x - target.x, dog.y - target.y);
}

export function trackLanding(game) {
  const dog = game.dogs.at(-1);
  trackPlay('curling_flick_landed', game, {
    player_number: dog.team + 1,
    flick_number: game.dogs.length,
    bumped: Boolean(dog.bumped),
    used_toot: Boolean(dog.tooted),
    distance_tiles: Math.round(distance(dog, stageFor(game).target) / TILE * 100) / 100,
  });
}

export function trackScore(game, pieces) {
  // The next heat may already be on screen. Use the board that just scored.
  const { winner } = game.ends.at(-1);
  const target = stageFor(game).target;
  const closest = pieces.reduce((best, dog) => distance(dog, target) < distance(best, target) ? dog : best);
  trackPlay('curling_heat_completed', game, {
    heat_number: (game.ends.length - 1) % heatPlan(game).length + 1,
    winner: winner === null ? 0 : winner + 1,
    ...(game.scoring === 'average' ? {} : { winning_flick: winner === null ? 0 : pieces.indexOf(closest) + 1 }),
    last_player: pieces.at(-1).team + 1,
  });
  if (game.phase !== 'scored') return;
  trackPlay('curling_round_completed', game);
  if (game.round + 1 === ROUNDS) {
    const points = totals(game);
    const best = Math.max(...points);
    const tied = points.indexOf(best) !== points.lastIndexOf(best);
    trackPlay('curling_match_completed', game, { winner: tied ? 0 : points.indexOf(best) + 1, winning_points: best });
  }
}
