import {difference, metricKeys, metrics, memberById, weekdays} from './sample.mjs';
import {ladderAxes} from './sample-history.mjs';
import {medianReading, periodControls, trendDetail} from './trend-weeks.mjs?v=member-4';
import {nav, read, rowsFor, valueFor} from './person-review.mjs';
import {rangeMark} from './finalists.mjs?v=trend-2';

function rankLabel(row, peers) {
  const tied = peers.some(peer => peer.person.id !== row.person.id && peer.rank === row.rank);
  return (tied ? 'Tied #' : 'Rank ') + row.rank + ' of ' + row.eligible;
}

function metricValue(key, row, peers, weekly) {
  if (!Number.isFinite(row.value)) {
    return weekly
      ? '<td class="lr-unavailable">' + row.count + ' days tracked<small>' + metrics[key].minimum + ' needed to rank</small></td>'
      : '<td class="lr-unavailable">No reading</td>';
  }
  const unit = weekly ? '<span class="lr-aggregate">' + (key === 'workout' ? 'total' : 'avg') + '</span>' : '';
  return '<td><strong>' + read(key,row.value) + '</strong>' + unit
    + '<small>' + rankLabel(row,peers) + '</small></td>';
}

function memberMetrics(c) {
  const {inspect, metric, night} = c.s;
  const {dates, dateLabel, weekly, nightly, byPerson, label} = c.week;
  const day = dates.indexOf(night);
  const hasDay = day >= 0;
  const columns = (hasDay ? '<th scope="col">' + dateLabel(day) + '</th>' : '')
    + '<th scope="col">' + (hasDay ? 'Week' : label) + '</th>';
  const rows = metricKeys.map(key => {
    const summary = byPerson[key][inspect];
    const link = nav(c,{metric:key,settings:false},metrics[key].label,metric === key,'data-metric-trend');
    let cells;
    if (!summary.count) {
      cells = '<td class="lr-unavailable" colspan="' + (hasDay ? 2 : 1) + '">No readings this week</td>';
    } else {
      const peers = hasDay ? nightly[key][day] : [];
      const daily = hasDay ? metricValue(key,peers.find(r => r.person.id === inspect),peers,false) : '';
      cells = daily + metricValue(key,summary,weekly[key],true);
    }
    return '<tr><th scope="row">' + link + '</th>' + cells + '</tr>';
  }).join('');
  const title = hasDay ? (inspect === 'you' ? 'Your metrics' : memberById[inspect].name + '’s metrics') : 'Weekly metrics';
  return '<section class="lr-breakdown"><header><h3 id="lr-breakdown-title">' + title
    + '</h3>' + (hasDay ? '<small>' + label + '</small>' : '') + '</header><table aria-labelledby="lr-breakdown-title"><thead><tr>'
    + '<th scope="col">Metric</th>' + columns + '</tr></thead><tbody>' + rows + '</tbody></table></section>';
}

function readingContext(key, ranked, weekly, peers, night) {
  if (!ranked.rank) return '';
  if (!night || weekly.count < 2) return rankLabel(ranked,peers);
  const precision = key === 'sleep' || key === 'workout' ? 1 : 10;
  const delta = ranked.value - Math.round(weekly.avg * precision) / precision;
  if (Math.abs(delta) < .5 / precision) return 'At this week’s average';
  return difference(key,Math.abs(delta)) + (delta > 0 ? ' above' : ' below') + ' this week’s average';
}

function memberTrend(c, rows) {
  const {metric, inspect, night} = c.s;
  const {dates, dateLabel, byPerson} = c.week;
  const row = byPerson[metric][inspect];
  const source = row.person.private ? 'Private member' : row.person.provider + ' · ' + row.count + ' of 7 days tracked';
  const close = nav(c, {inspect:'', settings:false}, '<span aria-hidden="true">×</span>', false,
    'class="lr-close" data-return-standings aria-label="Close trend" title="Close trend"');
  const heading = '<header class="lr-panelhead"><div><h2 id="lr-person" tabindex="-1">' + row.person.name
    + '</h2><small>' + source + '</small></div>' + close + '</header>';
  if (row.person.private) {
    return '<section class="lr-panel" aria-labelledby="lr-person"><div class="lr-member-chart">' + heading
      + '<p class="lr-empty">This member keeps their readings private.</p></div></section>';
  }
  const ranked = rows.find(item => item.person.id === inspect);
  const period = night ? dateLabel(dates.indexOf(night)) : c.week.label;
  const scope = night ? metrics[metric].label : metrics[metric].label + (metric === 'workout' ? ' total' : ' average');
  const context = readingContext(metric,ranked,row,rows,night);
  const reading = '<div class="lr-reading"><small>' + scope + ' · ' + period + '</small><div><strong>'
    + valueFor(metric,ranked,night) + '</strong></div>' + (context ? '<small>' + context + '</small>' : '') + '</div>';
  const range = row.count ? '<div class="lr-chart-key"><span>Range <b>' + read(metric,row.low) + ' – ' + read(metric,row.high)
    + '</b></span><span class="lr-average-key">Avg <b>' + read(metric,row.avg) + '</b></span></div>' : '';
  return '<section class="lr-panel" aria-labelledby="lr-person"><div class="lr-member-chart">' + heading + reading
    + trendDetail(c) + range + '</div>' + memberMetrics(c) + '</section>';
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
