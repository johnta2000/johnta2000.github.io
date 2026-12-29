'use strict';

const el = id => document.getElementById(id);
const defaults = { amount: '50', bonus: '0', price: '200', rate: '2400' };
const formats = {
  amount: /^\d{1,3}(?:\.\d?)?$/,
  bonus: /^\d{1,3}$/,
  price: /^\d{1,6}(?:\.\d{0,2})?$/,
  rate: /^\d{1,6}(?:\.\d{0,2})?$/,
};
const usd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2,
});

function verdict(ratio) {
  if (!ratio) return '“You paid for a gym membership for your laptop.”';
  if (ratio < 1) return '“The servers miss you. They made a little sign.”';
  if (ratio < 2) return '“One more ‘make it pop’ should do it.”';
  if (ratio < 10) return '“Finally, a subscription you actually use.”';
  if (ratio < 20) return '“You could have Googled it. But where’s the fun in that?”';
  if (ratio < 40) return '“You’re the reason they added rate limits.”';
  if (ratio < 52) return '“Somewhere, a GPU just asked for PTO.”';
  if (ratio < 70) return '“All that compute and the button is still two pixels off.”';
  return '“The data center has a framed photo of you.”';
}

let custom, info, editing, otherRate;
const results = ['preview', 'total', 'multiple', 'weekly', 'count', 'fee', 'gap'];

function render() {
  el('customRow').hidden = !custom;
  el('pro').setAttribute('aria-pressed', !custom);
  el('custom').setAttribute('aria-pressed', custom);
  el('hint').textContent = custom ? 'Enter your own full-week estimate' :
    el('rate').value === defaults.rate ? 'GPT-6.3 Astra estimate' : 'Your adjusted estimate';
  el('method').hidden = !info;
  el('help').setAttribute('aria-expanded', info);

  const used = Number(el('amount').value);
  const resets = Number(el('bonus').value);
  const fee = custom ? Number(el('price').value) : 200;
  const rate = Number(el('rate').value);
  const errors = {
    amount: used > 100 && 'Enter usage between 0% and 100% with up to one decimal place.',
    bonus: false,
    price: fee <= 0 && 'Enter a monthly price greater than $0.',
    rate: rate <= 0 && 'Enter a weekly cost greater than $0.',
  };
  for (const id of Object.keys(defaults)) {
    if ((custom || id !== 'price') && !formats[id].test(el(id).value)) {
      errors[id] = { amount: 'Use a percentage with up to one decimal place.', bonus: 'Enter a whole number of resets from 0 to 999.',
        price: 'Enter a monthly price up to $999,999.99.', rate: 'Enter a weekly cost up to $999,999.99.' }[id];
    }
    el(id).setAttribute('aria-invalid', Boolean(errors[id]));
  }
  const error = Object.values(errors).find(Boolean);
  el('error').hidden = !error;
  el('error').textContent = error || '';
  el('less').disabled = !resets || !!errors.bonus;
  el('more').disabled = resets >= 999 || !!errors.bonus;
  if (el('usage').valueAsNumber !== used) el('usage').value = errors.amount ? 0 : used;
  el('usage').style.setProperty('--used', el('usage').value + '%');
  el('usage').setAttribute('aria-valuetext', el('usage').value + '% used');
  el('plan').textContent = custom ? 'Custom plan / month' : 'ChatGPT Pro / month';
  el('weeklyLabel').textContent = errors.amount ? 'API per week' : 'API per week (' + used + '%)';
  if (error) {
    for (const id of results) el(id).textContent = '—';
    el('joke').textContent = '“The goblin needs a number.”';
    return;
  }

  const weekly = rate * used / 100;
  const periods = 52 / 12 + resets;
  const total = Math.round(weekly * periods * 100) / 100;
  const ratio = total / fee;
  const delta = Math.round((total - fee) * 100) / 100;
  el('preview').textContent = el('total').textContent = usd.format(total);
  el('multiple').textContent = (ratio > 0 && ratio < .1 ? '<0.1' :
    ratio.toLocaleString('en-US', { maximumFractionDigits: 1, notation: ratio >= 1000 ? 'compact' : 'standard' })) + '×';
  el('weekly').textContent = usd.format(weekly);
  el('count').textContent = '4⅓ + ' + resets;
  el('fee').textContent = usd.format(fee);
  el('comparison').textContent = delta < 0 ? 'API cheaper by' : delta > 0 ? 'API costs more by' : 'Same price';
  el('gap').textContent = usd.format(Math.abs(delta));
  el('joke').textContent = verdict(ratio);
  fitTotal();
}

function fitTotal() {
  const output = el('total');
  output.style.fontSize = '';
  const size = parseFloat(getComputedStyle(output).fontSize);
  if (output.scrollWidth > output.clientWidth) {
    output.style.fontSize = Math.floor(size * output.clientWidth / output.scrollWidth) + 'px';
  }
}

function address(showInfo) {
  const url = new URL(location.pathname, location.origin);
  if (custom) url.searchParams.set('plan', 'custom');
  for (const [id, initial] of Object.entries(defaults)) {
    const value = el(id).value;
    if (value !== initial) url.searchParams.set(id, value);
  }
  if (otherRate !== defaults.rate) url.searchParams.set('otherRate', otherRate);
  if (showInfo) url.searchParams.set('info', '1');
  return url;
}

function update(replace = false) {
  render();
  el('help').href = address(true);
  el('close').href = address(false);
  const url = address(info);
  if (url.href !== location.href) history[replace ? 'replaceState' : 'pushState'](null, '', url);
}

function restore() {
  editing = null;
  const params = new URLSearchParams(location.search);
  custom = params.get('plan') === 'custom';
  info = params.get('info') === '1';
  const saved = params.get('otherRate') ?? defaults.rate;
  otherRate = /^-?[.\d]{0,9}$/.test(saved) ? saved : defaults.rate;
  for (const [id, initial] of Object.entries(defaults)) {
    const value = params.get(id) ?? initial;
    el(id).value = /^-?[.\d]*$/.test(value) && value.length <= el(id).maxLength ? value : '';
  }
  update(true);
}

for (const id of [...Object.keys(defaults), 'usage']) {
  el(id).oninput = () => {
    const input = el(id);
    if (id === 'usage') el('amount').value = input.value;
    else input.value = input.value.replace(/[^.\d-]/g, '');
    update(editing === id);
    editing = id;
  };
  el(id).onchange = el(id).onblur = () => { editing = null; };
  if (id !== 'usage') {
    el(id).onfocus = () => el(id).select();
    el(id).onkeydown = e => { if (e.key === 'Enter') el(id).blur(); };
  }
}

el('more').onclick = () => { el('bonus').value++; update(); };
el('less').onclick = () => { el('bonus').value--; update(); };
function changePlan(useCustom) {
  if (custom === useCustom) return;
  custom = useCustom;
  [el('rate').value, otherRate] = [otherRate, el('rate').value];
  update();
}
el('pro').onclick = () => changePlan(false);
el('custom').onclick = () => changePlan(true);
el('reset').onclick = () => {
  custom = false;
  otherRate = defaults.rate;
  for (const [id, value] of Object.entries(defaults)) el(id).value = value;
  update();
};

for (const id of ['help', 'close']) {
  el(id).onclick = e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    info = id === 'help';
    update();
    el(info ? 'math' : 'help').focus();
    (info ? el('method') : document.body).scrollIntoView();
  };
}

let timeout;
el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    el('notice').textContent = 'Receipt link copied!';
  } catch {
    el('notice').textContent = 'Couldn’t copy. Share the URL from your address bar.';
  }
  el('notice').hidden = false;
  clearTimeout(timeout);
  timeout = setTimeout(() => { el('notice').hidden = true; }, 3200);
};

window.addEventListener('popstate', restore);
window.addEventListener('resize', fitTotal);
restore();
if (info) el('method').scrollIntoView();
document.fonts.ready.then(fitTotal);
