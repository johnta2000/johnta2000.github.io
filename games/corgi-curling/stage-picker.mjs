import { HOUSE_MIX, ROUNDS, STAGES, stageById, validLineup } from './stages.mjs?v=5';
import { drawStagePreview } from './rink.mjs?v=20';
import { heatPlan, validMode, validScoring, validTheme } from './engine.mjs?v=20';

export function setupFields({ mode, stages, slot = 0, difficulty, scoring, theme }) {
  return { mode, stages: stages.join(','), round: slot + 1,
    theme: theme === 'classic' ? undefined : theme,
    difficulty: difficulty === 'hard' ? 'hard' : undefined, scoring: scoring === 'average' ? 'average' : undefined };
}

export function readSetup(params) {
  const mode = params.get('mode') ?? 'duo';
  const stages = params.has('stages') ? params.get('stages').split(',') : [...HOUSE_MIX];
  const slot = Number(params.get('round') ?? 1) - 1;
  const difficulty = params.get('difficulty') ?? 'normal';
  const scoring = params.get('scoring') ?? 'closest';
  const theme = params.get('theme') ?? 'classic';
  if (!validTheme(theme) || !validScoring(scoring) || !['normal', 'hard'].includes(difficulty) || !validMode(mode) || !validLineup(stages) ||
      !Number.isInteger(slot) || slot < 0 || slot >= ROUNDS) return null;
  return { mode, stages, slot, difficulty, scoring, theme };
}

function navCard(className) {
  const a = document.createElement('a');
  a.className = className; a.dataset.nav = '';
  return a;
}

export function renderStagePicker(setup, hrefFor) {
  const { mode, stages, slot } = setup;
  document.getElementById('player-options').hidden = mode === 'solo';
  for (const option of ['mode', 'difficulty', 'scoring', 'theme']) {
    for (const a of document.querySelectorAll('.match-options [data-' + option + ']')) {
      a.href = hrefFor({ ...setup, [option]: a.dataset[option] });
      a.setAttribute('aria-current', String(setup[option] === a.dataset[option]));
    }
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
    }
  }
  for (const [i, a] of Array.from(rounds.children).entries()) {
    const name = stageById(stages[i]).name;
    a.href = hrefFor({ ...setup, slot: i });
    a.lastElementChild.textContent = name;
    a.setAttribute('aria-current', i === slot ? 'step' : 'false');
    a.setAttribute('aria-label', 'Choose rink for round ' + (i + 1) + ', currently ' + name);
  }
  for (const a of cards.children) {
    const stage = stageById(a.dataset.stage);
    if (cards.dataset.preview !== setup.theme) drawStagePreview(a.querySelector('canvas'), stage, setup.theme);
    const lineup = [...stages]; lineup[slot] = stage.id;
    a.href = hrefFor({ ...setup, stages: lineup });
    a.setAttribute('aria-label', 'Use ' + stage.name + ' for round ' + (slot + 1));
    a.setAttribute('aria-current', String(stages[slot] === stage.id));
    a.querySelector('.stage-check').textContent = '✓ Round ' + (slot + 1);
  }
  cards.dataset.preview = setup.theme;
  cards.setAttribute('aria-label', 'Rinks for round ' + (slot + 1));
  const [first, second] = heatPlan({ mode });
  document.getElementById('setup-mode').textContent = second
    ? `Two heats per round · ${first} then ${second} flicks each`
    : (mode === 'solo' ? 'Solo against Pepper' : '2 players') + ' · 5 flicks each';
}
