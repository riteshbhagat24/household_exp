// Data, storage and calculations shared by the screens (ui.js) and the Gmail import (gmail.js).
// Everything is kept in this browser's localStorage.

const KEY = 'hearth-transactions-v1';
const SETTINGS_KEY = 'hearth-settings-v1';
const DISMISSED_KEY = 'hearth-dismissed-gmail-v1';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

function readJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

let data = readJSON(KEY, []);
let settings = Object.assign({ customCategories: [], rules: [], budgets: {}, monthlyBudget: 0 }, readJSON(SETTINGS_KEY, {}));

// Older records may lack fields added later.
data.forEach(x => {
  x.tags = Array.isArray(x.tags) ? x.tags : [];
  if (!x.method) x.method = x.source === 'cash' ? 'Cash' : 'Other';
  if (!x.bank && x.source === 'email') x.bank = (x.note || '').replace(/ email$/, '') || 'Bank';
});

function save() {
  localStorage.setItem(KEY, JSON.stringify(data));
  if (typeof render === 'function') render();
}
function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  if (typeof render === 'function') render();
}
function dismissedGmailIds() { return readJSON(DISMISSED_KEY, []); }
function currentUserName() {
  try { return JSON.parse(sessionStorage.getItem('hearth-google-login') || '{}').name || 'You'; } catch { return 'You'; }
}

// ---------- Formatting ----------
function esc(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function money(n, opts = {}) {
  const v = Number(n) || 0;
  if (opts.compact && Math.abs(v) >= 1e5) return '₹' + (v / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + 'L';
  if (opts.compact && Math.abs(v) >= 1e3) return '₹' + (v / 1e3).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + 'k';
  // Averages and projections are shown in whole rupees; actual amounts keep their paise.
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: opts.round || opts.compact ? 0 : 2 });
}
function dateKey(d) {
  d = new Date(d);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function monthKey(d) { return dateKey(d).slice(0, 7); }
function parseDay(s) { return new Date(s + 'T12:00:00'); }
function fmtDate(s, opts = { day: 'numeric', month: 'short', year: 'numeric' }) { return parseDay(s).toLocaleDateString('en-IN', opts); }
function fmtMonth(key, long) { return new Date(key + '-01T12:00:00').toLocaleDateString('en-IN', { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit' }); }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// Indian emails write dates as DD/MM/YYYY or "18 Dec 2026".
function parseEmailDate(t) {
  let m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/), d, mo, y;
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else if ((m = t.match(/\b(\d{1,2})[\s-]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]*(\d{2}|\d{4})\b/i))) { d = +m[1]; mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; y = +m[3]; }
  else return null;
  if (y < 100) y += 2000;
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? dateKey(dt) : null;
}

// ---------- Categories ----------
// The first eight names are the original ones, kept so existing records stay valid.
const BUILTIN_CATEGORIES = [
  ['Groceries', '🥬'], ['Dining', '🍽️'], ['Transport', '🛺'], ['Home', '🏠'], ['Shopping', '🛍️'], ['Health', '🩺'], ['Utilities', '💡'],
  ['Fuel', '⛽'], ['Rent', '🔑'], ['Entertainment', '🎬'], ['Subscriptions', '📺'], ['Travel', '✈️'], ['Education', '🎓'],
  ['EMI & Loans', '🏦'], ['Insurance', '🛡️'], ['Personal care', '💇'], ['Gifts & Donations', '🎁'], ['Investments', '📈'],
  ['Kids', '🧸'], ['Pets', '🐾'], ['Transfers', '🔁'], ['Other', '🧾'],
];
function allCategories() {
  const names = BUILTIN_CATEGORIES.map(c => c[0]);
  return [...BUILTIN_CATEGORIES.slice(0, -1), ...settings.customCategories.filter(c => !names.includes(c)).map(c => [c, '🏷️']), BUILTIN_CATEGORIES.at(-1)];
}
function categoryNames() { return allCategories().map(c => c[0]); }
function categoryIcon(name) { return (allCategories().find(c => c[0] === name) || [0, '🧾'])[1]; }

// Built-in merchant keywords; the user's own rules (settings.rules) are checked first.
const KEYWORD_CATEGORIES = [
  ['Dining', /swiggy|zomato|restaurant|cafe|café|food|pizza|domino|kfc|mcdonald|burger|starbucks|chai|biryani|eatsure|bakery/i],
  ['Groceries', /grocery|supermarket|bigbasket|big basket|blinkit|zepto|instamart|dmart|d-mart|kirana|reliance smart|reliance fresh|more retail|spencer|jiomart|nature'?s basket|grofers|vegetable/i],
  ['Fuel', /petrol|fuel|diesel|indian oil|iocl|bharat petroleum|bpcl|hpcl|hindustan petroleum|shell /i],
  ['Travel', /irctc|makemytrip|goibibo|yatra|cleartrip|indigo|air india|vistara|akasa|spicejet|oyo|airbnb|booking\.com|agoda|hotel|redbus/i],
  ['Transport', /uber|ola|rapido|metro|fastag|parking|toll|namma yatri|bluesmart/i],
  ['Subscriptions', /netflix|spotify|hotstar|jiocinema|prime video|amazon prime|youtube|apple\.com|google one|sonyliv|zee5|icloud|chatgpt|openai/i],
  ['Entertainment', /bookmyshow|pvr|inox|cinepolis|district|game|steam|playstation/i],
  ['Utilities', /electricity|bescom|msedcl|tata power|adani electricity|broadband|airtel|jio|vodafone|\bvi\b|bsnl|act fibernet|gas bill|indane|lpg|water bill|recharge|dth|tata play/i],
  ['Health', /apollo|pharmeasy|1mg|netmeds|medplus|hospital|clinic|pharmacy|chemist|diagnostic|pathlab|path labs|practo|cult\.?fit|gym/i],
  ['Insurance', /insurance|lic |policybazaar|hdfc ergo|icici lombard|star health|acko|digit insurance/i],
  ['EMI & Loans', /\bemi\b|loan|bajaj finserv|home credit/i],
  ['Investments', /zerodha|groww|upstox|kuvera|\bsip\b|mutual fund|coin by|smallcase|nps/i],
  ['Education', /school|college|university|udemy|coursera|byju|unacademy|tuition|school fees/i],
  ['Personal care', /salon|spa|urban company|urbanclap|nykaa|parlour|barber/i],
  ['Rent', /\brent\b|nobroker|housing\.com|landlord/i],
  ['Shopping', /amazon|flipkart|myntra|ajio|meesho|tata cliq|croma|reliance digital|decathlon|ikea|lifestyle|pantaloons|westside|zudio|h&m|uniqlo/i],
  ['Gifts & Donations', /donation|charity|gift|ferns|giveindia|temple/i],
];
function categorize(merchant, text = '') {
  const m = String(merchant || '').toLowerCase();
  const rule = settings.rules.find(r => r.match && m.includes(r.match.toLowerCase()));
  if (rule) return rule.category;
  const hay = merchant + ' ' + text;
  return (KEYWORD_CATEGORIES.find(([, re]) => re.test(merchant)) || KEYWORD_CATEGORIES.find(([, re]) => re.test(hay)) || ['Other'])[0];
}
function applyRulesToAll() {
  let changed = 0;
  data.forEach(x => {
    const rule = settings.rules.find(r => r.match && String(x.merchant).toLowerCase().includes(r.match.toLowerCase()));
    if (rule && x.category !== rule.category) { x.category = rule.category; changed++; }
  });
  return changed;
}

// ---------- Payment method and account ----------
const METHODS = ['UPI', 'Credit card', 'Debit card', 'Bank transfer', 'ATM cash', 'Cash', 'Other'];
function detectMethod(text) {
  const t = String(text);
  if (/credit card/i.test(t)) return 'Credit card';
  if (/\bUPI\b|\bVPA\b/i.test(t)) return 'UPI';
  if (/debit card|\bPOS\b/i.test(t)) return 'Debit card';
  if (/\bATM\b|cash withdrawal/i.test(t)) return 'ATM cash';
  if (/\b(NEFT|IMPS|RTGS)\b|fund transfer|net ?banking/i.test(t)) return 'Bank transfer';
  return 'Other';
}
function detectAccount(text, bank) {
  const m = String(text).match(/(?:ending(?: with)?|card no\.?|a\/c(?: no\.?)?|acct|account(?: no\.?)?|card)\s*(?:[xX*]+\s*)?(\d{4})\b/i) || String(text).match(/[xX*]{2,}\s*(\d{3,4})\b/);
  return m ? `${bank || 'Bank'} ••${m[1].slice(-4)}` : (bank || '');
}

// ---------- Periods ----------
const PERIODS = [
  ['this-month', 'This month'], ['last-month', 'Last month'], ['last-3', 'Last 3 months'], ['last-6', 'Last 6 months'],
  ['this-year', 'This year'], ['last-12', 'Last 12 months'], ['all', 'All time'], ['custom', 'Custom range'],
];
// Returns {from, to} as YYYY-MM-DD (inclusive), or nulls for all time.
function periodRange(p, custom = {}) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const r = (a, b) => ({ from: dateKey(a), to: dateKey(b) });
  switch (p) {
    case 'this-month': return r(new Date(y, m, 1), new Date(y, m + 1, 0));
    case 'last-month': return r(new Date(y, m - 1, 1), new Date(y, m, 0));
    case 'last-3': return r(new Date(y, m - 2, 1), new Date(y, m + 1, 0));
    case 'last-6': return r(new Date(y, m - 5, 1), new Date(y, m + 1, 0));
    case 'this-year': return r(new Date(y, 0, 1), new Date(y, 11, 31));
    case 'last-12': return r(new Date(y, m - 11, 1), new Date(y, m + 1, 0));
    case 'custom': return { from: custom.from || null, to: custom.to || null };
    default: return { from: null, to: null };
  }
}
// The equal-length window just before a range, for "vs previous period".
function previousRange({ from, to }) {
  if (!from || !to) return null;
  const a = parseDay(from), b = parseDay(to), days = Math.round((b - a) / 864e5) + 1;
  const isWholeMonths = a.getDate() === 1 && new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate() === b.getDate();
  if (isWholeMonths) {
    const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1;
    return { from: dateKey(new Date(a.getFullYear(), a.getMonth() - months, 1)), to: dateKey(new Date(a.getFullYear(), a.getMonth(), 0)) };
  }
  return { from: dateKey(new Date(a.getTime() - days * 864e5)), to: dateKey(new Date(a.getTime() - 864e5)) };
}
function inRange(x, { from, to }) { return (!from || x.date >= from) && (!to || x.date <= to); }
// Days of a range that have happened (for daily averages); all time uses first record to today.
function elapsedDays({ from, to }, list) {
  const today = dateKey(new Date());
  const start = from || list.map(x => x.date).sort()[0] || today;
  const end = !to || to > today ? today : to;
  return Math.max(1, Math.round((parseDay(end) - parseDay(start)) / 864e5) + 1);
}

// ---------- Aggregation ----------
function sum(list) { return list.reduce((a, x) => a + (Number(x.amount) || 0), 0); }
function groupSum(list, keyFn) {
  const m = new Map();
  list.forEach(x => { const k = keyFn(x) || 'Unknown'; const g = m.get(k) || { key: k, total: 0, count: 0 }; g.total += Number(x.amount) || 0; g.count++; m.set(k, g); });
  return [...m.values()].sort((a, b) => b.total - a.total);
}
function monthsBack(n, end = new Date()) {
  return Array.from({ length: n }, (_, i) => monthKey(new Date(end.getFullYear(), end.getMonth() - (n - 1 - i), 1)));
}
// Merchants seen in at least 2 different months with similar amounts look like subscriptions or bills.
function recurringMerchants(list) {
  return groupSum(list, x => x.merchant).map(g => {
    const items = list.filter(x => x.merchant === g.key), months = new Set(items.map(x => x.date.slice(0, 7)));
    const amounts = items.map(x => +x.amount), avg = g.total / g.count;
    const steady = amounts.every(a => Math.abs(a - avg) <= Math.max(50, avg * 0.15));
    return { ...g, months: months.size, avg, last: items.map(x => x.date).sort().at(-1), steady };
  }).filter(g => g.months >= 2 && g.steady).sort((a, b) => b.avg - a.avg);
}
