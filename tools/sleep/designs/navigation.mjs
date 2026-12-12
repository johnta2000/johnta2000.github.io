const symbols = {
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  journal:'<path d="M6 3h13a1 1 0 0 1 1 1v16H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm-3 14a3 3 0 0 1 3-3h14M8 7h7M8 10h4"/>',
  connections:'<path d="m14 7 2-2a4.25 4.25 0 0 1 6 6l-4 4a4.3 4.3 0 0 1-6 0m-2 2-2 2a4.25 4.25 0 0 1-6-6l4-4a4.3 4.3 0 0 1 6 0m-4 7 8-8"/>',
  hrv:'<path d="M2 12h4l3-9 5 18 3-12 2 3h3"/>',
  pulse:'<path d="M12 21C9 18.5 2 14 2 8.3a5.4 5.4 0 0 1 10-2.8 5.4 5.4 0 0 1 10 2.8C22 14 15 18.5 12 21Z"/>',
  trend:'<path d="M3 18 10 11l4 4 7-9M15 6h6v6"/>',
  stages:'<path d="M3 7h4v6h5v5h5V9h4"/>',
  readings:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1" stroke-width="2"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  moon:'<path fill="currentColor" stroke="none" d="M20.8 14.1A9.6 9.6 0 0 1 10 2.4a9.85 9.85 0 1 0 10.8 11.7Z"/><path fill="currentColor" stroke="none" d="M17 1c.65 3.8 1.5 4.6 5.3 5.4-3.8.8-4.65 1.6-5.3 5.4-.8-3.8-1.6-4.6-5.4-5.4C15.4 5.6 16.2 4.8 17 1Z"/>',
  sleep:'<path d="M21 14a9.5 9.5 0 0 1-11-11A9.5 9.5 0 1 0 21 14Z"/><path d="M17.5 3v5m-2.5-2.5h5"/>',
  score:'<path d="M3.5 17.5a10 10 0 1 1 17 0M12 13l5-5"/><circle cx="12" cy="13" r="1.4"/><path d="M8 20h8"/>',
  recovery:'<path d="M3.5 11.5C-.5 5.8 6.4.3 12 6c5.6-5.7 12.5-.2 8.5 5.5M5.6 15.7 12 21l6.4-5.3"/><path d="M2 13h5l2-4 3 7 2-4 1 1h7"/>',
  workout:'<path d="m13 2-10 12h8l-1 8 11-13h-9z"/>',
  ladder:'<path d="M8 6h13M8 12h9M8 18h5M3 6h.5M3 12h.5M3 18h.5"/>',
  scorecard:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16m6-16v16"/>',
  rank:'<path d="M10 5h11M10 12h8M10 19h5"/><circle cx="4" cy="5" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="19" r="1"/>',
  compare:'<path d="M3 8h17l-4-4m5 12H4l4 4"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 6 0 0 1 6-5h2a6 6 0 0 1 6 5v1M16 4.7a3.5 3.5 0 0 1 0 6.6m2 3.1q4 1.1 4 5.6"/>',
  share:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  auto:'<circle cx="12" cy="12" r="8.7"/><path d="M12 3.3a8.7 8.7 0 0 0 0 17.4Z" stroke="none" fill="currentColor"/>',
  light:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  left:'<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',right:'<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  down:'<path d="M12 4v16m-6-6 6 6 6-6"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>'
};
export function icon(name) {
  return `<svg class="s-icon" viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${symbols[name]}</svg>`;
}

import {ladderWeeks} from './sample-history.mjs';
import {metricKeys} from './sample.mjs';

const tabs = [['home','home','Home'],['journal','journal','Journal'],['scorecard','users','Groups'],['connections','connections','Connections']];
export function sectionUrl(view,s) {
  const q = new URLSearchParams({view});
  const night = s.night || s.week?.dates.at(-1);
  if (night && (view!=='scorecard' || ladderWeeks.some(w=>w.dates.includes(night)))) q.set('night',night);
  if (view==='scorecard') {
    if (metricKeys.includes(s.metric) && s.metric!=='sleep') q.set('sort',s.metric);
  } else {
    if (s.metric && s.metric!=='sleep') q.set('metric',s.metric);
    if (s.duration && s.duration!=='7') q.set('duration',s.duration);
    if (s.stage && s.stage!=='whoop') q.set('stage',s.stage);
    if (s.hide?.length) q.set('hide',s.hide.join(','));
    if (s.panel) q.set('panel',s.panel);
    if (s.baseline) q.set('baseline','1');
  }
  if (s.theme && s.theme!=='auto') q.set('theme',s.theme);
  return '?'+q;
}
export function navigation(s) {
  const active = s.view==='ladder'?'scorecard':s.view;
  return `<nav class="h-nav" aria-label="Sleepington">${tabs.map(([view,symbol,name])=>
    `<a href="${view===active && !s.member ? location.search || './' : sectionUrl(view,s)}" data-section="${view}" ${view===active?'aria-current="page"':''}>${icon(symbol)}${name}</a>`
  ).join('')}</nav>`;
}
