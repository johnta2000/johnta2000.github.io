import {metrics, memberById, weekdays} from './sample.mjs';
import {ladderAxes} from './sample-history.mjs';
import {medianReading, periodControls, trendDetail} from './trend-weeks.mjs?v=standings-3';
import {measures, nav, read, rowsFor, valueFor} from './person-review.mjs';
import {rangeMark} from './finalists.mjs?v=trend-2';

function memberTrend(c, rows) {
  const {metric, inspect, night} = c.s;
  const {dates, dateLabel, byPerson} = c.week;
  const row = byPerson[metric][inspect];
  const source = row.person.private ? 'Private member' : row.person.provider + ' · ' + row.count + ' of 7 days tracked';
  const close = nav(c, {inspect:'', settings:false}, '<span aria-hidden="true">×</span>', false,
    'class="lr-close" data-return-standings aria-label="Close trend" title="Close trend"');
  const heading = '<header class="lr-panelhead"><div><h2 id="lr-person" tabindex="-1">' + row.person.name
    + '</h2><small>' + source + '</small></div>' + close + '</header>';
  let body = '<p class="lr-empty">This member keeps their readings private.</p>';
  if (!row.person.private) {
    const ranked = rows.find(item => item.person.id === inspect);
    const period = night ? dateLabel(dates.indexOf(night)) : c.week.label;
    const weekRank = night && row.rank ? ' · #' + row.rank + ' for the week' : '';
    const reading = '<div class="lr-reading"><small>' + metrics[metric].label + ' · ' + period
      + '</small><div><strong>' + valueFor(metric,ranked,night) + '</strong>'
      + (ranked.rank ? '<b>#' + ranked.rank + ' in group' + weekRank + '</b>' : '') + '</div></div>';
    const facts = [['Low',row.low], ['Week avg',row.avg], ['High',row.high]];
    const range = row.count ? '<dl class="lr-facts">' + facts.map(([label,value]) =>
      '<div><dt>' + label + '</dt><dd>' + read(metric,value) + '</dd></div>').join('') + '</dl>' : '';
    body = reading + trendDetail(c) + range + measures(c,inspect);
  }
  return '<section class="lr-panel" aria-labelledby="lr-person">' + heading + body + '</section>';
}

function groupTrend(c, rows) {
  const {metric,night} = c.s;
  const coverage = rows.filter(r => !r.person.private && Number.isFinite(r.value)).length;
  const scope = night ? 'Median · ' + c.week.dateLabel(c.week.dates.indexOf(night))
    : metric === 'workout' ? 'Median weekly total' : 'Median weekly average';
  return '<section class="lr-summary"><header><h2>Group trend</h2><small>' + metrics[metric].label + '</small></header>'
    + '<div class="lr-reading"><small>' + scope + '</small><div><strong>' + read(metric,medianReading(rows))
    + '</strong></div><small>' + coverage + ' of ' + rows.length + ' members ranked</small></div>'
    + trendDetail(c) + '</section>';
}

function roster(c, rows) {
  const {metric, night} = c.s;
  const axis = ladderAxes[metric];
  const column = night ? weekdays[c.week.dates.indexOf(night)] + ' ' + Number(night.slice(-2)) : metric === 'workout' ? 'Total' : 'Average';
  const items = rows.map(row => {
    const id = row.person.id;
    const value = valueFor(metric,row,night);
    const label = '<em>' + (row.rank ?? '—') + '</em><strong>' + row.person.name + '</strong>'
      + rangeMark(row,axis,night ? row.value : row.avg) + '<b>' + value + '</b><i class="lr-row-arrow" aria-hidden="true"></i>';
    const rank = row.rank ? ', rank ' + row.rank : '';
    const range = row.count ? ', weekly low ' + read(metric,row.low) + ', high ' + read(metric,row.high) : '';
    return '<li>' + nav(c,{inspect:id,settings:false},label,false,'class="lr-row" data-person="' + id
      + '" aria-controls="lr-detail" aria-label="Open trend for ' + row.person.name + rank + ', ' + value + range + '"') + '</li>';
  }).join('');
  const bound = value => read(metric,value).replace('h 00m','h');
  const scale = '<small class="lr-range-scale"><span>' + bound(axis.min) + '</span><span>' + bound(axis.max) + '</span></small>';
  return '<div class="lr-colheads"><span>Member</span><span>Weekly range' + scale + '</span><span>' + column
    + '</span></div><ol>' + items + '</ol>';
}

export function renderLadder(page, c) {
  let review = page.querySelector('.lr-review');
  if (!review) {
    page.innerHTML = '<section class="lr-review"><header class="lr-boardhead"><h1 tabindex="-1">Group standings</h1>'
      + '<small>' + Object.keys(memberById).length + ' sample members</small></header><div class="lr-period-bar"></div>'
      + '<div class="lr-stage"><section class="lr-roster" aria-label="Ranked group members"></section>'
      + '<div class="lr-side" id="lr-detail"></div></div></section>';
    review = page.querySelector('.lr-review');
  }

  const {metric, night, inspect} = c.s;
  const rows = rowsFor(metric,night,c.week);
  review.toggleAttribute('data-member', Boolean(inspect));
  review.querySelector('.lr-period-bar').innerHTML = periodControls(c);

  // Keep both the rows and their positions intact when somebody opens or closes a trend.
  const list = review.querySelector('.lr-roster');
  const rosterUrl = c.url({inspect:'', settings:false});
  if (list.dataset.period !== rosterUrl) {
    list.dataset.period = rosterUrl;
    const date = night ? c.week.dateLabel(c.week.dates.indexOf(night)) : 'the daily average';
    list.innerHTML = roster(c,rows) + '<p class="lr-note"><i aria-hidden="true"></i>Weekly low–high · Dot marks ' + date + '</p>';
  }
  for (const link of list.querySelectorAll('.lr-row')) {
    if (link.dataset.person === inspect) link.setAttribute('aria-current','true');
    else link.removeAttribute('aria-current');
  }
  review.querySelector('.lr-side').innerHTML = inspect ? memberTrend(c,rows)
    : groupTrend(c,rows);
}
