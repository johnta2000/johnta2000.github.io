import {memberById, metricKeys, metrics, weekdays} from './sample.mjs';
import {ladderAxes, ladderWeeks, switchWeek} from './sample-history.mjs';
import {nav, read} from './person-review.mjs';

function weekPager(c) {
  const index = ladderWeeks.indexOf(c.week);
  function arrow(step, label) {
    const target = ladderWeeks[index + step];
    const attrs = 'class="lr-week-arrow" aria-label="' + label + '"';
    const chevron = '<i aria-hidden="true">' + (step < 0 ? '‹' : '›') + '</i>';
    if (!target) return '<span role="link" aria-disabled="true" ' + attrs + '>' + chevron + '</span>';
    return nav(c, switchWeek(c.week, target, c.s.night), chevron, false, attrs + ' title="' + target.label + '"');
  }
  const {night,settings} = c.s;
  const label = night ? c.week.dateLabel(c.week.dates.indexOf(night)) : c.week.label;
  const trigger = nav(c,{settings:!settings},'<i class="lr-calendar-icon" aria-hidden="true"></i><time datetime="'
    + (night || c.week.start) + '">' + label + '</time><i class="lr-caret" aria-hidden="true"></i>',false,
    'class="lr-change" aria-label="Choose date, ' + label + '" aria-expanded="' + settings + '" aria-controls="standings-filters"');
  const days = c.week.dates.map((date,i) => nav(c,{night:date,settings:false},
    '<small>' + weekdays[i] + '</small><b>' + Number(date.slice(-2)) + '</b>', night === date,
    'class="lr-date-choice" aria-label="' + c.week.dateLabel(i) + '"')).join('');
  const calendar = '<div class="lr-calendar" id="standings-filters"' + (settings?'':' hidden') + '>'
    + '<div class="lr-calendar-head"><strong>' + c.week.label + '</strong><small>' + c.week.start.slice(0,4) + '</small></div>'
    + '<nav class="lr-date-grid" aria-label="Standings date">' + days + '</nav>'
    + nav(c,{night:'',settings:false},'Whole week',!night,'class="lr-date-choice lr-whole-week"') + '</div>';
  return '<div class="lr-date-control"><nav class="lr-week-pager" aria-label="Browse weeks">' + arrow(-1,'Previous week')
    + trigger + arrow(1,'Next week') + '</nav>' + calendar + '</div>';
}

export function periodControls(c) {
  const {metric,inspect} = c.s;
  const tabs = metricKeys.map(key => nav(c,{metric:key,settings:false},
    '<span class="lr-long-label">' + metrics[key].label + '</span><span class="lr-short-label">' + metrics[key].short + '</span>',
    metric === key, 'aria-label="' + metrics[key].label + '"')).join('');
  const back = inspect ? nav(c,{inspect:'',settings:false},'<i aria-hidden="true"></i><span class="lr-return-label">Standings</span><span class="lr-current-person">' + memberById[inspect].name + '</span>',false,
    'class="lr-mobile-back" data-return-standings aria-label="Back to standings"') : '';
  const mobileTitle = inspect ? back : '<header class="lr-phone-title"><h1 tabindex="-1"><span class="sr-only">Group </span>Standings</h1><small>Sample group</small></header>';
  return '<div class="lr-period-line"><nav class="lr-metrics" aria-label="Standings metric">' + tabs + '</nav>'
    + mobileTitle + weekPager(c) + '</div>';
}

export function medianReading(rows) {
  const values = rows.filter(row => !row.person.private && Number.isFinite(row.value)).map(row => row.value).sort((a,b) => a-b);
  if (!values.length) return null;
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle-1] + values[middle]) / 2;
}

function lineGraphic(series, axis) {
  let path='',connected=false;
  series.forEach((v,i)=>{
    if(v===null){connected=false;return}
    path+=(connected?' L':' M')+(i+.5)*100+' '+(100-axis.percent(v));
    connected=true;
  });
  return '<svg viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true"><path d="'+path+'"/></svg>';
}

function chartWeek(c, week, axis) {
  const {metric, inspect, night} = c.s;
  const series = inspect ? week.byPerson[metric][inspect].series : week.nightly[metric].map(medianReading);
  const active = week === c.week;
  const selectedIndex = c.week.dates.indexOf(night);
  const days = week.dates.map((date, i) => {
    const value = series[i];
    const label = value === null ? 'Missing' : read(metric, value);
    const mark = value === null ? '' : '<i style="top:' + (100 - axis.percent(value)) + '%"></i>';
    const tick = '<small>' + weekdays[i] + '</small>';
    // Only the visible week's dates are interactive. Earlier pages can still slide into view natively.
    if (!active) return '<span class="lr-day' + (i === selectedIndex ? ' lr-preview-day' : '') + '">' + mark + tick + '</span>';
    return nav(c, {week:week.start, night:date}, mark + tick + '<span class="lr-tip">' + label + '</span>',
      i === selectedIndex, 'class="lr-day" data-night="' + date + '" aria-label="' + week.dateLabel(i) + ', ' + label + '"');
  }).join('');
  const average = inspect ? week.byPerson[metric][inspect].avg : null;
  const guide = Number.isFinite(average) ? '<span class="lr-average-line" aria-hidden="true" style="top:'
    + (100 - axis.percent(average)) + '%"></span>' : '';
  const grid = active ? '<nav aria-label="Inspect trend by day">' + days + '</nav>' : '<div class="lr-plot-days">' + days + '</div>';
  const empty = series.some(Number.isFinite) ? '' : '<span class="lr-plot-empty">No readings this week</span>';
  return '<div class="lr-trend-page" data-week="' + week.start + '"' + (active ? '' : ' aria-hidden="true"')
    + '><div class="lr-plot">' + guide + lineGraphic(series,axis) + grid + empty + '</div></div>';
}

export function trendDetail(c) {
  const {metric, inspect} = c.s;
  const axis = ladderAxes[metric];
  const labels = [axis.max,(axis.min + axis.max) / 2,axis.min].map(v => '<span>' + read(metric,v).replace('h 00m','h') + '</span>').join('');
  return '<figure class="lr-line"><figcaption><strong>' + (inspect ? 'Weekly trend' : 'Daily group median') + '</strong></figcaption>'
    + '<div class="lr-line-body"><div class="lr-y">' + labels + '</div>'
    + '<div class="lr-trend-pages" tabindex="0" role="group" aria-label="' + (inspect ? memberById[inspect].name : 'Group median')
    + ' weekly trend, ' + c.week.label + '. Use left or right arrow to change week.">'
    + ladderWeeks.map(week => chartWeek(c, week, axis)).join('') + '</div></div></figure>';
}

// A normal vertical page scroll continues over the plot. Horizontal scrolling snaps to seven-day pages.
export function mountLadderPeriod(page, c, onChange) {
  const bar = page.querySelector('.lr-period-bar');
  if (!bar) return;
  // Reserve the pinned bar's actual height for keyboard focus and links into the roster.
  const review = bar.parentElement;
  const measureBar = () => review.style.setProperty('--lr-period-height', bar.offsetHeight + 'px');
  measureBar();
  const resize = new ResizeObserver(measureBar);
  resize.observe(bar);
  const member = page.querySelector('#lr-person');
  const headingObserver = new IntersectionObserver(([entry]) => {
    review.classList.toggle('lr-past-heading',entry.boundingClientRect.bottom < bar.getBoundingClientRect().bottom);
  },{rootMargin:'-' + bar.offsetHeight + 'px 0px 0px'});
  if (member) headingObserver.observe(member);
  const unmount = () => {
    resize.disconnect();
    headingObserver.disconnect();
    review.classList.remove('lr-past-heading');
  };
  const rail = page.querySelector('.lr-trend-pages');
  if (!rail) return unmount;
  const week = c.week;
  const pages = Array.from(rail.children);
  const index = ladderWeeks.indexOf(week);
  const align = () => { rail.scrollLeft = pages[index].offsetLeft; };
  align();
  let visible = index, width = rail.clientWidth;
  let timer, touching = false;
  function preview(next) {
    if (next === visible) return;
    visible = next;
    const target = ladderWeeks[next], patch = switchWeek(week, target, c.s.night);
    const selectors = 'a, [role="link"], time[tabindex]';
    const focusIndex = Array.from(bar.querySelectorAll(selectors)).indexOf(document.activeElement);
    // Only update the period controls during the gesture. Replacing the plotted scroll area would interrupt it.
    bar.innerHTML = periodControls({...c, week:target, s:{...c.s,...patch}, url:overrides => c.url({...patch,...overrides})});
    if (focusIndex >= 0) {
      const previous = bar.querySelectorAll(selectors)[focusIndex];
      const focus = previous?.matches('[aria-disabled]') ? bar.querySelector('.lr-change') : previous;
      focus?.focus({preventScroll:true});
    }
  }
  function settle() {
    if (touching || !rail.isConnected) return;
    const next = pages.findIndex(pane => Math.abs(pane.offsetLeft - rail.scrollLeft) <= 2);
    if (next < 0) return;
    if (next !== index) onChange(ladderWeeks[next], false);
    else preview(index);
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(settle, 150);
  }
  rail.addEventListener('scroll', () => {
    if (!rail.isConnected || !width) return;
    preview(Math.min(pages.length - 1, Math.max(0, Math.round(rail.scrollLeft / width))));
    schedule();
  }, {passive:true});
  rail.addEventListener('scrollend', settle);
  rail.addEventListener('touchstart', () => { touching = true; }, {passive:true});
  function endTouch() { touching = false; schedule(); }
  rail.addEventListener('touchend', endTouch, {passive:true});
  rail.addEventListener('touchcancel', endTouch, {passive:true});
  rail.addEventListener('keydown', event => {
    if (event.target !== rail || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const next = ladderWeeks[index + (event.key === 'ArrowLeft' ? -1 : 1)];
    if (next) onChange(next, true);
  });
  // Keep the same week aligned when a phone rotates or the inspector moves between columns.
  const resizeRail = new ResizeObserver(() => {
    if (width !== rail.clientWidth) { width = rail.clientWidth; align(); }
  });
  resizeRail.observe(rail);
  return () => {clearTimeout(timer);resizeRail.disconnect();unmount();};
}
