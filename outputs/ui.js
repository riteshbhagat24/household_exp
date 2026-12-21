// Screens: Overview, Transactions, Categories, Purchases, Insights, Budgets. Data and calculations live in core.js.

const UI_KEY = 'hearth-ui-v1';
const VIEWS = { overview: 'Overview', transactions: 'Transactions', categories: 'Categories', purchases: 'Purchases', insights: 'Insights', budgets: 'Budgets' };
const EYEBROWS = { overview: 'YOUR HOUSEHOLD', transactions: 'EVERY EXPENSE', categories: 'WHERE IT GOES', purchases: 'WHAT YOU BOUGHT', insights: 'PATTERNS AND HABITS', budgets: 'PLAN AHEAD' };
const PAGE_SIZES = [10, 20, 50, 100];
// Fixed colour per payment method (validated categorical order); the legend always shows the name and value too.
const METHOD_COLORS = { 'UPI': '#257de0', 'Credit card': '#f47230', 'Debit card': '#00b894', 'Bank transfer': '#f2a600', 'ATM cash': '#ee7fac', 'Cash': '#008a17', 'Other': '#6a4ce2' };
const BAR = '#28644f';
// Nature of expense uses the first four slots of the same validated order.
const NATURE_COLORS = { 'Essential': '#257de0', 'Lifestyle': '#f47230', 'Savings & loans': '#00b894', 'Other': '#f2a600' };

const blankFilters = () => ({ q: '', category: 'all', source: 'all', method: 'all', account: 'all', person: 'all', tag: 'all', place: 'all', nature: 'all', itemGroup: 'all', min: '', max: '' });
const state = Object.assign({
  view: 'overview', period: 'this-month', custom: {},
  tx: { period: 'all', custom: {}, ...blankFilters(), sort: 'date-desc', pageSize: 10, page: 1 },
  budgetMonth: monthKey(new Date()), showEmptyCategories: false,
}, readJSON(UI_KEY, {}));
state.tx = Object.assign({ period: 'all', custom: {}, ...blankFilters(), sort: 'date-desc', pageSize: 10, page: 1 }, state.tx);
const selected = new Set();
let filtersOpen = false; // phones show filters behind a button
const tables = {}; // which charts are showing their table view

function persistUI() { localStorage.setItem(UI_KEY, JSON.stringify({ period: state.period, custom: state.custom, tx: { ...state.tx, page: 1 }, showEmptyCategories: state.showEmptyCategories })); }

// The period picker in the page header drives Transactions with its own setting, and the other screens with a shared one.
function periodState() { return state.view === 'transactions' ? state.tx : state; }
function currentRange() { const p = periodState(); return periodRange(p.period, p.custom); }
function periodLabel() { const p = periodState(); if (p.period === 'custom') { const r = currentRange(); return `${r.from ? fmtDate(r.from) : 'Start'} – ${r.to ? fmtDate(r.to) : 'today'}`; } return PERIODS.find(x => x[0] === p.period)[1]; }

// ---------- Charts ----------
function niceMax(v) { if (v <= 0) return 100; const p = 10 ** Math.floor(Math.log10(v)), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }

// Vertical bars on one axis; each bar has a hover tooltip and a <title> for screen readers.
// Draw at the card's real width so text stays at its true size; charts are redrawn on resize.
function chartWidth(half) {
  const main = Math.max(300, ($('main')?.clientWidth || 760) - 48), twoCols = window.innerWidth > 900;
  return Math.round((half && twoCols ? (main - 14) / 2 : main) - 42);
}
function barChart(id, items, { height = 220, avgLine = false, labelEvery = 1, caption = '', half = false } = {}) {
  if (tables[id]) return chartTable(id, items, caption);
  const W = chartWidth(half), H = height, L = 46, R = 8, T = 10, B = 28, ph = H - T - B, pw = W - L - R;
  const max = niceMax(Math.max(...items.map(i => i.value), 0)), slot = pw / Math.max(items.length, 1), bw = Math.max(3, Math.min(36, slot * 0.62));
  labelEvery = Math.max(labelEvery, Math.ceil(30 / slot));
  const y = v => T + ph - (v / max) * ph;
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = max * i / 4, yy = y(v); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="gridline"/><text x="${L - 8}" y="${yy + 4}" class="axis" text-anchor="end">${money(v, { compact: true })}</text>`; }
  items.forEach((it, i) => {
    const x = L + slot * i + (slot - bw) / 2, h = Math.max(it.value > 0 ? 2 : 0, (it.value / max) * ph), yy = T + ph - h, r = Math.min(4, bw / 2, h);
    const tip = `${it.tip || it.label}: ${money(it.value)}${it.count != null ? ` · ${it.count} txn${it.count === 1 ? '' : 's'}` : ''}`;
    g += `<g class="bar" data-tip="${esc(tip)}" ${it.go ? `data-go="${esc(it.go)}" tabindex="0" role="button"` : ''}><rect x="${L + slot * i}" y="${T}" width="${slot}" height="${ph}" class="hit"/>`;
    if (h > 0) g += `<path d="M${x},${yy + h}V${yy + r}Q${x},${yy} ${x + r},${yy}H${x + bw - r}Q${x + bw},${yy} ${x + bw},${yy + r}V${yy + h}Z" fill="${BAR}"/>`;
    g += `<title>${esc(tip)}</title></g>`;
    if (i % labelEvery === 0) g += `<text x="${L + slot * i + slot / 2}" y="${H - 9}" class="axis" text-anchor="middle">${esc(it.short || it.label)}</text>`;
  });
  // Average from the first bar with spending, so months before records began don't drag it down.
  const counted = items.slice(Math.max(0, items.findIndex(i => i.value > 0)));
  if (avgLine && counted.some(i => i.value > 0)) { const avg = counted.reduce((a, i) => a + i.value, 0) / counted.length, yy = y(avg); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="avg"/><text x="${L + 6}" y="${yy - 6}" class="axis avg-label">Average ${money(avg, { compact: true })}</text>`; }
  g += `<line x1="${L}" x2="${W - R}" y1="${T + ph}" y2="${T + ph}" class="baseline"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(caption)}">${g}</svg>`;
}
function chartTable(id, items, caption) {
  return `<table class="data-table"><caption class="sr-only">${esc(caption)}</caption><thead><tr><th>${esc(items.periodName || 'Period')}</th><th class="num">Spent</th>${items.some(i => i.count != null) ? '<th class="num">Transactions</th>' : ''}</tr></thead><tbody>${items.map(i => `<tr><td>${esc(i.tip || i.label)}</td><td class="num">${money(i.value)}</td>${i.count != null ? `<td class="num">${i.count}</td>` : ''}</tr>`).join('')}</tbody></table>`;
}
function tableToggle(id) { return `<button class="link-btn" data-table="${id}">${tables[id] ? 'Show chart' : 'Show table'}</button>`; }

// Ranked horizontal bars: identity comes from icon and label, the bar shows magnitude.
function rankList(rows, { total, empty = 'Nothing to show for this period.', limit, unit = 'txn' } = {}) {
  if (!rows.length) return `<p class="empty">${empty}</p>`;
  const top = Math.max(...rows.map(r => r.total), 1); const list = limit ? rows.slice(0, limit) : rows;
  return `<ul class="rank">${list.map(r => `<li ${r.go ? `data-go="${esc(r.go)}" tabindex="0" role="button"` : ''}><span class="rank-icon">${r.icon || '•'}</span><span class="rank-main"><span class="rank-top"><b>${esc(r.key)}</b><span class="rank-amt">${money(r.total)}</span></span><span class="meter"><span style="width:${(r.total / top * 100).toFixed(1)}%"></span></span><small>${r.count} ${unit}${r.count === 1 ? '' : 's'}${total ? ` · ${(r.total / total * 100).toFixed(1)}%` : ''}${r.extra ? ' · ' + r.extra : ''}</small></span></li>`).join('')}</ul>`;
}

// One stacked bar with a 2px surface gap between segments, plus a legend that doubles as the table.
// Entities keep a fixed colour in a fixed order, whatever the period shows.
function splitBar(list, keyFn, order, colors, goKind, label, notes = {}) {
  const groups = groupSum(list, keyFn), total = sum(list);
  if (!total) return '<p class="empty">No spending in this period.</p>';
  const ordered = order.map(m => groups.find(g => g.key === m)).filter(Boolean);
  return `<div class="stack" role="img" aria-label="${esc(label)}">${ordered.map(g => `<span style="flex:${g.total};background:${colors[g.key]}" data-tip="${esc(g.key)}: ${money(g.total)} (${(g.total / total * 100).toFixed(1)}%)"></span>`).join('')}</div>
  <ul class="legend">${ordered.map(g => `<li data-go="${esc(goKind + ':' + g.key)}" tabindex="0" role="button"><i style="background:${colors[g.key]}"></i><span>${esc(g.key)}${notes[g.key] ? `<small class="muted legend-note">${esc(notes[g.key])}</small>` : ''}</span><b>${money(g.total)}</b><small>${(g.total / total * 100).toFixed(1)}% · ${g.count}</small></li>`).join('')}</ul>`;
}
function methodSplit(list) { return splitBar(list, x => x.method || 'Other', METHODS, METHOD_COLORS, 'method', 'Spending by payment method'); }
function natureSplit(list) { return splitBar(list, natureOf, NATURES.map(n => n[0]), NATURE_COLORS, 'nature', 'Spending by nature of expense', Object.fromEntries(NATURES)); }
function placeRows(list, total) { return groupSum(list, placeOf).map(g => ({ ...g, icon: placeIcon(g.key), go: 'place:' + g.key, extra: esc(placeCategory(g.key)) })); }
function placeCategory(name) { return (PLACE_TYPES.find(p => p[0] === name) || [])[2] || ''; }

// Spending by day for short ranges, by month for longer ones.
function trendItems(list, range) {
  const start = range.from || list.map(x => x.date).sort()[0] || dateKey(new Date());
  const end = range.to || dateKey(new Date());
  const days = Math.round((parseDay(end) - parseDay(start)) / 864e5) + 1;
  if (days <= 62) {
    const byDay = new Map(groupSum(list, x => x.date).map(g => [g.key, g]));
    const items = [];
    for (let d = parseDay(start); d <= parseDay(end); d = new Date(d.getTime() + 864e5)) { const k = dateKey(d), g = byDay.get(k); items.push({ label: k, short: String(d.getDate()), tip: fmtDate(k, { weekday: 'short', day: 'numeric', month: 'short' }), value: g?.total || 0, count: g?.count || 0, go: 'day:' + k }); }
    items.periodName = 'Day';
    return { items, unit: 'day', labelEvery: days > 31 ? 7 : days > 14 ? 3 : 1 };
  }
  const months = []; for (let d = new Date(parseDay(start).getFullYear(), parseDay(start).getMonth(), 1); d <= parseDay(end); d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(monthKey(d));
  const byMonth = new Map(groupSum(list, x => x.date.slice(0, 7)).map(g => [g.key, g]));
  const items = months.map(k => ({ label: k, short: fmtMonth(k), tip: fmtMonth(k, true), value: byMonth.get(k)?.total || 0, count: byMonth.get(k)?.count || 0, go: 'month:' + k }));
  items.periodName = 'Month';
  return { items, unit: 'month', labelEvery: months.length > 18 ? 3 : months.length > 12 ? 2 : 1 };
}

let resizeTimer; window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (!$('#appShell').classList.contains('hidden')) render(); }, 150); });
// In-app notice sheet instead of the browser's alert box.
function notify(text, title = 'Hearth') { $('#noticeTitle').textContent = title; $('#noticeText').textContent = text; $('#noticeDialog').showModal(); }
function kpi(label, value, sub = '', cls = '') { return `<article class="kpi ${cls}"><p>${label}</p><h3>${value}</h3><small>${sub}</small></article>`; }
function change(cur, prev) {
  if (!prev) return '<span class="delta">No earlier data to compare</span>';
  const pct = (cur - prev) / prev * 100, up = pct > 0;
  return `<span class="delta ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(pct).toFixed(0)}% ${up ? 'more' : 'less'} than the previous period</span><small>Previous period: ${money(prev)}</small>`;
}
function itemsPreview(items) {
  if (!items?.length) return '';
  const names = items.slice(0, 4).map(i => esc(i.name) + (i.qty > 1 ? ' ×' + i.qty : '')).join(', ');
  return `<small class="items-line">🧺 ${names}${items.length > 4 ? ` +${items.length - 4} more` : ''}</small>`;
}
function txnRow(x, { selectable } = {}) {
  const place = placeOf(x);
  const meta = [esc(x.category), place !== 'Not identified' ? esc(place) : '', x.orderStore ? esc(x.orderStore) : '', esc(x.method || ''), x.account ? esc(x.account) : '', esc(x.person || 'You'), x.note ? esc(x.note) : ''].filter(Boolean).join(' · ');
  return `<div class="txn" data-id="${esc(x.id)}" role="button" tabindex="0" aria-label="Edit ${esc(x.merchant)}">${selectable ? `<input type="checkbox" class="pick" data-pick="${esc(x.id)}" ${selected.has(x.id) ? 'checked' : ''} aria-label="Select ${esc(x.merchant)}">` : ''}<div class="merchant-icon">${categoryIcon(x.category)}</div><div class="txn-main"><b>${esc(x.merchant)}</b><small>${meta}</small>${itemsPreview(x.items)}${x.tags?.length ? `<span class="chips">${x.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</span>` : ''}</div><span class="source">${({ email: 'EMAIL', order: 'ORDER', sms: 'SMS' })[x.source] || 'CASH'}</span><div class="amount">−${money(x.amount)}</div></div>`;
}
function groupedRows(list, opts) {
  let html = '', last = '';
  list.forEach(x => { if (x.date !== last) { const dayTotal = sum(list.filter(y => y.date === x.date)); html += `<div class="day"><span>${fmtDate(x.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span><span>${money(dayTotal)}</span></div>`; last = x.date; } html += txnRow(x, opts); });
  return html;
}
function card(title, body, { action = '', wide = false, cls = '' } = {}) { return `<article class="card ${wide ? 'wide' : ''} ${cls}"><div class="card-head"><h2>${title}</h2>${action}</div>${body}</article>`; }

// ---------- Overview ----------
function renderOverview() {
  const range = currentRange(), list = data.filter(x => inRange(x, range)), total = sum(list);
  const prevR = previousRange(range), prev = prevR ? sum(data.filter(x => inRange(x, prevR))) : 0;
  const days = elapsedDays(range, list), biggest = [...list].sort((a, b) => b.amount - a.amount)[0];
  const cats = groupSum(list, x => x.category), trend = trendItems(list, range);
  const thisMonth = state.period === 'this-month';
  const budgetKpi = thisMonth && settings.monthlyBudget
    ? kpi('Budget left', money(Math.max(0, settings.monthlyBudget - total)), `${(total / settings.monthlyBudget * 100).toFixed(0)}% of ${money(settings.monthlyBudget)} used`, total > settings.monthlyBudget ? 'warn' : '')
    : kpi('Top category', cats[0] ? `${categoryIcon(cats[0].key)} ${esc(cats[0].key)}` : '—', cats[0] ? `${money(cats[0].total)} · ${(cats[0].total / total * 100).toFixed(0)}%` : 'No spending yet');
  const unsorted = list.filter(x => placeOf(x) === 'Not identified').length;
  $('#view-overview').innerHTML = `
    ${unsorted ? `<a class="banner" href="#categories"><span class="banner-icon">📍</span><span><b>${unsorted} expense${unsorted === 1 ? '' : 's'} ${unsorted === 1 ? "doesn't" : "don't"} say where ${unsorted === 1 ? 'it was' : 'they were'} spent</b><small>Tell Hearth once per shop and it remembers.</small></span><span class="banner-go">Sort now ›</span></a>` : ''}
    <div class="kpis">
      ${kpi(`Spent · ${esc(periodLabel())}`, money(total), prevR ? change(total, prev) : `${list.length} transactions`, 'hero')}
      ${kpi('Transactions', list.length.toLocaleString('en-IN'), list.length ? `Average ${money(total / list.length, { round: true })} each` : '')}
      ${kpi('Daily average', money(total / days, { round: true }), `Over ${days} day${days === 1 ? '' : 's'}`)}
      ${kpi('Biggest expense', biggest ? money(biggest.amount) : '—', biggest ? `${esc(biggest.merchant)} · ${fmtDate(biggest.date, { day: 'numeric', month: 'short' })}` : '')}
      ${budgetKpi}
    </div>
    <div class="grid">
      ${card(`Spending by ${trend.unit}`, barChart('ov-trend', trend.items, { labelEvery: trend.labelEvery, avgLine: true, caption: `Spending by ${trend.unit}, ${periodLabel()}` }), { wide: true, action: tableToggle('ov-trend') })}
      ${card('Top categories', rankList(cats.map(c => ({ ...c, icon: categoryIcon(c.key), go: 'cat:' + c.key })), { total, limit: 6 }), { action: '<a class="link-btn" href="#categories">All categories →</a>' })}
      ${card('Essential vs lifestyle', natureSplit(list))}
      ${card('Where you spent', rankList(placeRows(list, total), { total, limit: 6 }), { action: '<a class="link-btn" href="#categories">All places →</a>' })}
      ${card('Payment methods', methodSplit(list))}
      ${card('Top merchants', rankList(groupSum(list, x => x.merchant).map(m => ({ ...m, icon: categoryIcon(list.find(x => x.merchant === m.key)?.category), go: 'q:' + m.key })), { total, limit: 6 }))}
      ${card('Recent transactions', list.length ? `<div class="transactions">${groupedRows([...list].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8))}</div>` : emptyState(), { action: '<a class="link-btn" href="#transactions">View all →</a>' })}
    </div>`;
}
function emptyState() { return `<div class="empty">No transactions for ${esc(periodLabel().toLowerCase())}. Connect Gmail, paste an email, or add an expense. ${data.length ? 'Or pick a longer period above.' : ''}</div>`; }

// ---------- Transactions ----------
function filteredTransactions() {
  const f = state.tx, range = periodRange(f.period, f.custom), q = f.q.trim().toLowerCase();
  const list = data.filter(x => inRange(x, range)
    && (f.category === 'all' || x.category === f.category) && (f.source === 'all' || x.source === f.source)
    && (f.method === 'all' || (x.method || 'Other') === f.method) && (f.account === 'all' || (x.account || x.bank || '') === f.account)
    && (f.person === 'all' || (x.person || 'You') === f.person) && (f.tag === 'all' || x.tags?.includes(f.tag))
    && (f.place === 'all' || placeOf(x) === f.place) && (f.nature === 'all' || natureOf(x) === f.nature)
    && (f.itemGroup === 'all' || (x.items || []).some(i => itemGroupIn(i.name, x) === f.itemGroup))
    && (f.min === '' || x.amount >= +f.min) && (f.max === '' || x.amount <= +f.max)
    && (!q || [x.merchant, x.note, x.category, placeOf(x), x.orderStore, x.message, x.vpa, x.account, x.person, ...(x.tags || []), ...(x.items || []).map(i => i.name)].join(' ').toLowerCase().includes(q)));
  const sorters = { 'date-desc': (a, b) => b.date.localeCompare(a.date) || b.amount - a.amount, 'date-asc': (a, b) => a.date.localeCompare(b.date), 'amount-desc': (a, b) => b.amount - a.amount, 'amount-asc': (a, b) => a.amount - b.amount, 'merchant': (a, b) => a.merchant.localeCompare(b.merchant) };
  return list.sort(sorters[f.sort] || sorters['date-desc']);
}
function options(values, current, allLabel) { return `<option value="all">${allLabel}</option>` + values.map(v => `<option ${v === current ? 'selected' : ''}>${esc(v)}</option>`).join(''); }
function uniq(fn) { return [...new Set(data.map(fn).filter(Boolean))].sort((a, b) => a.localeCompare(b)); }
function pageNumbers(cur, total) {
  const out = []; for (let i = 1; i <= total; i++) if (i === 1 || i === total || Math.abs(i - cur) <= 1) out.push(i); else if (out.at(-1) !== '…') out.push('…');
  return out;
}
function renderTransactions() {
  const f = state.tx, list = filteredTransactions(), total = sum(list);
  const pages = Math.max(1, Math.ceil(list.length / f.pageSize)); f.page = Math.min(Math.max(1, f.page), pages);
  const start = (f.page - 1) * f.pageSize, pageItems = list.slice(start, start + f.pageSize);
  const activeFilters = Object.entries(blankFilters()).filter(([k, v]) => f[k] !== v).length + (f.period !== 'all' ? 1 : 0);
  const allOnPage = pageItems.length && pageItems.every(x => selected.has(x.id));
  $('#view-transactions').innerHTML = `
    <div class="filters-bar ${filtersOpen ? 'open' : ''}">
      <button class="secondary small filter-toggle" id="filterToggle" aria-expanded="${filtersOpen}">Filters${activeFilters ? ` (${activeFilters})` : ''}</button>
      <input type="search" id="txSearch" placeholder="Search merchant, item, note, tag…" value="${esc(f.q)}" aria-label="Search transactions">
      <select data-f="category" aria-label="Category">${options(categoryNames(), f.category, 'All categories')}</select>
      <select data-f="place" aria-label="Type of place">${options(placeNames(), f.place, 'All types of place')}</select>
      <select data-f="nature" aria-label="Nature of expense">${options(NATURES.map(n => n[0]), f.nature, 'Essential and lifestyle')}</select>
      <select data-f="itemGroup" aria-label="Items bought">${options(itemGroupNames(), f.itemGroup, 'All items')}</select>
      <select data-f="source" aria-label="Source"><option value="all">All sources</option><option value="email" ${f.source === 'email' ? 'selected' : ''}>Email imports</option><option value="cash" ${f.source === 'cash' ? 'selected' : ''}>Added by hand</option><option value="order" ${f.source === 'order' ? 'selected' : ''}>From order emails</option><option value="sms" ${f.source === 'sms' ? 'selected' : ''}>From SMS</option></select>
      <select data-f="method" aria-label="Payment method">${options(METHODS, f.method, 'All payment methods')}</select>
      <select data-f="account" aria-label="Account">${options(uniq(x => x.account || x.bank), f.account, 'All accounts')}</select>
      <select data-f="person" aria-label="Paid by">${options(uniq(x => x.person || 'You'), f.person, 'Everyone')}</select>
      <select data-f="tag" aria-label="Tag">${options(uniq(x => null).concat([...new Set(data.flatMap(x => x.tags || []))].sort()), f.tag, 'All tags')}</select>
      <span class="amount-range"><input type="number" min="0" data-f="min" placeholder="Min ₹" value="${esc(f.min)}" aria-label="Minimum amount"><input type="number" min="0" data-f="max" placeholder="Max ₹" value="${esc(f.max)}" aria-label="Maximum amount"></span>
      <select data-f="sort" aria-label="Sort"><option value="date-desc">Newest first</option><option value="date-asc">Oldest first</option><option value="amount-desc">Highest amount</option><option value="amount-asc">Lowest amount</option><option value="merchant">Merchant A–Z</option></select>
      ${activeFilters ? `<button class="link-btn" id="clearFilters">Clear ${activeFilters} filter${activeFilters === 1 ? '' : 's'}</button>` : ''}
    </div>
    <div class="list-summary"><span><b>${list.length.toLocaleString('en-IN')}</b> transaction${list.length === 1 ? '' : 's'} · <b>${money(total)}</b> total${list.length ? ` · average ${money(total / list.length, { round: true })}` : ''} · ${esc(periodLabel())}</span><button class="secondary small" id="exportBtn">↧ Export CSV</button></div>
    ${selected.size ? `<div class="bulk"><b>${selected.size} selected</b><label>Set category<select id="bulkCategory"><option value="">Choose…</option>${categoryNames().map(c => `<option>${esc(c)}</option>`).join('')}</select></label><label>Add tag<input id="bulkTag" placeholder="Tag name"></label><button class="secondary small" id="bulkTagBtn">Add</button><button class="secondary small danger" id="bulkDelete">Delete</button><button class="link-btn" id="bulkClear">Clear selection</button></div>` : ''}
    <div class="list-head"><label class="check"><input type="checkbox" id="pickPage" ${allOnPage ? 'checked' : ''}> Select page</label><span>Date · merchant</span><span>Amount</span></div>
    <div class="transactions" id="txList">${pageItems.length ? groupedRows(pageItems, { selectable: true }) : `<div class="empty">No transactions match. ${activeFilters ? 'Try clearing the filters' : 'Try a longer period'}.</div>`}</div>
    <div class="pager">
      <label>Rows per page<select id="pageSize">${PAGE_SIZES.map(n => `<option ${n === f.pageSize ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <span class="pager-info">${list.length ? `Showing ${start + 1}–${Math.min(start + f.pageSize, list.length)} of ${list.length}` : 'Nothing to show'}</span>
      <span class="pager-btns">
        <button data-page="1" ${f.page === 1 ? 'disabled' : ''} aria-label="First page">«</button><button data-page="${f.page - 1}" ${f.page === 1 ? 'disabled' : ''}>‹ Prev</button>
        ${pageNumbers(f.page, pages).map(p => p === '…' ? '<span class="gap">…</span>' : `<button data-page="${p}" class="${p === f.page ? 'current' : ''}" ${p === f.page ? 'aria-current="page"' : ''}>${p}</button>`).join('')}
        <button data-page="${f.page + 1}" ${f.page === pages ? 'disabled' : ''}>Next ›</button><button data-page="${pages}" ${f.page === pages ? 'disabled' : ''} aria-label="Last page">»</button>
      </span>
    </div>`;
  $('[data-f="sort"]').value = f.sort;
}

// ---------- Categories ----------
function renderCategories() {
  const range = currentRange(), list = data.filter(x => inRange(x, range)), total = sum(list), days = elapsedDays(range, list);
  const groups = new Map(groupSum(list, x => x.category).map(g => [g.key, g]));
  const rows = categoryNames().map(c => groups.get(c) || { key: c, total: 0, count: 0 }).filter(g => state.showEmptyCategories || g.total > 0).sort((a, b) => b.total - a.total)
    .map(g => ({ ...g, icon: categoryIcon(g.key), go: 'cat:' + g.key, extra: g.count ? `avg ${money(g.total / g.count, { round: true })} · ${money(g.total / days, { round: true })}/day` + placeBreakdown(list.filter(x => x.category === g.key)) : '' }));
  const months = monthsBack(6), activeCats = [...new Set(data.filter(x => x.date.slice(0, 7) >= months[0]).map(x => x.category))];
  const cell = new Map(); data.forEach(x => { const m = x.date.slice(0, 7); if (m >= months[0]) cell.set(x.category + '|' + m, (cell.get(x.category + '|' + m) || 0) + +x.amount); });
  const peak = Math.max(1, ...cell.values());
  const heat = activeCats.length ? `<div class="table-scroll"><table class="heat"><thead><tr><th>Category</th>${months.map(m => `<th class="num">${fmtMonth(m)}</th>`).join('')}<th class="num">6-month avg</th></tr></thead><tbody>${activeCats.sort((a, b) => months.reduce((s, m) => s + (cell.get(b + '|' + m) || 0), 0) - months.reduce((s, m) => s + (cell.get(a + '|' + m) || 0), 0)).map(c => `<tr><td>${categoryIcon(c)} ${esc(c)}</td>${months.map(m => { const v = cell.get(c + '|' + m) || 0; return `<td class="num" style="background:rgba(40,100,79,${v ? (0.06 + 0.32 * v / peak).toFixed(2) : 0})" data-tip="${esc(c)} · ${fmtMonth(m, true)}: ${money(v)}">${v ? money(v, { compact: true }) : '–'}</td>`; }).join('')}<td class="num"><b>${money(months.reduce((s, m) => s + (cell.get(c + '|' + m) || 0), 0) / 6, { compact: true })}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No spending in the last 6 months.</p>';
  $('#view-categories').innerHTML = `<div class="grid">
    ${sortCard()}
    ${card(`Essential vs lifestyle · ${esc(periodLabel())}`, natureSplit(list), { wide: true, action: '<small class="muted">Set per expense when editing</small>' })}
    ${card(`Spending by category · ${esc(periodLabel())}`, rankList(rows, { total, empty: 'No spending in this period. Pick a longer period above.' }), { wide: true, action: `<label class="check"><input type="checkbox" id="showEmpty" ${state.showEmptyCategories ? 'checked' : ''}> Show empty categories</label>` })}
    ${card(`By type of place · ${esc(periodLabel())}`, rankList(placeRows(list, total), { total, empty: 'No spending in this period.' }), { wide: true, action: '<small class="muted">Wine shop, restaurant, quick commerce and more</small>' })}
    ${card('Category by month', heat, { wide: true, action: '<small class="muted">Darker = more spent · last 6 months</small>' })}
    ${card('Auto-categorise rules', `<p class="help">When a merchant name contains the text, the expense goes to that category. Rules apply to new imports; use “Apply to existing” for the ones you already have.</p>
      <form class="inline-form" id="ruleForm"><input name="match" placeholder="Merchant contains… e.g. swiggy" required><select name="category">${categoryNames().map(c => `<option>${esc(c)}</option>`).join('')}</select><button class="primary small">Add rule</button></form>
      ${settings.rules.length ? `<ul class="plain">${settings.rules.map((r, i) => `<li><span>“${esc(r.match)}” → ${categoryIcon(r.category)} ${esc(r.category)}${r.place ? ` · ${placeIcon(r.place)} ${esc(r.place)}` : ''}</span><button class="link-btn" data-del-rule="${i}">Remove</button></li>`).join('')}</ul><button class="secondary small" id="applyRules">Apply to existing transactions</button>` : '<p class="muted">No rules yet. You can also tick “Always put this merchant in this category” when editing an expense.</p>'}`)}
    ${card('Your categories', `<p class="help">${BUILTIN_CATEGORIES.length} built-in categories. Add your own for anything else.</p>
      <form class="inline-form" id="catForm"><input name="name" placeholder="New category name" required maxlength="30"><button class="primary small">Add category</button></form>
      ${settings.customCategories.length ? `<ul class="plain">${settings.customCategories.map((c, i) => `<li><span>🏷️ ${esc(c)}</span><button class="link-btn" data-del-cat="${i}">Remove</button></li>`).join('')}</ul>` : ''}
      <p class="row-actions"><button class="secondary small" id="recatOther">Re-check expenses in Other</button></p>
      <p class="chips wrap">${BUILTIN_CATEGORIES.map(c => `<span class="chip">${c[1]} ${esc(c[0])}</span>`).join('')}</p>`)}
  </div>`;
}

// Shops whose type of place is unknown, grouped by name: one choice sorts every past and future payment there.
function sortCard() {
  const unknown = data.filter(x => placeOf(x) === 'Not identified');
  if (!unknown.length) return '';
  const named = groupSum(unknown.filter(x => x.merchant !== 'Unnamed payee'), x => x.merchant).slice(0, 15);
  const unnamed = unknown.filter(x => x.merchant === 'Unnamed payee').length;
  const opts = `<option value="">Choose…</option>${PLACE_TYPES.map(p => `<option>${esc(p[0])}</option>`).join('')}<option>Paid to a person</option>`;
  return card('Where was this spent?', `<p class="help">${unknown.length} expense${unknown.length === 1 ? '' : 's'} ${unknown.length === 1 ? "doesn't" : "don't"} name a known kind of place. Pick one per shop: Hearth remembers it for every past and future payment there.</p>
    <ul class="sort-list">${named.map(g => { const last = unknown.filter(x => x.merchant === g.key).sort((a, b) => b.date.localeCompare(a.date))[0]; return `<li><span class="sort-main"><b>${esc(g.key)}</b><small>${g.count} payment${g.count === 1 ? '' : 's'} · ${money(g.total)}${last.vpa ? ' · ' + esc(last.vpa) : ''}</small>${last.message ? `<small class="sort-msg">${esc(last.message.split('\n\n').pop().slice(0, 140))}</small>` : ''}</span><select data-sort-place="${esc(g.key)}" aria-label="Type of place for ${esc(g.key)}">${opts}</select></li>`; }).join('')}</ul>
    ${unnamed ? `<p class="help">${unnamed} payment${unnamed === 1 ? ' went' : 's went'} to shop QR codes with no name. <button class="link-btn" data-go="q:Unnamed payee">Open them</button> and set the place on each, using the original message.</p>` : ''}`, { wide: true, cls: 'attention' });
}
function sortPlace(merchant, place) {
  const category = placeCategory(place);
  settings.rules = settings.rules.filter(r => r.match.toLowerCase() !== merchant.toLowerCase());
  settings.rules.unshift({ match: merchant, category: category || categorize(merchant), place });
  data.forEach(x => { if (x.merchant === merchant) { x.place = place; if (category && !x.categoryByHand) x.category = category; } });
  placeCache.clear(); localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); save();
}

// Top places inside one category, e.g. "Quick commerce ₹3.2k · Supermarket ₹1.1k".
function placeBreakdown(list) {
  const g = groupSum(list, placeOf).filter(p => p.key !== 'Not identified').slice(0, 3);
  return g.length > 1 || (g.length === 1 && g[0].total < sum(list)) ? ' · ' + g.map(p => `${p.key} ${money(p.total, { compact: true })}`).join(' · ') : '';
}

// ---------- Purchases ----------
function renderPurchases() {
  const range = currentRange(), list = data.filter(x => inRange(x, range)), total = sum(list);
  const withItems = list.filter(x => x.items?.length), itemSpend = sum(withItems);
  const lines = withItems.flatMap(x => x.items.map(i => ({ ...i, group: itemGroupIn(i.name, x), txn: x })));
  const groups = new Map();
  lines.forEach(i => { const g = groups.get(i.group) || { key: i.group, total: 0, count: 0 }; g.total += +i.price || 0; g.count += i.qty || 1; groups.set(i.group, g); });
  const groupRows = [...groups.values()].sort((a, b) => b.total - a.total || b.count - a.count).map(g => ({ ...g, icon: itemGroupIcon(g.key), go: 'itemgroup:' + g.key }));
  const byItem = new Map();
  lines.forEach(i => { const k = itemKey(i.name); if (!k) return; const g = byItem.get(k) || { key: i.name, total: 0, count: 0, times: new Set(), group: i.group }; g.total += +i.price || 0; g.count += i.qty || 1; g.times.add(i.txn.id); byItem.set(k, g); });
  const topItems = [...byItem.values()].sort((a, b) => b.times.size - a.times.size || b.total - a.total).slice(0, 12);
  const pend = pendingOrders();
  const itemTotal = lines.reduce((a, i) => a + (+i.price || 0), 0);
  $('#view-purchases').innerHTML = `
    <div class="kpis">
      ${kpi('Spending with item details', money(itemSpend), total ? `${(itemSpend / total * 100).toFixed(0)}% of ${money(total)} · ${withItems.length} of ${list.length} expenses` : 'No spending in this period', 'hero')}
      ${kpi('Items bought', lines.reduce((a, i) => a + (i.qty || 1), 0).toLocaleString('en-IN'), `${byItem.size} different items`)}
      ${kpi('Top item type', groupRows[0] ? `${groupRows[0].icon} ${esc(groupRows[0].key)}` : '—', groupRows[0] ? `${money(groupRows[0].total)}${itemTotal ? ` · ${(groupRows[0].total / itemTotal * 100).toFixed(0)}% of items` : ''}` : 'Add items to expenses to see this', 'textual')}
      ${kpi('Most bought item', topItems[0] ? esc(topItems[0].key) : '—', topItems[0] ? `${topItems[0].times.size} order${topItems[0].times.size === 1 ? '' : 's'} · ${money(topItems[0].total)}` : '', 'textual')}
    </div>
    <div class="grid">
      ${card(`What you bought, by type · ${esc(periodLabel())}`, rankList(groupRows, { total: itemTotal, unit: 'item', empty: 'No items yet for this period. Connect Gmail with “Also read order emails” ticked, or edit an expense and list what you bought.' }), { wide: true })}
      ${card('Most bought items', topItems.length ? `<div class="table-scroll"><table class="data-table"><thead><tr><th>Item</th><th>Type</th><th class="num">Times</th><th class="num">Quantity</th><th class="num">Spent</th></tr></thead><tbody>${topItems.map(i => `<tr data-go="${esc('q:' + i.key)}" tabindex="0" role="button"><td>${esc(i.key)}</td><td>${itemGroupIcon(i.group)} ${esc(i.group)}</td><td class="num">${i.times.size}</td><td class="num">${i.count}</td><td class="num">${i.total ? money(i.total) : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nothing yet.</p>', { wide: true })}
      ${card('Orders waiting for a payment', pend.length ? `<p class="help">Order emails with no bank transaction of the same amount within 3 days, for example cash on delivery or a missing alert. Add one as an expense, or dismiss it if the payment is already here.</p><ul class="plain orders">${pend.slice(0, 20).map(o => `<li><span><b>${esc(o.vendor ? o.store + ' · ' + o.vendor : o.store)}</b> <small class="muted">· ${fmtDate(o.date, { day: 'numeric', month: 'short' })} · ${o.items.length} item${o.items.length === 1 ? '' : 's'}</small><br><small class="muted">${esc(o.items.slice(0, 4).map(i => i.name).join(', '))}${o.items.length > 4 ? '…' : ''}</small></span><span class="order-actions"><b>${money(o.total)}</b><button class="secondary small" data-add-order="${esc(o.id)}">Add as expense</button><button class="link-btn" data-dismiss-order="${esc(o.id)}">Dismiss</button></span></li>`).join('')}</ul>` : '<p class="empty">No unmatched orders. Every order email found so far is linked to a payment.</p>')}
      ${card('How items get here', `<ul class="plain help-list"><li>📧 <span><b>Order emails:</b> Connect Gmail reads orders from Blinkit, Zepto, Swiggy and Instamart, Zomato, BigBasket, JioMart, Amazon, Flipkart and Myntra, and adds the items to the bank payment with the same amount.</span></li><li>✍️ <span><b>By hand:</b> open any expense and list what you bought, one per line, e.g. “Milk 1L x2 - 68”.</span></li><li>🔎 <span>Search finds item names on the Transactions screen, e.g. “beer” or “milk”.</span></li></ul>`)}
      ${card('Recent purchases with items', withItems.length ? `<div class="transactions">${groupedRows([...withItems].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8))}</div>` : '<p class="empty">None in this period.</p>', { wide: true })}
    </div>`;
}

// ---------- Insights ----------
function renderInsights() {
  const range = currentRange(), list = data.filter(x => inRange(x, range)), total = sum(list), days = elapsedDays(range, list);
  const months = monthsBack(12), byMonth = new Map(groupSum(data, x => x.date.slice(0, 7)).map(g => [g.key, g]));
  const monthItems = months.map(k => ({ label: k, short: fmtMonth(k), tip: fmtMonth(k, true), value: byMonth.get(k)?.total || 0, count: byMonth.get(k)?.count || 0, go: 'month:' + k })); monthItems.periodName = 'Month';
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], byWd = wd.map(() => ({ value: 0, count: 0 }));
  list.forEach(x => { const i = (parseDay(x.date).getDay() + 6) % 7; byWd[i].value += +x.amount; byWd[i].count++; });
  const wdItems = wd.map((d, i) => ({ label: d, tip: d + 'days', value: byWd[i].value, count: byWd[i].count })); wdItems.periodName = 'Weekday';
  const parts = [['1st–10th', 1, 10], ['11th–20th', 11, 20], ['21st–end', 21, 31]].map(([label, a, b]) => { const l = list.filter(x => { const d = +x.date.slice(8); return d >= a && d <= b; }); return { label, value: sum(l), count: l.length }; }); parts.periodName = 'Part of month';
  const byDay = groupSum(list, x => x.date), topDay = byDay[0];
  const spendDays = new Set(list.map(x => x.date)).size;
  const freq = [...groupSum(list, x => x.merchant)].sort((a, b) => b.count - a.count)[0];
  const recurring = recurringMerchants(data);
  const biggest = [...list].sort((a, b) => b.amount - a.amount).slice(0, 5);
  $('#view-insights').innerHTML = `
    <div class="kpis">
      ${kpi('Average transaction', list.length ? money(total / list.length, { round: true }) : '—', `${list.length} transactions · ${esc(periodLabel())}`)}
      ${kpi('Highest spending day', topDay ? money(topDay.total) : '—', topDay ? `${fmtDate(topDay.key, { weekday: 'short', day: 'numeric', month: 'short' })} · ${topDay.count} txns` : '')}
      ${kpi('No-spend days', list.length ? Math.max(0, days - spendDays) : '—', `of ${days} day${days === 1 ? '' : 's'}`)}
      ${kpi('Most frequent merchant', freq ? esc(freq.key) : '—', freq ? `${freq.count} times · ${money(freq.total)}` : '', 'textual')}
    </div>
    <div class="grid">
      ${card('Monthly spending · last 12 months', barChart('in-months', monthItems, { avgLine: true, caption: 'Monthly spending, last 12 months' }), { wide: true, action: tableToggle('in-months') })}
      ${card(`By day of week · ${esc(periodLabel())}`, barChart('in-wd', wdItems, { height: 190, half: true, caption: 'Spending by day of week' }), { action: tableToggle('in-wd') })}
      ${card(`By part of month · ${esc(periodLabel())}`, barChart('in-part', parts, { height: 190, half: true, caption: 'Spending by part of month' }), { action: tableToggle('in-part') })}
      ${card('By account', rankList(groupSum(list, x => x.account || x.bank || (x.source === 'cash' ? 'Cash' : 'Unknown')).map(g => ({ ...g, icon: g.key === 'Cash' ? '💵' : '🏦', go: g.key === 'Cash' ? 'source:cash' : 'account:' + g.key })), { total }))}
      ${card('By person', rankList(groupSum(list, x => x.person || 'You').map(g => ({ ...g, icon: '👤', go: 'person:' + g.key })), { total }))}
      ${card('Biggest expenses', biggest.length ? `<div class="transactions">${biggest.map(x => txnRow(x)).join('')}</div>` : '<p class="empty">Nothing in this period.</p>')}
      ${card('Recurring payments', recurring.length ? `<p class="help">Merchants charged in 2 or more months with a steady amount: likely subscriptions, bills or EMIs.</p><ul class="plain">${recurring.slice(0, 8).map(r => `<li data-go="q:${esc(r.key)}" tabindex="0" role="button"><span>${esc(r.key)} <small class="muted">· ${r.months} months · last ${fmtDate(r.last, { day: 'numeric', month: 'short' })}</small></span><b>${money(r.avg, { round: true })}/mo</b></li>`).join('')}</ul><p class="muted">About ${money(recurring.reduce((a, r) => a + r.avg, 0), { round: true })} a month.</p>` : '<p class="empty">No repeating payments found yet. They appear after the same merchant charges you in two different months.</p>')}
      ${card('Tags', (() => { const g = groupSum(list.flatMap(x => (x.tags || []).map(t => ({ ...x, tag: t }))), x => x.tag); return g.length ? rankList(g.map(t => ({ ...t, icon: '🏷️', go: 'tag:' + t.key })), { total }) : '<p class="empty">Tag expenses (for example “Goa trip”) to see what each plan or event cost.</p>'; })())}
    </div>`;
}

// ---------- Budgets ----------
function budgetStatus(spent, budget) {
  if (!budget) return '';
  const p = spent / budget;
  return p > 1 ? '<span class="status over">✕ Over budget</span>' : p >= 0.8 ? '<span class="status near">! Near limit</span>' : '<span class="status ok">✓ On track</span>';
}
function progress(spent, budget) { const p = budget ? Math.min(100, spent / budget * 100) : 0; return `<span class="meter budget ${spent > budget ? 'over' : spent / budget >= 0.8 ? 'near' : ''}"><span style="width:${p.toFixed(1)}%"></span></span>`; }
function renderBudgets() {
  const mk = state.budgetMonth, list = data.filter(x => x.date.startsWith(mk)), spent = sum(list);
  const [y, m] = mk.split('-').map(Number), daysInMonth = new Date(y, m, 0).getDate(), isCurrent = mk === monthKey(new Date());
  const dayNow = isCurrent ? new Date().getDate() : daysInMonth;
  // Fixed payments (rent, EMIs, subscriptions) are counted once; only everyday spending is projected forward.
  const fixed = new Set(recurringMerchants(data).map(r => r.key)), everyday = sum(list.filter(x => !fixed.has(x.merchant)));
  const projected = isCurrent ? spent + everyday / dayNow * (daysInMonth - dayNow) : spent;
  const last3 = monthsBack(3, new Date(y, m - 2, 1)), avgOf = c => last3.reduce((a, k) => a + sum(data.filter(x => x.date.startsWith(k) && (!c || x.category === c))), 0) / 3;
  const byCat = new Map(groupSum(list, x => x.category).map(g => [g.key, g.total]));
  const B = settings.monthlyBudget;
  $('#view-budgets').innerHTML = `
    <div class="month-switch"><button data-bmonth="-1" aria-label="Previous month">←</button><b>${fmtMonth(mk, true)}</b><button data-bmonth="1" aria-label="Next month">→</button></div>
    <div class="kpis">
      ${kpi(isCurrent ? 'Spent this month' : `Spent in ${fmtMonth(mk, true)}`, money(spent), B ? `${(spent / B * 100).toFixed(0)}% of ${money(B)} ${budgetStatus(spent, B)}` : 'Set a monthly budget below', 'hero')}
      ${kpi('Left to spend', B ? money(B - spent) : '—', B && isCurrent ? `${money(Math.max(0, B - spent) / Math.max(1, daysInMonth - dayNow + 1), { round: true })} a day for ${daysInMonth - dayNow + 1} days` : '')}
      ${kpi(isCurrent ? 'Projected month end' : 'Month total', money(projected, { round: true }), isCurrent ? `Everyday spending ${money(everyday / dayNow, { round: true })}/day; fixed payments counted once` : '', B && projected > B ? 'warn' : '')}
      ${kpi('3-month average', money(avgOf(), { round: true }), `${fmtMonth(last3[0])} – ${fmtMonth(last3[2])}`)}
    </div>
    <div class="grid">
      ${card('Monthly budget', `<form class="inline-form" id="totalBudgetForm"><label>Total for every month (₹)<input type="number" min="0" step="100" name="total" value="${B || ''}" placeholder="e.g. 50000"></label><button class="primary small">Save</button></form>${B ? progress(spent, B) : ''}`, { wide: true })}
      ${card('Category budgets', `<div class="table-scroll"><table class="budget-table"><thead><tr><th>Category</th><th class="num">Budget (₹)</th><th class="num">Spent</th><th>Progress</th><th class="num">3-mo avg</th></tr></thead><tbody>${categoryNames().filter(c => settings.budgets[c] || byCat.get(c) || avgOf(c)).map(c => { const b = settings.budgets[c] || 0, s = byCat.get(c) || 0; return `<tr><td>${categoryIcon(c)} ${esc(c)}</td><td class="num"><input type="number" min="0" step="100" data-budget="${esc(c)}" value="${b || ''}" placeholder="—" aria-label="Budget for ${esc(c)}"></td><td class="num">${money(s)}</td><td>${b ? progress(s, b) + budgetStatus(s, b) : '<span class="muted">No budget</span>'}</td><td class="num">${money(avgOf(c), { round: true })}</td></tr>`; }).join('') || '<tr><td colspan="5" class="empty">No spending yet to budget for.</td></tr>'}</tbody></table></div>
        <div class="row-actions"><button class="secondary small" id="suggestBudgets">Fill empty budgets with 3-month averages</button><button class="link-btn" id="clearBudgets">Clear category budgets</button></div>`, { wide: true })}
    </div>`;
}

// ---------- Render ----------
function render() {
  if (!VIEWS[state.view]) state.view = 'overview';
  $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'view-' + state.view));
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.view === state.view));
  $('#pageTitle').textContent = VIEWS[state.view]; $('#pageEyebrow').textContent = EYEBROWS[state.view];
  const p = periodState();
  $('.period').classList.toggle('hidden', state.view === 'budgets');
  $('#period').value = p.period;
  $('#customRange').classList.toggle('hidden', state.view === 'budgets' || p.period !== 'custom');
  $('#rangeFrom').value = p.custom.from || ''; $('#rangeTo').value = p.custom.to || '';
  ({ overview: renderOverview, transactions: renderTransactions, categories: renderCategories, purchases: renderPurchases, insights: renderInsights, budgets: renderBudgets })[state.view]();
  persistUI();
}
function fillSelect(sel, values, current) { sel.innerHTML = values.map(v => `<option ${v === current ? 'selected' : ''}>${esc(v)}</option>`).join(''); }

// ---------- Navigation and drill-down ----------
function go(target) {
  // target like "cat:Dining", "q:SWIGGY", "method:UPI", "day:2026-12-01", "month:2026-11"
  const i = target.indexOf(':'), kind = target.slice(0, i), val = target.slice(i + 1);
  const keepPeriod = { period: periodState().period, custom: { ...periodState().custom } };
  Object.assign(state.tx, blankFilters(), keepPeriod, { page: 1 });
  if (kind === 'cat') state.tx.category = val;
  else if (kind === 'q') state.tx.q = val;
  else if (kind === 'method') state.tx.method = val;
  else if (kind === 'account') state.tx.account = val;
  else if (kind === 'person') state.tx.person = val;
  else if (kind === 'tag') state.tx.tag = val;
  else if (kind === 'source') state.tx.source = val;
  else if (kind === 'place') state.tx.place = val;
  else if (kind === 'nature') state.tx.nature = val;
  else if (kind === 'itemgroup') state.tx.itemGroup = val;
  else if (kind === 'day') Object.assign(state.tx, { period: 'custom', custom: { from: val, to: val } });
  else if (kind === 'month') { const [y, m] = val.split('-').map(Number); Object.assign(state.tx, { period: 'custom', custom: { from: val + '-01', to: dateKey(new Date(y, m, 0)) } }); }
  location.hash = '#transactions';
}
function routeFromHash() {
  // The iPhone Shortcut opens Hearth at #sms=<message>. The fragment never reaches the server; it is cleared at once.
  if (location.hash.startsWith('#sms=')) {
    const text = decodeURIComponent(location.hash.slice(5).replace(/\+/g, ' '));
    history.replaceState(null, '', location.pathname + '#transactions');
    state.view = 'transactions'; render();
    if (!messageToExpense(text, 'sms')) notify('Hearth could not find an amount in that message.', 'Message not added');
    return;
  }
  state.view = (location.hash.slice(1) || 'overview').split('?')[0]; render(); window.scrollTo({ top: 0 });
}
window.addEventListener('hashchange', routeFromHash);

document.addEventListener('click', e => {
  const t = e.target;
  const goEl = t.closest('[data-go]'); if (goEl) { go(goEl.dataset.go); return; }
  const tbl = t.closest('[data-table]'); if (tbl) { tables[tbl.dataset.table] = !tables[tbl.dataset.table]; render(); return; }
  if (t.matches('.pick')) { t.checked ? selected.add(t.dataset.pick) : selected.delete(t.dataset.pick); render(); return; }
  const row = t.closest('.txn[data-id]'); if (row && !t.closest('.pick')) { openExpenseDialog(data.find(x => x.id === row.dataset.id)); return; }
  const pg = t.closest('[data-page]'); if (pg && !pg.disabled) { state.tx.page = +pg.dataset.page; render(); $('#view-transactions').scrollIntoView({ block: 'start' }); return; }
  const bm = t.closest('[data-bmonth]'); if (bm) { const [y, m] = state.budgetMonth.split('-').map(Number); state.budgetMonth = monthKey(new Date(y, m - 1 + +bm.dataset.bmonth, 1)); render(); return; }
  if (t.dataset.addOrder) { addOrderAsExpense(t.dataset.addOrder); return; }
  if (t.dataset.dismissOrder) { dismissOrder(t.dataset.dismissOrder); return; }
  if (t.dataset.delRule != null) { settings.rules.splice(+t.dataset.delRule, 1); saveSettings(); return; }
  if (t.dataset.delCat != null) { const name = settings.customCategories[+t.dataset.delCat], used = data.filter(x => x.category === name).length; if (used && !confirm(`${used} expense${used === 1 ? ' uses' : 's use'} “${name}”. Remove the category and move ${used === 1 ? 'it' : 'them'} to Other?`)) return; data.forEach(x => { if (x.category === name) x.category = 'Other'; }); settings.customCategories.splice(+t.dataset.delCat, 1); localStorage.setItem(KEY, JSON.stringify(data)); saveSettings(); return; }
  switch (t.id) {
    case 'filterToggle': filtersOpen = !filtersOpen; render(); break;
    case 'clearFilters': Object.assign(state.tx, blankFilters(), { period: 'all', custom: {}, page: 1 }); render(); break;
    case 'exportBtn': exportCSV(filteredTransactions()); break;
    case 'bulkClear': selected.clear(); render(); break;
    case 'bulkDelete': {
      const items = data.filter(x => selected.has(x.id)); if (!items.length || !confirm(`Delete ${items.length} expense${items.length === 1 ? '' : 's'} (${money(sum(items))})? This can't be undone.`)) break;
      const gm = items.map(x => x.gmailId).filter(Boolean); if (gm.length) localStorage.setItem(DISMISSED_KEY, JSON.stringify([...new Set([...dismissedGmailIds(), ...gm])]));
      data = data.filter(x => !selected.has(x.id)); selected.clear(); save(); break;
    }
    case 'bulkTagBtn': { const tag = $('#bulkTag').value.trim(); if (!tag) break; data.forEach(x => { if (selected.has(x.id) && !x.tags.includes(tag)) x.tags.push(tag); }); save(); break; }
    case 'recatOther': { const n = recategorizeOther(); save(); notify(n ? `Moved ${n} expense${n === 1 ? '' : 's'} out of Other.` : 'No expense in Other matched a category.'); break; }
    case 'applyRules': { const n = applyRulesToAll(); save(); notify(n ? `Moved ${n} expense${n === 1 ? '' : 's'} to the categories your rules give.` : 'All expenses already match your rules.'); break; }
    case 'suggestBudgets': {
      const [y, m] = state.budgetMonth.split('-').map(Number), last3 = monthsBack(3, new Date(y, m - 2, 1));
      categoryNames().forEach(c => { if (settings.budgets[c]) return; const avg = last3.reduce((a, k) => a + sum(data.filter(x => x.date.startsWith(k) && x.category === c)), 0) / 3; if (avg > 0) settings.budgets[c] = Math.ceil(avg / 100) * 100; });
      saveSettings(); break;
    }
    case 'clearBudgets': if (confirm('Clear every category budget?')) { settings.budgets = {}; saveSettings(); } break;
  }
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-go], .txn[data-id]')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.f) { state.tx[t.dataset.f] = t.value; state.tx.page = 1; render(); return; }
  if (t.dataset.sortPlace && t.value) { sortPlace(t.dataset.sortPlace, t.value); return; }
  if (t.dataset.budget) { const v = Math.max(0, +t.value || 0); if (v) settings.budgets[t.dataset.budget] = v; else delete settings.budgets[t.dataset.budget]; saveSettings(); return; }
  if (t.id === 'pageSize') { state.tx.pageSize = +t.value; state.tx.page = 1; render(); }
  if (t.id === 'pickPage') { $$('#txList .pick').forEach(c => t.checked ? selected.add(c.dataset.pick) : selected.delete(c.dataset.pick)); render(); }
  if (t.id === 'showEmpty') { state.showEmptyCategories = t.checked; render(); }
  if (t.id === 'bulkCategory' && t.value) { data.forEach(x => { if (selected.has(x.id)) x.category = t.value; }); save(); }
  if (t.id === 'period') { const p = periodState(); p.period = t.value; if (state.view === 'transactions') state.tx.page = 1; render(); }
  if (t.id === 'rangeFrom' || t.id === 'rangeTo') { const p = periodState(); p.custom = { from: $('#rangeFrom').value, to: $('#rangeTo').value }; state.tx.page = 1; render(); }
});
let searchTimer;
document.addEventListener('input', e => {
  if (e.target.id === 'txSearch') { clearTimeout(searchTimer); searchTimer = setTimeout(() => { const pos = e.target.selectionStart; state.tx.q = e.target.value; state.tx.page = 1; render(); const s = $('#txSearch'); s.focus(); s.setSelectionRange(pos, pos); }, 250); }
});
document.addEventListener('submit', e => {
  const f = e.target;
  if (f.id === 'ruleForm') { e.preventDefault(); const match = f.match.value.trim(); if (!match) return; settings.rules = settings.rules.filter(r => r.match.toLowerCase() !== match.toLowerCase()); settings.rules.unshift({ match, category: f.category.value }); saveSettings(); }
  if (f.id === 'catForm') { e.preventDefault(); const name = f.name.value.trim(); if (!name || categoryNames().some(c => c.toLowerCase() === name.toLowerCase())) { notify('That category already exists.'); return; } settings.customCategories.push(name); saveSettings(); }
  if (f.id === 'totalBudgetForm') { e.preventDefault(); settings.monthlyBudget = Math.max(0, +f.total.value || 0); saveSettings(); }
});

// Tooltip for any element with data-tip (chart bars, stacked segments, heat cells).
const tip = $('#tooltip');
function showTip(el, x, y) { tip.textContent = el.dataset.tip; tip.classList.remove('hidden'); const r = tip.getBoundingClientRect(); tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + 'px'; tip.style.top = Math.max(8, y - r.height - 12) + 'px'; }
document.addEventListener('mousemove', e => { const el = e.target.closest?.('[data-tip]'); if (el) showTip(el, e.clientX, e.clientY); else tip.classList.add('hidden'); });
document.addEventListener('focusin', e => { const el = e.target.closest?.('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); showTip(el, r.left + r.width / 2, r.top); } });
document.addEventListener('focusout', () => tip.classList.add('hidden'));

function exportCSV(list) {
  const rows = [['Date', 'Merchant', 'Amount INR', 'Category', 'Payment method', 'Account', 'Paid by', 'Tags', 'Source', 'Note', 'Type of place', 'Nature', 'Items', 'Original message'], ...list.map(x => [x.date, x.merchant, x.amount, x.category, x.method || '', x.account || '', x.person || '', (x.tags || []).join('; '), x.source, x.note || '', placeOf(x), natureOf(x), (x.items || []).map(i => i.name + (i.qty > 1 ? ' x' + i.qty : '') + (i.price ? ' ₹' + i.price : '')).join('; '), x.message || ''])];
  const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `hearth-expenses-${dateKey(new Date())}.csv`; a.click(); URL.revokeObjectURL(a.href);
}

// ---------- Add / edit dialog ----------
function openExpenseDialog(x) {
  const form = $('#cashForm'); form.reset();
  fillSelect($('#cashCategory'), categoryNames(), x?.category || 'Groceries'); fillSelect($('#cashMethod'), METHODS, x?.method || 'Cash');
  const autoPlace = x ? detectPlace(x.merchant, x.category, x.method) : '';
  $('#cashPlace').innerHTML = `<option value="">Automatic${autoPlace ? ` (${esc(autoPlace)})` : ''}</option>` + placeNames().map(p => `<option ${p === x?.place ? 'selected' : ''}>${esc(p)}</option>`).join('');
  $('#cashNature').innerHTML = `<option value="">Automatic${x ? ` (${esc(CATEGORY_NATURE[x.category] || 'Other')})` : ', from category'}</option>` + NATURES.map(n => `<option ${n[0] === x?.nature ? 'selected' : ''}>${esc(n[0])}</option>`).join('');
  form.elements.id.value = x?.id || '';
  $('#cashEyebrow').textContent = x ? (x.source === 'email' ? 'EMAIL IMPORT' : 'MANUAL ENTRY') : 'MANUAL ENTRY';
  $('#cashTitle').textContent = x ? 'Edit expense' : 'Add an expense'; $('#cashSave').textContent = x ? 'Save changes' : 'Save expense';
  $('#deleteTxn').classList.toggle('hidden', !x);
  form.dataset.extra = '';
  showMessage(x?.message);
  if (x) { for (const k of ['merchant', 'amount', 'date', 'person', 'note', 'account']) form.elements[k].value = x[k] ?? ''; form.elements.tags.value = (x.tags || []).join(', '); form.elements.items.value = itemsText(x.items); }
  else { form.elements.date.value = dateKey(new Date()); form.elements.person.value = currentUserName(); }
  $('#cashDialog').showModal();
}
function showMessage(text) { $('#msgBox').classList.toggle('hidden', !text); $('#msgText').textContent = text || ''; $('#msgBox').open = false; }
$('#cashBtn').onclick = () => openExpenseDialog();
// Picking a category for a new expense from its name, until the user chooses one themselves.
$('#cashForm').elements.merchant.addEventListener('change', e => { const f = $('#cashForm'); if (!f.elements.id.value) { const c = categorize(e.target.value); if (c !== 'Other') f.elements.category.value = c; } });
$('#cashForm').onsubmit = e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const fields = { merchant: f.get('merchant').trim(), amount: +f.get('amount'), date: f.get('date'), category: f.get('category'), method: f.get('method'), account: f.get('account').trim(), person: f.get('person') || 'You', note: f.get('note'), tags: f.get('tags').split(',').map(s => s.trim()).filter(Boolean), place: f.get('place') || undefined, nature: f.get('nature') || undefined, items: parseItems(f.get('items')) };
  const existing = f.get('id') && data.find(x => x.id === f.get('id'));
  if (existing) { if (existing.category !== fields.category) fields.categoryByHand = true; Object.assign(existing, fields); if (!fields.place) delete existing.place; if (!fields.nature) delete existing.nature; }
  else { const extra = JSON.parse(e.target.dataset.extra || '{}'); data.push({ id: crypto.randomUUID(), ...fields, categoryByHand: true, source: 'cash', ...extra }); }
  if (f.get('makeRule') && fields.merchant) { settings.rules = settings.rules.filter(r => r.match.toLowerCase() !== fields.merchant.toLowerCase()); settings.rules.unshift({ match: fields.merchant, category: fields.category, ...(fields.place ? { place: fields.place } : {}) }); localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); placeCache.clear(); }
  $('#cashDialog').close(); save();
};
$('#deleteTxn').onclick = () => {
  const id = $('#cashForm').elements.id.value, x = data.find(t => t.id === id); if (!x) return;
  if (!confirm(`Delete “${x.merchant}” (${money(x.amount)}, ${x.date})? This can't be undone.`)) return;
  data = data.filter(t => t.id !== id); selected.delete(id);
  if (x.gmailId) localStorage.setItem(DISMISSED_KEY, JSON.stringify([...new Set([...dismissedGmailIds(), x.gmailId])]));
  $('#cashDialog').close(); save();
};

// ---------- Paste an email ----------
$('#importBtn').onclick = () => { $('#importForm').reset(); $('#detected').innerHTML = ''; $('#importDialog').showModal(); };
$('#emlFile').onchange = async e => { if (e.target.files[0]) $('#importForm [name=email]').value = await e.target.files[0].text(); };
// A pasted bank SMS or email (or one sent in by the iPhone Shortcut) opens the expense form filled in, to check and save.
function messageToExpense(t, source) {
  const amount = findAmount(t); if (!amount) return false;
  const vpa = findVpa(t), merchant = extractMerchant('', t, '') || 'Unnamed payee', method = detectMethod(t);
  openExpenseDialog();
  const f = $('#cashForm');
  f.elements.merchant.value = merchant; f.elements.amount.value = amount; f.elements.date.value = parseEmailDate(t) || dateKey(new Date());
  f.elements.category.value = categorize(merchant, t); f.elements.method.value = method === 'Other' ? 'UPI' : method;
  f.elements.account.value = detectAccount(t, detectBank(t, ALL_BANKS) === 'Bank' ? '' : detectBank(t, ALL_BANKS)).trim();
  f.dataset.extra = JSON.stringify({ source, vpa, message: t.trim().slice(0, 1200) });
  showMessage(t.trim());
  $('#cashEyebrow').textContent = (source === 'sms' ? 'FROM SMS' : 'FROM PASTED MESSAGE') + ' · CHECK AND SAVE';
  return true;
}
$('#parseBtn').onclick = () => {
  const t = $('#importForm [name=email]').value; if (!t.trim()) { $('#detected').textContent = 'Paste a message or choose an .eml file first.'; return; }
  const sms = t.length < 600 && !/^(?:from|subject|received):/im.test(t);
  $('#importDialog').close();
  if (!messageToExpense(t, sms ? 'sms' : 'cash')) { $('#importDialog').showModal(); $('#detected').textContent = 'Could not find an amount. Check the message text.'; }
};
$('#clipBtn').onclick = async () => {
  try { const t = await navigator.clipboard.readText(); if (t.trim()) $('#importForm [name=email]').value = t; else $('#detected').textContent = 'The clipboard is empty.'; }
  catch { $('#detected').textContent = 'This browser did not allow reading the clipboard. Long-press the box above and choose Paste.'; }
};

// ---------- Google sign-in and Gmail ----------
const GOOGLE_CLIENT_ID = '965037199193-cgt7b7jhh00upv8r5bibaniessakiqrm.apps.googleusercontent.com';
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const googleScript = document.createElement('script'); googleScript.src = 'https://accounts.google.com/gsi/client'; googleScript.async = true; document.head.appendChild(googleScript);
googleScript.onload = () => { google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogleLogin }); google.accounts.id.renderButton($('#googleLoginButton'), { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', width: Math.min(350, window.innerWidth - 72) }); };
function showUser(name) { $('.household .avatar').textContent = (name || 'H')[0].toUpperCase(); $('.household b').textContent = name || 'Home'; }
$('#accountBtn').onclick = () => {
  let u = {}; try { u = JSON.parse(sessionStorage.getItem('hearth-google-login')) || {}; } catch {}
  $('#acctAvatar').textContent = (u.name || 'H')[0].toUpperCase(); $('#acctName').textContent = u.name || 'Home'; $('#acctEmail').textContent = u.email || 'Signed in with Google';
  $('#acctCount').textContent = `${data.length.toLocaleString('en-IN')} expense${data.length === 1 ? '' : 's'} stored on this device`;
  $('#accountDialog').showModal();
};
function signOut(wipe) {
  if (wipe) {
    if (!confirm(`Remove all ${data.length} expenses, budgets, rules and orders from this device? This can't be undone. Export a CSV first if you want a copy.`)) return;
    [KEY, SETTINGS_KEY, DISMISSED_KEY, ORDERS_KEY, UI_KEY].forEach(k => localStorage.removeItem(k)); data = []; orders = [];
  }
  sessionStorage.removeItem('hearth-google-login');
  try { google.accounts.id.disableAutoSelect(); } catch {}
  $('#accountDialog').close(); $('#appShell').classList.add('hidden'); $('#loginGate').classList.remove('hidden');
  history.replaceState(null, '', location.pathname);
}
$('#signOutBtn').onclick = () => signOut(false);
$('#wipeBtn').onclick = () => signOut(true);
function enterApp() { $('#appShell').classList.remove('hidden'); $('#loginGate').classList.add('hidden'); routeFromHash(); }
function onGoogleLogin(response) {
  try {
    const payload = JSON.parse(atob(response.credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    const name = payload.given_name || payload.name || 'Home';
    sessionStorage.setItem('hearth-google-login', JSON.stringify({ name, email: payload.email || '' }));
    showUser(name); enterApp(); $('#gmailDialog').showModal();
  } catch { notify('Could not complete Google sign-in. Please try again.'); }
}
$('#gmailBtn').onclick = () => { if (!sessionStorage.getItem('hearth-google-login')) { $('#loginGate').classList.remove('hidden'); return; } $('#gmailDialog').showModal(); };
$('#bankSelect').onchange = () => $('#customBankWrap').classList.toggle('hidden', $('#bankSelect').value !== 'Other (enter below)');
$('#gmailConsent').onclick = () => {
  const selectedBank = $('#bankSelect').value, bank = selectedBank === 'Other (enter below)' ? $('#customBank').value.trim() : selectedBank;
  if (!bank) { notify('Choose or enter a bank name first.'); return; }
  if (!window.google?.accounts?.oauth2) { notify('Google sign-in is still loading. Please try again.'); return; }
  google.accounts.oauth2.initTokenClient({ client_id: GOOGLE_CLIENT_ID, scope: GMAIL_SCOPE, callback: async response => {
    if (response.error) { notify('Google permission was not granted: ' + response.error); return; }
    $('#gmailDialog').close();
    GMAIL_DAYS = +$('#gmailDays').value || 90;
    notify('Reading your bank emails. This can take a minute for several months.', 'Importing…');
    let msg = await importGmail(response.access_token, bank);
    if ($('#readOrders').checked) msg += '\n\n' + await importOrders(response.access_token);
    $('#noticeDialog').close(); notify(msg, 'Import finished');
  } }).requestAccessToken({ prompt: 'consent' });
};

// ---------- Start ----------
fillSelect($('#period'), [], ''); $('#period').innerHTML = PERIODS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
if (matchOrders()) localStorage.setItem(KEY, JSON.stringify(data));
try { const user = JSON.parse(sessionStorage.getItem('hearth-google-login')); if (user) { showUser(user.name); enterApp(); } } catch {}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
