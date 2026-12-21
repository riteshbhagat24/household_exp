// Order emails from delivery and shopping apps: what was bought, matched to the bank transaction that paid for it.
// Uses searchGmail(), loadStoredBodies() and decodeEntities() from gmail.js, and data/save()/categorize() from core.js.
const ORDERS_KEY = 'hearth-orders-v1';
let orders = readJSON(ORDERS_KEY, []);
function saveOrders() { localStorage.setItem(ORDERS_KEY, JSON.stringify(orders)); }

// from: the sender's address contains this; names: how the store appears in a bank alert (often its company name).
const STORES = [
  { name: 'Blinkit', from: /blinkit|grofers/i, names: /blinkit|grofers|blink commerce/i, place: 'Quick commerce', category: 'Groceries' },
  { name: 'Zepto', from: /zepto/i, names: /zepto|kiranakart/i, place: 'Quick commerce', category: 'Groceries' },
  { name: 'Swiggy Instamart', from: /swiggy/i, subject: /instamart/i, names: /swiggy|instamart|bundl/i, place: 'Quick commerce', category: 'Groceries' },
  { name: 'Swiggy', from: /swiggy/i, names: /swiggy|bundl/i, place: 'Food delivery', category: 'Dining' },
  { name: 'Zomato', from: /zomato/i, names: /zomato/i, place: 'Food delivery', category: 'Dining' },
  { name: 'BigBasket', from: /bigbasket/i, names: /bigbasket|big basket|supermarket grocery|innovative retail/i, place: 'Online grocery', category: 'Groceries' },
  { name: 'JioMart', from: /jiomart/i, names: /jiomart|reliance retail/i, place: 'Online grocery', category: 'Groceries' },
  { name: 'Amazon', from: /amazon\./i, names: /amazon/i, place: 'Online shopping', category: 'Shopping' },
  { name: 'Flipkart', from: /flipkart/i, names: /flipkart/i, place: 'Online shopping', category: 'Shopping' },
  { name: 'Myntra', from: /myntra/i, names: /myntra/i, place: 'Online shopping', category: 'Shopping' },
];
const ORDER_QUERY = 'from:(blinkit OR grofers OR zepto OR swiggy OR zomato OR bigbasket OR jiomart OR amazon.in OR flipkart OR myntra) subject:(order OR receipt OR invoice OR delivered OR bill)';
// Shipping updates, cancellations and marketing repeat or contradict the order email.
const ORDER_SKIP = /cancel|refund|return|out for delivery|shipped|dispatched|arriving|on (?:its|the) way|rate|review|feedback|offer|% off|\bsale\b|deal|otp|password|sign in|survey|payment (?:failed|pending)|replacement/i;
// Lines that carry a price but are not something bought.
const NOT_ITEM = /total|sub ?total|grand|\bbill\b|delivery|handling|platform|packag|convenience|small cart|surge|\bfees?\b|charge|\btax|gst|\bcgst|\bsgst|discount|coupon|saving|saved|promo|offer|cashback|\btip\b|donation|\bpaid\b|payment|amount|\bmrp\b|you pay|to pay|wallet|refund|round(?:ing| off)|order value|balance|credit|debit|upi|card|cod\b|cash on delivery|insurance|gift wrap/i;

// Keep the email's layout: rows and paragraphs become lines, table cells are separated by " | ".
function mailLines(msg) {
  let html = '';
  (function walk(p) { if (!p) return; if ((p.mimeType === 'text/html' || p.mimeType === 'text/plain') && p.body?.data) { try { const raw = atob(p.body.data.replace(/-/g, '+').replace(/_/g, '/')); html += '\n' + new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0))); } catch {} } (p.parts || []).forEach(walk); })(msg.payload);
  const text = html.replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(?:tr|p|div|li|h\d|table|tbody)>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]*>/g, ' ');
  return decodeEntities(text).split('\n').map(l => l.replace(/[\s\u200b]+/g, ' ').replace(/(?:\s*\|\s*)+/g, ' | ').replace(/^\s*\|\s*|\s*\|\s*$/g, '').trim()).filter(Boolean);
}
const PRICE = /(?:₹|\bRs\.?|\bINR)\s*(\d[\d,]*(?:\.\d{1,2})?)/gi;
function pricesIn(line) { return [...line.matchAll(PRICE)].map(m => +m[1].replace(/,/g, '')); }

const QTY_ONLY = /\b(?:qty|quantity)\s*:?\s*\d{1,3}\b|^\s*[x×]?\s*\d{1,3}\s*$/gi;
function parseOrderItems(lines) {
  const items = [];
  lines.forEach((line, i) => {
    const prices = pricesIn(line); if (!prices.length || NOT_ITEM.test(line)) return;
    let name = line.replace(PRICE, ' ').replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim(), qty = 1, m;
    // A price on its own line belongs to the name above it, past a "Quantity: 1" line if there is one.
    for (let j = i - 1; !/[a-z]{3}/i.test(name.replace(QTY_ONLY, '')) && j >= Math.max(0, i - 2); j--) {
      if (pricesIn(lines[j]).length || NOT_ITEM.test(lines[j]) || lines[j].length > 90) break;
      name = lines[j].replace(/[|]/g, ' ').trim() + ' ' + name;
    }
    if ((m = name.match(/^(\d{1,3})\s*[x×]\s+/i)) || (m = name.match(/\s+[x×]\s*(\d{1,3})\b/i)) || (m = name.match(/\b(?:qty|quantity)\s*:?\s*(\d{1,3})\b/i))) { qty = +m[1]; name = name.replace(m[0], ' '); }
    else if ((m = name.match(/\s(\d{1,2})\s*$/))) { qty = +m[1]; name = name.slice(0, m.index); }
    name = name.replace(/\s+/g, ' ').replace(/^[\s\-–:•*]+|[\s\-–:•*]+$/g, '').trim();
    if (!/[a-z]{3}/i.test(name) || name.length > 90) return;
    items.push({ name, qty, price: prices.at(-1) });
  });
  return items;
}
function parseOrderTotal(lines, items) {
  const keys = [/grand total|order total|total paid|amount paid|you paid|paid amount|bill total|total amount|total payable|net payable|to pay/i, /\btotal\b/i];
  for (const re of keys) {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!re.test(lines[i]) || /saving|saved|discount|item total|sub ?total|mrp/i.test(lines[i])) continue;
      const p = pricesIn(lines[i]).length ? pricesIn(lines[i]) : pricesIn(lines[i + 1] || '');
      if (p.length) return p.at(-1);
    }
  }
  return items.reduce((a, i) => a + i.price, 0);
}
function readOrderEmail(msg) {
  const h = n => decodeEntities(msg.payload?.headers?.find(x => x.name.toLowerCase() === n)?.value || '');
  const from = h('from'), subject = h('subject');
  const store = STORES.find(s => s.from.test(from) && (!s.subject || s.subject.test(subject + ' ' + (msg.snippet || ''))));
  if (!store || ORDER_SKIP.test(subject)) return null;
  const lines = mailLines(msg), items = parseOrderItems(lines), total = parseOrderTotal(lines, items);
  if (!items.length || !total) return null;
  const text = lines.join('\n'), orderId = (text.match(/order\s*(?:id|no\.?|number|#)\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{4,})/i) || [])[1] || '';
  const vendor = (subject.match(/order (?:from|with|at) ([^|#,.!]+?)(?:\s+(?:is|has|was)\b|$)/i) || [])[1]?.trim() || '';
  return { id: msg.id, orderId, store: store.name, vendor, place: store.place, category: store.category, date: msg.internalDate ? dateKey(new Date(+msg.internalDate)) : dateKey(new Date()), total, items };
}

// An order is paid by the bank transaction with the same amount (±₹1) within 3 days; the store's name in it settles ties.
function matchOrders() {
  let matched = 0;
  orders.filter(o => !o.matchedTo && !o.dismissed).forEach(o => {
    const store = STORES.find(s => s.name === o.store), od = parseDay(o.date);
    const cands = data.filter(x => !x.orderRef && Math.abs(x.amount - o.total) <= 1 && Math.abs(parseDay(x.date) - od) <= 3 * 864e5)
      .map(x => ({ x, score: (store?.names.test(x.merchant) ? 10 : 0) - Math.abs(parseDay(x.date) - od) / 864e5 }))
      .sort((a, b) => b.score - a.score);
    const best = cands[0];
    if (!best || (best.score < 5 && cands.length > 1 && cands[1].score === best.score)) return;
    const x = best.x;
    x.items = o.items; x.orderRef = o.id; x.orderStore = o.vendor ? `${o.store} · ${o.vendor}` : o.store;
    if (!x.place) x.place = o.place;
    // Only the generic guesses are replaced; a category chosen by hand is kept.
    if (!x.categoryByHand && ['Other', 'Dining', 'Groceries', 'Shopping'].includes(x.category)) x.category = o.category;
    o.matchedTo = x.id; matched++;
  });
  if (matched) saveOrders();
  return matched;
}
// An order nobody paid by card (cash on delivery, or a missing bank alert) can be added as its own expense.
function addOrderAsExpense(id) {
  const o = orders.find(o => o.id === id); if (!o) return;
  const x = { id: crypto.randomUUID(), merchant: o.vendor || o.store, amount: o.total, date: o.date, category: o.category, place: o.place, method: 'Other', account: '', person: currentUserName(), source: 'order', note: `${o.store} order`, tags: [], items: o.items, orderRef: o.id, orderStore: o.store };
  data.push(x); o.matchedTo = x.id; saveOrders(); save();
}
function dismissOrder(id) { const o = orders.find(o => o.id === id); if (o) { o.dismissed = true; saveOrders(); render(); } }
function pendingOrders() { return orders.filter(o => !o.matchedTo && !o.dismissed).sort((a, b) => b.date.localeCompare(a.date)); }

async function importOrders(token) {
  try {
    const { messages } = await searchGmail(token, `${ORDER_QUERY} newer_than:${GMAIL_DAYS}d`);
    const known = new Set(orders.map(o => o.id)), todo = messages.filter(m => !known.has(m.id));
    const seen = new Set(orders.map(o => o.store + '|' + (o.orderId || o.date + o.total)));
    let found = 0, read = 0;
    const handle = async m => {
      const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=full`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return; const msg = await r.json(); read++;
      await loadStoredBodies(token, m.id, msg.payload);
      const o = readOrderEmail(msg); if (!o) return;
      const k = o.store + '|' + (o.orderId || o.date + o.total); if (seen.has(k)) return; seen.add(k);
      orders.push(o); found++;
    };
    for (let i = 0; i < todo.length; i += GMAIL_CONCURRENCY) await Promise.all(todo.slice(i, i + GMAIL_CONCURRENCY).map(handle));
    saveOrders();
    const matched = matchOrders(); save();
    const waiting = pendingOrders().length;
    return `Order emails: read ${read} new from Blinkit, Zepto, Swiggy, Zomato, BigBasket, JioMart, Amazon, Flipkart and Myntra; found ${found} order${found === 1 ? '' : 's'} with items; added items to ${matched} expense${matched === 1 ? '' : 's'}.${waiting ? ` ${waiting} order${waiting === 1 ? ' has' : 's have'} no matching payment yet: see Purchases.` : ''}`;
  } catch (e) { return 'Order emails could not be read: ' + (e.message || 'unknown error'); }
}
