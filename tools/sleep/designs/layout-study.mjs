import {nav} from './person-review.mjs';

export const layouts = {
  sheet: {name:'Score sheet', description:'Start with the standings. Each range shows how much one member’s readings varied that week.'},
  report: {name:'Trend report', description:'See all four readings above the trend. On a phone, the chart comes before the rankings.'},
  matrix: {name:'Rank matrix', description:'Compare four ranks per person. Choose a column to sort, or a cell to see that member’s trend.'}
};

export function layoutStudy(c) {
  const desktop = c.s.device === 'desktop';
  const width = desktop ? 1152 : 390;
  const controls = '<div class="ls-controls"><nav aria-label="Preview size">'
    + nav(c,{device:'phone'},'Phone',!desktop) + nav(c,{device:'desktop'},'Desktop',desktop)
    + '</nav><nav aria-label="Preview subject">' + nav(c,{inspect:''},'Group',!c.s.inspect)
    + nav(c,{inspect:c.s.inspect || 'alexandria'},'Member',Boolean(c.s.inspect)) + '</nav></div>';

  const cards = Object.entries(layouts).map(([layout,option]) => {
    const url = c.url({review:false,ladder:'trend',layout,settings:false});
    // The preview uses the actual responsive route. Keep its controls out of the gallery tab order.
    return '<article class="ls-option"><div class="ls-shot" data-width="' + width + '" aria-hidden="true" inert>'
      + '<iframe title="' + option.name + ' preview" src="' + url + '" tabindex="-1" loading="lazy" scrolling="no" width="'
      + width + '" height="' + (desktop ? 980 : 850) + '"></iframe></div>'
      + '<div class="ls-caption"><h2><a data-nav href="' + url + '">' + option.name
      + '<span aria-hidden="true">↗</span></a></h2><p>' + option.description + '</p></div></article>';
  }).join('');
  return '<section class="ls-board" data-size="' + c.s.device + '"><header><div><h1 tabindex="-1">Standings layouts</h1>'
    + '<p>Three ways to read the same ten-person group.</p></div>' + controls + '</header>'
    + '<div class="ls-grid">' + cards + '</div></section>';
}

export function mountLayoutStudy(page) {
  const size = new ResizeObserver(entries => {
    for (const {target,contentRect} of entries) {
      target.style.setProperty('--shot-scale',contentRect.width / Number(target.dataset.width));
    }
  });
  page.querySelectorAll('.ls-shot').forEach(shot => size.observe(shot));
  return () => size.disconnect();
}
