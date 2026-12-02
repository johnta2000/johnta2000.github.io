import {memberById, metrics, weekdays} from './sample.mjs';
import {ladderAxes, ladderWeeks, switchWeek} from './sample-history.mjs';
import {filterOptions, nav, read} from './person-review.mjs';

function weekPager(c) {
  const index = ladderWeeks.indexOf(c.week);
  function arrow(step, label) {
    const target = ladderWeeks[index + step];
    const attrs = 'class="lr-week-arrow" aria-label="' + label + '"';
    const chevron = '<i aria-hidden="true">' + (step < 0 ? '‹' : '›') + '</i>';
    if (!target) return '<span role="link" aria-disabled="true" ' + attrs + '>' + chevron + '</span>';
    return nav(c, switchWeek(c.week, target, c.s.night), chevron, false, attrs + ' title="' + target.label + '"');
  }
  return '<nav class="lr-week-pager" aria-label="Browse weeks">' + arrow(-1, 'Previous week')
    + '<time tabindex="-1" datetime="' + c.week.start + '">' + c.week.label + '</time>' + arrow(1, 'Next week') + '</nav>';
}

export function periodControls(c) {
  const {metric, night, settings, inspect} = c.s;
  const day = night ? c.week.dateLabel(c.week.dates.indexOf(night)) : 'Whole week';
  const person = inspect ? '<span class="lr-context-person">' + memberById[inspect].name + ' · </span>' : '';
  const label = '<span class="sr-only">Change metric or day. </span><span class="lr-selection"><strong>'
    + person + metrics[metric].label + '</strong><small>' + day + '</small></span><i aria-hidden="true"></i>';
  const toggle = nav(c, {settings:!settings}, label, false,
    'class="pr-change lr-change" aria-expanded="' + settings + '" aria-controls="standings-filters"');
  return '<div class="lr-period-line">' + toggle + weekPager(c) + '</div>' + filterOptions(c);
}

export function lineGraphic(row, axis, points=false, selected=-1) {
  let path='',connected=false;
  row.series.forEach((v,i)=>{
    if(v===null){connected=false;return}
    path+=(connected?' L':' M')+(i+.5)*100+' '+(100-axis.percent(v));
    connected=true;
  });
  const marks=points?row.series.map((v,i)=>v===null?'':'<ellipse cx="'+(i+.5)*100+'" cy="'+(100-axis.percent(v))+'" rx="'+(i===selected?12:7)+'" ry="'+(i===selected?6:3)+'"/>').join(''):'';
  return '<svg viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true"><path d="'+path+'"/>'+marks+'</svg>';
}

function chartWeek(c, week, axis) {
  const {metric, inspect, night} = c.s;
  const row = week.byPerson[metric][inspect];
  const active = week === c.week;
  const selectedIndex = c.week.dates.indexOf(night);
  const days = week.dates.map((date, i) => {
    const value = row.series[i];
    const label = value === null ? 'Missing' : read(metric, value);
    const mark = value === null ? '' : '<i style="top:' + (100 - axis.percent(value)) + '%"></i>';
    const tick = '<small>' + weekdays[i] + '</small>';
    // Only the visible week's dates are interactive. Earlier pages can still slide into view natively.
    if (!active) return '<span class="lr-day' + (i === selectedIndex ? ' lr-preview-day' : '') + '">' + mark + tick + '</span>';
    return nav(c, {week:week.start, night:date}, mark + tick + '<span class="lr-tip">' + label + '</span>',
      i === selectedIndex, 'class="lr-day" data-night="' + date + '" aria-label="' + week.dateLabel(i) + ', ' + label + '"');
  }).join('');
  const grid = active ? '<nav aria-label="Inspect trend by day">' + days + '</nav>' : '<div class="lr-plot-days">' + days + '</div>';
  const empty = row.count ? '' : '<span class="lr-plot-empty">No readings this week</span>';
  return '<div class="lr-trend-page" data-week="' + week.start + '"' + (active ? '' : ' aria-hidden="true"')
    + '><div class="lr-plot">' + lineGraphic(row,axis) + grid + empty + '</div></div>';
}

export function trendDetail(c) {
  const {metric, inspect} = c.s;
  const axis = ladderAxes[metric];
  const labels = [axis.max,(axis.min + axis.max) / 2,axis.min].map(v => '<span>' + read(metric,v) + '</span>').join('');
  return '<figure class="lr-line"><figcaption><strong>Weekly trend</strong></figcaption>'
    + '<div class="lr-line-body"><div class="lr-y">' + labels + '</div>'
    + '<div class="lr-trend-pages" tabindex="0" role="group" aria-label="' + c.week.byPerson[metric][inspect].person.name
    + ' weekly trend, ' + c.week.label + '. Use left or right arrow to change week.">'
    + ladderWeeks.map(week => chartWeek(c, week, axis)).join('') + '</div></div></figure>';
}

// A normal vertical page scroll continues over the plot. Horizontal scrolling snaps to seven-day pages.
export function mountLadderPeriod(page, c, onChange) {
  const bar = page.querySelector('.lr-period-bar');
  if (!bar) return;
  // Reserve the pinned bar's actual height for keyboard focus and links into the roster.
  const review = bar.parentElement;
  const member = page.querySelector('.lr-panel');
  let frame = 0;
  function followMember() {
    frame = 0;
    if (!member) return;
    const pinned = bar.getBoundingClientRect(), detail = member.getBoundingClientRect();
    review.classList.toggle('lr-reading-member', pinned.top <= 1 && detail.top <= pinned.bottom && detail.bottom > pinned.bottom);
  }
  function scheduleMember() { if (!frame) frame = requestAnimationFrame(followMember); }
  const measureBar = () => {
    review.style.setProperty('--lr-period-height', bar.offsetHeight + 'px');
    scheduleMember();
  };
  measureBar();
  if (member) window.addEventListener('scroll', scheduleMember, {passive:true});
  const resize = new ResizeObserver(measureBar);
  resize.observe(bar);
  const unmount = () => {
    resize.disconnect();
    window.removeEventListener('scroll', scheduleMember);
    cancelAnimationFrame(frame);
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
      const focus = previous?.matches('[aria-disabled]') ? bar.querySelector('.lr-week-pager time') : previous;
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
