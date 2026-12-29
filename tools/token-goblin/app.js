import { plans, models, fromTokens, weeklyFromPrice, estimate } from './pricing.mjs?v=3';

const el = id => document.getElementById(id);
const all = selector => document.querySelectorAll(selector);
const sampleIds = ['input', 'cached', 'output', 'share'];
const sharedIds = ['amount', 'bonus', 'price'];
const numeric = [...sharedIds, 'rate', ...sampleIds];
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger',
});
function usd(value) {
  if (value == null) return '—';
  if (value > 0 && value < .01) return '<$0.01';
  return dollars.format(value);
}

function verdict(ratio) {
  if (!ratio) return '“We sat. We stayed. You never threw the prompt.”';
  if (ratio < 1) return '“You’re paying us to nap. Big fans of this arrangement.”';
  if (ratio < 2) return '“You earned a biscuit. We ate it for you.”';
  if (ratio < 10) return '“One of us is a good boy. The other enabled auto-approve.”';
  if (ratio < 20) return '“You said fetch. You didn’t say the entire internet.”';
  if (ratio < 30) return '“That’s a lot of tokens for two dogs who can’t read.”';
  if (ratio < 45) return '“We herded all your bugs into one very large file.”';
  if (ratio < 60) return '“Your context window is longer than both of us combined.”';
  return '“The servers are panting. We left them a bowl of water.”';
}

function newDraft(plan, basis) {
  return {
    basis: plan === 'custom' ? 'auto' : basis === 'mix' && plans[plan].mix ? 'mix' : 'astra',
    rate: '', model: 'astra', input: '', cached: '', output: '', share: '',
  };
}

function readLink() {
  const params = new URLSearchParams(location.search);
  const plan = Object.hasOwn(plans, params.get('plan')) ? params.get('plan') : 'pro200';
  const draft = newDraft(plan, params.get('basis'));
  const view = { plan, info: params.get('info') === '1', amount: '50', bonus: '0', price: '200', drafts: { [plan]: draft } };
  function number(id, fallback) {
    const raw = params.get(id) ?? fallback;
    return /^-?[.\d]*$/.test(raw) && raw.length <= el(id).maxLength ? raw : '';
  }
  for (const id of sharedIds) view[id] = number(id, view[id]);

  // Older receipts omitted the original $2,400 rate and often the plan.
  const legacy = !params.has('basis') && !params.has('plan')
    && [...sharedIds, 'rate', 'otherRate'].some(k => params.has(k));
  if (params.get('basis') === 'tokens') {
    draft.basis = 'tokens';
    if (Object.hasOwn(models, params.get('model'))) draft.model = params.get('model');
    for (const id of sampleIds) draft[id] = number(id, '');
  } else if (legacy || params.has('rate') || params.get('basis') === 'manual') {
    draft.basis = 'manual';
    draft.rate = number('rate', legacy ? '2400' : '');
  }
  if (!params.has('basis') && params.has('otherRate')) {
    const other = plan === 'custom' ? 'pro200' : 'custom';
    const previous = params.get('otherRate');
    if (/^[-.\d]{0,9}$/.test(previous)) view.drafts[other] = { ...newDraft(other), basis: 'manual', rate: previous };
  }
  return view;
}

let state, editing;
const current = () => state.drafts[state.plan];

// Only the active scenario is shared. History also keeps drafts for the other plans.
function address(showInfo) {
  const url = new URL(location.pathname, location.origin);
  const params = url.searchParams;
  const draft = current();
  params.set('plan', state.plan);
  params.set('basis', draft.basis);
  if (state.amount !== '50') params.set('amount', state.amount);
  if (state.bonus !== '0') params.set('bonus', state.bonus);
  if (state.plan === 'custom') params.set('price', state.price);
  if (draft.basis === 'manual') params.set('rate', draft.rate);
  if (draft.basis === 'tokens') {
    params.set('model', draft.model);
    for (const id of sampleIds) if (draft[id]) params.set(id, draft[id]);
  }
  if (showInfo) params.set('info', '1');
  return url;
}

function showReceipt(result, price) {
  const { total, ratio, perPoint, weekly, delta, error } = result;
  const bill = usd(total);
  el('preview').textContent = bill;
  const [whole, cents] = bill.split('.');
  el('total').textContent = whole;
  if (cents) {
    const fraction = document.createElement('span');
    fraction.textContent = '.' + cents;
    el('total').append(fraction);
  }
  el('perPoint').textContent = usd(perPoint);
  el('weekly').textContent = usd(weekly);
  el('plan').textContent = plans[state.plan].name + ' / month';
  el('fee').textContent = result.field === 'price' ? '—' : usd(price);
  el('weeklyLabel').textContent = result.field === 'amount' ? 'API per week' : 'API per week (' + Number(state.amount) + '%)';
  el('count').textContent = result.field === 'bonus' ? '—' : '4⅓ + ' + state.bonus;
  el('comparison').textContent = error ? 'Price difference' : delta < 0 ? 'API cheaper by' : delta > 0 ? 'API costs more by' : 'Same price';
  el('gap').textContent = error ? '—' : usd(Math.abs(delta));
  el('multiple').textContent = error ? '—' : (ratio > 0 && ratio < .1 ? '<0.1' :
    ratio.toLocaleString('en-US', { maximumFractionDigits: 1, notation: ratio >= 1000 ? 'compact' : 'standard' })) + '×';
  el('joke').textContent = error ? '“We’re good at fetch. You’ll have to throw us some numbers.”' : verdict(ratio);
  fitTotal();
}

function render() {
  const draft = current();
  const { basis, model } = draft;
  const plan = plans[state.plan];
  const price = plan.price ?? state.price;
  const tokens = basis === 'tokens';
  const sample = tokens ? fromTokens(draft) : null;
  let rate = plan[basis];
  if (basis === 'auto') rate = weeklyFromPrice(price);
  if (basis === 'manual') rate = draft.rate;
  if (tokens) rate = sample.rate;
  const result = estimate({ rate, price, amount: state.amount, bonus: state.bonus });

  for (const button of all('[data-plan]')) button.setAttribute('aria-pressed', state.plan === button.dataset.plan);
  for (const button of all('[data-basis]')) {
    const choice = button.dataset.basis;
    button.hidden = choice === 'auto' ? state.plan !== 'custom' : ['mix', 'astra'].includes(choice) && !plan[choice];
    button.setAttribute('aria-pressed', choice === basis);
  }
  el('customRow').hidden = state.plan !== 'custom';
  el('autoPreview').hidden = basis !== 'auto';
  if (basis === 'auto') el('autoPreview').textContent = rate == null ? 'Enter a price to estimate' : usd(rate) + ' per full week';
  el('sample').hidden = !tokens;
  el('rate').readOnly = tokens;
  el('rate').placeholder = tokens || basis === 'auto' ? '—' : 'Enter cost';
  const shownRate = tokens ? usd(rate) : String(rate ?? '');
  el('rate').classList.toggle('large', shownRate.length >= 10);
  el('currency').hidden = tokens;
  if (el('rate').value !== shownRate) el('rate').value = shownRate;
  el('hint').textContent = {
    auto: 'Estimate based on Astra plans',
    astra: state.plan === 'pro200' ? 'AI Limits Board · Dec 2026' : 'Provisional · Dec 2026',
    mix: 'Wokey median · Dec 2026',
    manual: state.plan === 'pro200' && rate === '2400' ? 'Original high estimate · Dec 2026' : 'Your own estimate in USD',
    tokens: 'From your sample below',
  }[basis];
  if (tokens) {
    for (const button of all('[data-model]')) button.setAttribute('aria-pressed', model === button.dataset.model);
    const prices = models[model];
    el('modelPrices').textContent = usd(prices.input) + ' input · ' + usd(prices.cached) + ' cached · ' + usd(prices.output) + ' output';
    el('sampleCost').textContent = usd(sample.cost);
  }

  for (const id of [...sharedIds, ...sampleIds]) {
    const value = sharedIds.includes(id) ? state[id] : draft[id];
    if (el(id).value !== value) el(id).value = value;
  }
  const field = result.field === 'rate' && tokens ? sample.field : result.field;
  for (const id of numeric) el(id).setAttribute('aria-invalid', id === field);
  el('error').classList.toggle('prompt', result.field === 'rate' && (tokens ? !sample.field : !rate));
  el('error').hidden = !result.error;
  el('error').textContent = result.field === 'rate' && tokens ? sample.error : result.error || '';
  const validBonus = /^\d{1,3}$/.test(state.bonus);
  el('less').disabled = !validBonus || +state.bonus === 0;
  el('more').disabled = !validBonus || +state.bonus === 999;
  const used = result.field === 'amount' ? 0 : Number(state.amount);
  if (el('usage').valueAsNumber !== used) el('usage').value = used;
  el('usage').style.setProperty('--used', used + '%');
  el('usage').setAttribute('aria-valuetext', used + '% used');
  el('method').hidden = !state.info;
  for (const link of all('.help')) {
    link.setAttribute('aria-expanded', state.info);
    link.href = address(true);
  }
  el('close').href = address(false);
  showReceipt(result, price);
}

function fitTotal() {
  const output = el('total');
  output.style.fontSize = '';
  const size = parseFloat(getComputedStyle(output).fontSize);
  if (output.scrollWidth > output.clientWidth) {
    output.style.fontSize = Math.floor(size * output.clientWidth / output.scrollWidth) + 'px';
  }
}

function update(replace = false) {
  const url = address(state.info);
  history[replace || url.href === location.href ? 'replaceState' : 'pushState']({ receipt: state }, '', url);
  render();
}

function restore() {
  editing = null;
  state = history.state?.receipt ?? readLink();
  render();
}

for (const id of [...numeric, 'usage']) {
  const field = el(id);
  field.oninput = () => {
    const value = field.value.replace(/[^.\d-]/g, '');
    if (id === 'usage') state.amount = value;
    else if (sharedIds.includes(id)) state[id] = value;
    else {
      if (id === 'rate') current().basis = 'manual';
      current()[id] = value;
    }
    update(editing === id);
    editing = id;
  };
  field.onchange = field.onblur = () => { editing = null; };
  if (id !== 'usage') {
    field.onfocus = () => field.select();
    field.onkeydown = e => { if (e.key === 'Enter') field.blur(); };
  }
}

el('more').onclick = () => { state.bonus = String(+state.bonus + 1); update(); };
el('less').onclick = () => { state.bonus = String(+state.bonus - 1); update(); };
for (const button of all('[data-plan]')) button.onclick = () => {
  const id = button.dataset.plan;
  state.drafts[id] ??= newDraft(id, current().basis);
  state.plan = id;
  update();
};
for (const button of all('[data-basis]')) button.onclick = () => {
  const draft = current();
  const next = button.dataset.basis;
  if (next === 'manual' && draft.rate === '' && !el('rate').readOnly) draft.rate = el('rate').value;
  draft.basis = next;
  update();
  if (next === 'manual') el('rate').focus();
  if (next === 'tokens') el('sample').scrollIntoView({ block: 'nearest' });
};
for (const button of all('[data-model]')) button.onclick = () => {
  current().model = button.dataset.model;
  update();
};
el('example').onclick = () => {
  Object.assign(current(), { input: '6000000', cached: '2500000', output: '775000', share: '10' });
  update();
};
el('reset').onclick = () => {
  state = { plan: 'pro200', info: state.info, amount: '50', bonus: '0', price: '200', drafts: { pro200: newDraft('pro200') } };
  update();
};

for (const link of all('.help, #close')) link.onclick = e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  state.info = link.id !== 'close';
  update();
  el(state.info ? 'math' : 'help').focus();
  (state.info ? el('method') : document.body).scrollIntoView();
};

let timeout;
el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(address(state.info).href);
    el('notice').textContent = 'Receipt link copied!';
  } catch {
    el('notice').textContent = 'Couldn’t copy. Share the URL from your address bar.';
  }
  el('notice').hidden = false;
  clearTimeout(timeout);
  timeout = setTimeout(() => { el('notice').hidden = true; }, 3200);
};

for (const plan of Object.values(plans)) {
  if (!plan.price) continue;
  const row = el('benchmarks').insertRow();
  const name = document.createElement('th');
  name.scope = 'row';
  name.textContent = plan.name;
  row.append(name);
  row.insertCell().textContent = usd(plan.price);
  for (const type of ['astra', 'mix']) {
    const cell = row.insertCell();
    if (!plan[type]) { cell.textContent = '—'; continue; }
    const source = document.createElement('a');
    source.href = type === 'astra' ? 'https://ai.lib00.com/en/quota/' + plan.slug + '/weekly' : 'https://wokey.ai/codex-usage-limits';
    source.textContent = usd(plan[type]);
    cell.append(source);
  }
}

window.addEventListener('popstate', restore);
window.addEventListener('resize', fitTotal);
restore();
if (state.info) el('method').scrollIntoView();
document.fonts.ready.then(fitTotal);
