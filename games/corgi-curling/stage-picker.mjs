import { HOUSE_MIX, ROUNDS, STAGES, stageById, validLineup } from './stages.mjs?v=5';
import { drawStagePreview } from './rink.mjs?v=14';
import { heatPlan, validMode } from './engine.mjs?v=14';

export function setupFields(mode, stages, slot = 0, difficulty = 'normal') {
  return { mode, stages: stages.join(','), round: slot + 1, difficulty: difficulty === 'hard' ? 'hard' : undefined };
}

export function readSetup(params) {
  const mode = params.get('mode') ?? 'duo';
  const stages = params.has('stages') ? params.get('stages').split(',') : [...HOUSE_MIX];
  const slot = Number(params.get('round') ?? 1) - 1;
  const difficulty = params.get('difficulty') ?? 'normal';
  if (!['normal', 'hard'].includes(difficulty) || !validMode(mode) || !validLineup(stages) ||
      !Number.isInteger(slot) || slot < 0 || slot >= ROUNDS) return null;
  return { mode, stages, slot, difficulty };
}

function navCard(className) {
  const a = document.createElement('a');
  a.className = className; a.dataset.nav = '';
  return a;
}

export function renderStagePicker({ mode, stages, slot, difficulty }, hrefFor) {
  for (const a of document.querySelectorAll('[data-difficulty]')) {
    a.href = hrefFor(mode, stages, slot, a.dataset.difficulty);
    a.setAttribute('aria-current', String(difficulty === a.dataset.difficulty));
  }
  const players = document.getElementById('player-options');
  players.hidden = mode === 'solo';
  for (const a of players.children) {
    a.href = hrefFor(a.dataset.mode, stages, slot, difficulty);
    a.setAttribute('aria-current', String(mode === a.dataset.mode));
  }
  const rounds = document.getElementById('stage-rounds');
  const cards = document.getElementById('stage-cards');
  if (!cards.childElementCount) {
    for (let i = 0; i < ROUNDS; i++) {
      const a = navCard('stage-slot');
      a.innerHTML = '<span></span><strong></strong>';
      a.firstElementChild.textContent = 'Round ' + (i + 1);
      rounds.append(a);
    }
    for (const stage of STAGES) {
      const a = navCard('stage-card');
      a.dataset.stage = stage.id;
      a.innerHTML = '<canvas width="480" height="252" aria-hidden="true"></canvas><span class="stage-check" aria-hidden="true"></span><strong></strong><small></small>';
      a.querySelector('strong').textContent = stage.name;
      const tip = a.querySelector('small'); tip.id = 'tip-' + stage.id; tip.textContent = stage.tip;
      a.setAttribute('aria-describedby', tip.id);
      cards.append(a);
      drawStagePreview(a.querySelector('canvas'), stage);
    }
  }
  for (const [i, a] of Array.from(rounds.children).entries()) {
    const name = stageById(stages[i]).name;
    a.href = hrefFor(mode, stages, i, difficulty);
    a.lastElementChild.textContent = name;
    a.setAttribute('aria-current', i === slot ? 'step' : 'false');
    a.setAttribute('aria-label', 'Choose rink for round ' + (i + 1) + ', currently ' + name);
  }
  for (const a of cards.children) {
    const stage = stageById(a.dataset.stage);
    const lineup = [...stages]; lineup[slot] = stage.id;
    a.href = hrefFor(mode, lineup, slot, difficulty);
    a.setAttribute('aria-label', 'Use ' + stage.name + ' for round ' + (slot + 1));
    a.setAttribute('aria-current', String(stages[slot] === stage.id));
    a.querySelector('.stage-check').textContent = '✓ Round ' + (slot + 1);
  }
  cards.setAttribute('aria-label', 'Rinks for round ' + (slot + 1));
  const [first, second] = heatPlan({ mode });
  document.getElementById('setup-mode').textContent = second
    ? `Two heats per round · ${first} then ${second} flicks each`
    : (mode === 'solo' ? 'Solo against Pepper' : '2 players') + ' · 5 flicks each';
}
