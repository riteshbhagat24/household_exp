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
  ['Kids', '🧸'], ['Pets', '🐾'], ['Transfers', '🔁'], ['Alcohol', '🍷'], ['Other', '🧾'],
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
function ruleFor(merchant) { const m = String(merchant || '').toLowerCase(); return settings.rules.find(r => r.match && m.includes(r.match.toLowerCase())); }
function categorize(merchant, text = '') {
  const rule = ruleFor(merchant);
  if (rule?.category) return rule.category;
  const place = PLACE_TYPES.find(p => p[3].test(merchant || ''));
  if (place) return place[2];
  const hay = merchant + ' ' + text;
  return (KEYWORD_CATEGORIES.find(([, re]) => re.test(merchant)) || KEYWORD_CATEGORIES.find(([, re]) => re.test(hay)) || ['Other'])[0];
}
// Expenses left in Other are checked again against the current keywords and rules (e.g. after the Alcohol category was added).
function recategorizeOther() {
  let n = 0;
  data.forEach(x => { if (x.category === 'Other') { const c = categorize(x.merchant); if (c !== 'Other') { x.category = c; n++; } } });
  return n;
}
function applyRulesToAll() {
  let changed = 0;
  data.forEach(x => {
    const rule = settings.rules.find(r => r.match && String(x.merchant).toLowerCase().includes(r.match.toLowerCase()));
    if (rule && x.category !== rule.category) { x.category = rule.category; changed++; }
  });
  return changed;
}

// ---------- Type of place ----------
// [name, icon, category, merchant pattern]: checked against the merchant name, most specific first.
const PLACE_TYPES = [
  ['Wine & liquor shop', '🍷', 'Alcohol', /\bwines?\b|liquou?r|spirits|beer (?:shop|store|point)|living liquidz|tonique|\bmsil\b|tasmac|bevco|ksbcl|booze/i],
  ['Bar & pub', '🍺', 'Alcohol', /\bpubs?\b|brew(?:ery|ing|pub|sky)|taproom|\blounge\b|\bbar\b|tavern|beer cafe|toit/i],
  ['Quick commerce', '⚡', 'Groceries', /blinkit|grofers|blink commerce|zepto|kiranakart|instamart|bb ?now|flipkart minutes|swiggy minis|dunzo/i],
  ['Food delivery', '🛵', 'Dining', /swiggy|bundl technologies|zomato|eatsure|eat sure|box8|ubereats|magicpin/i],
  ['Cafe & coffee', '☕', 'Dining', /caf[eé]\b|coffee|starbucks|\bccd\b|barista|\bchai\b|chaayos|blue tokai|third wave|tea (?:house|point|stall|shop)/i],
  ['Bakery & sweets', '🧁', 'Dining', /bakery|bakers|\bcakes?\b|sweets|mithai|haldiram|patisserie|donut|baskin|ice ?creams?|creamery|naturals ice/i],
  ['Fast food', '🍔', 'Dining', /mcdonald|\bkfc\b|burger|domino|pizza|subway|taco bell|wow momo|faasos|rolls? (?:king|mania)/i],
  ['Restaurant', '🍽️', 'Dining', /restaurant|restro|\bresto\b|dhaba|bistro|kitchen|grill|biryani|bhavan|darshini|\bmess\b|canteen|\bdiner\b|eatery|food court|tiffin|udupi|barbe(?:que|cue)|\bfoods? (?:plaza|corner|point)|veg (?:hotel|restaurant)/i],
  ['Supermarket', '🛒', 'Groceries', /dmart|d-mart|avenue supermarts|supermarket|hypermarket|reliance (?:smart|fresh|retail)|more (?:retail|supermarket|megastore)|spencer|star bazaar|nature'?s basket|ratnadeep|nilgiris|big bazaar|smart bazaar|\blulu\b|foodhall/i],
  ['Online grocery', '🧺', 'Groceries', /bigbasket|big basket|supermarket grocery supplies|jiomart|amazon fresh|milkbasket|country delight/i],
  ['Milk & dairy', '🥛', 'Groceries', /dairy|\bmilk\b|\bamul\b|nandini|mother dairy|heritage foods|akshayakalpa/i],
  ['Fruits & vegetables', '🥕', 'Groceries', /vegetables?|veggies|\bfruits?\b|sabzi|subzi|fresh produce/i],
  ['Meat & fish', '🍗', 'Groceries', /\bmeats?\b|chicken|mutton|\bfish\b|licious|freshtohome|sea ?food|\beggs?\b/i],
  ['Kirana & general store', '🏪', 'Groceries', /kirana|provision|general stores?|departmental|grocery|grocer/i],
  ['Pharmacy', '💊', 'Health', /pharma|chemist|medicals?\b|medical (?:store|hall)|medplus|\b1mg\b|netmeds|pharmeasy|wellness forever|\bdrugs?\b/i],
  ['Diagnostics & lab', '🧪', 'Health', /diagnostic|pathlab|path labs|\blabs?\b|laborator|thyrocare|metropolis|redcliffe|healthians|\bscans?\b/i],
  ['Hospital & clinic', '🏥', 'Health', /hospital|clinic|dental|\bdr\.? |nursing home|healthcare|practo|manipal|fortis|narayana|aster/i],
  ['Gym & fitness', '🏋️', 'Health', /\bgym\b|fitness|cult\.?fit|\byoga\b|crossfit/i],
  ['Fuel station', '⛽', 'Fuel', /petrol|\bfuels?\b|diesel|indian oil|\biocl?\b|bharat petroleum|\bbpcl\b|\bhpcl\b|hindustan petroleum|\bshell\b|nayara|filling station|service station|\bcng\b/i],
  ['Cab & auto', '🚕', 'Transport', /\buber\b|\bola\b|ola cabs|ani technologies|rapido|namma yatri|bluesmart|\bmeru\b|\btaxi\b|\bcabs?\b/i],
  ['Metro & local bus', '🚇', 'Transport', /\bmetro\b|\bbmtc\b|\bdtc\b|\bbest\b/i],
  ['Parking & tolls', '🅿️', 'Transport', /parking|fastag|\btolls?\b|\bnetc\b/i],
  ['Train & bus tickets', '🚆', 'Travel', /irctc|railway|redbus|abhibus|ksrtc|msrtc|apsrtc|tsrtc/i],
  ['Flights', '✈️', 'Travel', /indigo|interglobe|air india|vistara|akasa|spicejet|airlines?|airways|makemytrip|goibibo|cleartrip|yatra|ixigo/i],
  ['Hotels & stays', '🏨', 'Travel', /\boyo\b|airbnb|booking\.com|agoda|treebo|fabhotel|resorts?\b|hotels?\b|\binn\b|homestay|marriott|hyatt|\btaj\b/i],
  ['Online shopping', '📦', 'Shopping', /amazon|flipkart|myntra|ajio|meesho|tata cliq|snapdeal|firstcry|shopsy|nykaa fashion/i],
  ['Electronics', '🔌', 'Shopping', /croma|reliance digital|vijay sales|electronics|mobiles?\b|apple store|samsung|poorvika|sangeetha/i],
  ['Clothing & footwear', '👕', 'Shopping', /lifestyle|pantaloons|westside|zudio|h&m|uniqlo|max fashion|\btrends\b|\bbata\b|footwear|fashion|garments|textiles|tailor|apparel|levi|\bnike\b|adidas|\bpuma\b|decathlon/i],
  ['Home & furniture', '🛋️', 'Home', /ikea|pepperfry|urban ladder|home ?centre|furniture|hardware|paints|sleepwell|wakefit|home ?town/i],
  ['Movies & events', '🎟️', 'Entertainment', /bookmyshow|big ?tree|\bpvr\b|inox|cinepolis|district|insider|cinemas?\b|theatre|multiplex/i],
  ['Streaming & apps', '📺', 'Subscriptions', /netflix|spotify|hotstar|jiocinema|prime video|amazon prime|youtube|apple\.com|google (?:one|play)|sonyliv|zee5|icloud|chatgpt|openai|audible/i],
  ['Mobile & internet', '📶', 'Utilities', /airtel|\bjio\b|reliance jio|vodafone|\bvi\b|bsnl|act fibernet|hathway|broadband|recharge|\bdth\b|tata play/i],
  ['Electricity & water', '💡', 'Utilities', /electricity|bescom|msedcl|tata power|adani electricity|tneb|tangedco|\bbses\b|water (?:board|bill|supply)|bwssb|power (?:distribution|supply)/i],
  ['Cooking gas', '🔥', 'Utilities', /gas bill|indane|\blpg\b|bharat ?gas|hp ?gas|mahanagar gas|\bigl\b/i],
  ['Salon & spa', '💇', 'Personal care', /salon|\bspa\b|parlou?r|barber|lakme|urban company|urbanclap|nykaa/i],
  ['School & courses', '🎓', 'Education', /school|college|university|academy|tuition|coaching|udemy|coursera|byju|unacademy|vedantu|classes/i],
  ['Rent & housing', '🔑', 'Rent', /\brent\b|nobroker|housing\.com|landlord|society|maintenance|apartment owners/i],
  ['Loans & EMI', '🏦', 'EMI & Loans', /\bemi\b|\bloans?\b|bajaj fin|home credit|finance (?:ltd|limited)/i],
  ['Insurance', '🛡️', 'Insurance', /insurance|\blic\b|policybazaar|\bergo\b|lombard|star health|\backo\b|max life|tata aia|hdfc life/i],
  ['Investments', '📈', 'Investments', /zerodha|groww|upstox|kuvera|\bsip\b|mutual fund|smallcase|\bnps\b|indmoney|paytm money/i],
  ['Temple & charity', '🙏', 'Gifts & Donations', /temple|devasthan|church|masjid|gurudwara|charit|donation|giveindia|foundation|\bngo\b/i],
  ['Pet care', '🐾', 'Pets', /\bpets?\b|pet ?care|veterinar|\bvet\b|supertails|heads up for tails|drools/i],
  ['Kids & toys', '🧸', 'Kids', /\btoys?\b|hamleys|\bkids\b|\bbaby\b|day ?care|creche/i],
];
// When the name gives nothing away, the category usually does.
const CATEGORY_PLACES = { Dining: 'Restaurant', Groceries: 'Kirana & general store', Fuel: 'Fuel station', Rent: 'Rent & housing', 'EMI & Loans': 'Loans & EMI', Insurance: 'Insurance', Investments: 'Investments', Subscriptions: 'Streaming & apps', Alcohol: 'Wine & liquor shop' };
const OTHER_PLACES = [['ATM withdrawal', '🏧'], ['Paid to a person', '👤'], ['Not identified', '❔']];
function placeNames() { return [...PLACE_TYPES.map(p => p[0]), ...OTHER_PLACES.map(p => p[0])]; }
function placeIcon(name) { return (PLACE_TYPES.find(p => p[0] === name) || OTHER_PLACES.find(p => p[0] === name) || [0, '❔'])[1]; }
// Personal UPI ids (Google Pay ok* handles, phone numbers) point to a person rather than a shop.
function vpaLooksPersonal(vpa) { return /@ok(?:axis|hdfcbank|sbi|icici)$/i.test(vpa || '') || /^\d{10}@/.test(vpa || ''); }
function detectPlace(merchant, category, method, vpa = '') {
  const rule = ruleFor(merchant);
  if (rule?.place) return rule.place;
  const name = `${merchant || ''} ${(vpa || '').split('@')[0].replace(/[._-]/g, ' ')}`;
  const p = PLACE_TYPES.find(p => p[3].test(name));
  if (p) return p[0];
  if (method === 'ATM cash') return 'ATM withdrawal';
  if (category === 'Transfers' || vpaLooksPersonal(vpa)) return 'Paid to a person';
  return CATEGORY_PLACES[category] || 'Not identified';
}
const placeCache = new Map();
function placeOf(x) {
  if (x.place) return x.place;
  const k = `${x.merchant}|${x.category}|${x.method}|${x.vpa}|${settings.rules.length}`;
  if (!placeCache.has(k)) placeCache.set(k, detectPlace(x.merchant, x.category, x.method, x.vpa));
  return placeCache.get(k);
}

// ---------- Nature of expense ----------
const NATURES = [
  ['Essential', 'Needs: groceries, bills, rent, health, fuel, school'],
  ['Lifestyle', 'Wants: eating out, shopping, outings, travel, alcohol'],
  ['Savings & loans', 'Investments, EMIs and loan payments'],
  ['Other', 'Transfers and anything not classed'],
];
const CATEGORY_NATURE = {
  Groceries: 'Essential', Transport: 'Essential', Home: 'Essential', Health: 'Essential', Utilities: 'Essential', Fuel: 'Essential', Rent: 'Essential', Education: 'Essential', Insurance: 'Essential', Kids: 'Essential', Pets: 'Essential',
  Dining: 'Lifestyle', Shopping: 'Lifestyle', Entertainment: 'Lifestyle', Subscriptions: 'Lifestyle', Travel: 'Lifestyle', 'Personal care': 'Lifestyle', 'Gifts & Donations': 'Lifestyle', Alcohol: 'Lifestyle',
  'EMI & Loans': 'Savings & loans', Investments: 'Savings & loans',
};
function natureOf(x) { return x.nature || CATEGORY_NATURE[x.category] || 'Other'; }

// ---------- Items bought ----------
// [group, icon, pattern] in priority order: "chicken biryani" is a meal, "chocolate milk" is dairy.
const ITEM_GROUPS = [
  ['Alcohol', '🍷', /\bbeer|\bwine|whisk(?:e)?y|vodka|\brum\b|\bgin\b|breezer|\bbira\b|kingfisher|old monk|tuborg|heineken|budweiser|scotch|brandy|tequila|liquor/i],
  ['Ready meals & takeaway', '🍱', /biryani|pizza|burger|\bmeals?\b|thali|noodles|maggi|pasta|sandwich|\brolls?\b|\bwrap|dosa|idli|paratha|combo|momos?\b|fried rice|curry|ready to eat|frozen|shawarma|kebab|tikka|pulao|manchurian|vada|samosa/i],
  ['Baby care', '👶', /diaper|\bbaby\b|wipes|cerelac|pampers|huggies|infant/i],
  ['Milk & dairy', '🥛', /\bmilk\b|\bcurd\b|\bdahi\b|paneer|butter(?!milk)|cheese|\bghee\b|yog(?:h)?urt|\blassi\b|buttermilk|chaas|fresh cream|\bamul\b/i],
  ['Bread & bakery', '🍞', /\bbread\b|\bbuns?\b|\bpav\b|\brusk|croissant|bagel|\bcakes?\b|muffin|pastry/i],
  ['Fruits & vegetables', '🥕', /onion|potato|tomato|banana|apple|mango|orange|grapes|vegetable|coriander|dhaniya|chilli|garlic|ginger|lemon|carrot|cucumber|spinach|palak|\bbeans\b|cabbage|cauliflower|capsicum|\bfruits?\b|papaya|watermelon|pomegranate|brinjal|okra|bhindi|methi|\bmint\b|pudina|coconut|avocado|berr(?:y|ies)|guava|\bpears?\b|kiwi|gourd|pumpkin|mushroom|\bpeas\b|\bcorn\b|beetroot|radish|lettuce|broccoli/i],
  ['Meat, fish & eggs', '🍗', /chicken|mutton|\bfish\b|prawn|\beggs?\b|\bmeat|keema|salmon|\bpork\b/i],
  ['Staples', '🌾', /\batta\b|\brice\b|\bdal\b|\bflour\b|\boil\b|sugar|\bsalt\b|besan|\brava\b|sooji|\bpoha\b|wheat|pulses|\btoor\b|moong|masoor|\bchana\b|rajma|jaggery|maida|millet|\boats\b|basmati|urad/i],
  ['Beverages', '☕', /\btea\b|coffee|juice|soft drink|\bcola\b|\bcoke\b|pepsi|sprite|thums up|\bsoda\b|mineral water|packaged water|energy drink|red bull|horlicks|bournvita|\bdrink/i],
  ['Spices & sauces', '🧂', /masala|spices?\b|turmeric|haldi|jeera|cumin|pepper|sauce|ketchup|pickle|mayonnaise|vinegar|\bjam\b|honey|chutney|seasoning/i],
  ['Snacks & sweets', '🍪', /chips|biscuit|cookie|namkeen|chocolate|sweets?\b|bhujia|snack|wafer|nachos|popcorn|ice ?cream|kurkure|\blays\b|candy|dessert|mithai|\bdry ?fruits?|almond|cashew|kaju|badam|peanut/i],
  ['Household & cleaning', '🧽', /detergent|\bsurf\b|ariel|\btide\b|\bvim\b|dish ?wash|cleaner|harpic|lizol|phenyl|tissue|garbage bag|\bmop\b|broom|scrub|freshener|foil|toilet (?:roll|paper)|sponge|agarbatti|incense|\bmatch(?:box|es)\b|good ?knight|all ?out|mosquito/i],
  ['Personal care', '🧴', /\bsoap\b|shampoo|toothpaste|toothbrush|face ?wash|lotion|\bcream\b|deodorant|\bdeo\b|razor|sanitary|\bpads?\b|conditioner|hair oil|sunscreen|lip balm|perfume|body wash|handwash|hand wash|moisturi[sz]er|kajal|lipstick/i],
  ['Medicines', '💊', /tablet|capsule|syrup|medicine|paracetamol|\bdolo\b|crocin|vitamin|ointment|bandage|\b\d+ ?mg\b|antiseptic|dettol|savlon|ors\b/i],
  ['Pet supplies', '🐾', /pedigree|whiskas|dog food|cat food|drools|\bpet\b|cat litter/i],
  ['Electronics', '🔌', /charger|\bcable\b|earphone|headphone|earbuds|\bphone\b|laptop|batter(?:y|ies)|\bbulb\b|\bled\b|adapter|power bank|\bmouse\b|keyboard|\busb\b|speaker/i],
  ['Clothing & footwear', '👕', /shirt|jeans|kurta|kurti|saree|\bdress|\bshoes?\b|sandal|slipper|socks|trouser|jacket|leggings|innerwear|\bbra\b|briefs|shorts|pyjama/i],
  ['Home & kitchen', '🍳', /utensil|\bpan\b|cooker|\bbottle\b|container|bedsheet|pillow|towel|curtain|\bplates?\b|\bbowls?\b|\bmugs?\b|\btawa\b|kadai|lunch ?box|storage/i],
  ['Books & stationery', '📚', /\bpens?\b|pencil|notebook|\bbooks?\b|stationery|\bpaper\b|crayon|eraser/i],
];
function itemGroupNames() { return [...ITEM_GROUPS.map(g => g[0]), 'Other items']; }
function itemGroupIcon(name) { return (ITEM_GROUPS.find(g => g[0] === name) || [0, '🧾'])[1]; }
function itemGroup(name) { return (ITEM_GROUPS.find(g => g[2].test(name)) || ['Other items'])[0]; }
// On a restaurant or food-delivery bill everything is a meal, apart from drinks: "Paneer 65" there is not dairy.
function itemGroupIn(name, x) {
  const g = itemGroup(name);
  return x?.category === 'Dining' && !['Alcohol', 'Beverages'].includes(g) ? 'Ready meals & takeaway' : g;
}
// "Amul milk 500 ml x2 - 54" → { name: 'Amul milk 500 ml', qty: 2, price: 54 }. One item per line, or comma-separated on a single line.
function parseItems(text) {
  text = String(text || '');
  return text.split(text.includes('\n') ? /\n/ : /,|;/).map(s => s.trim()).filter(Boolean).map(s => {
    let price = 0, qty = 1, m;
    if ((m = s.match(/\s*(?:[-–=@:]|₹|\brs\.?)\s*(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*$/i))) { price = +m[1].replace(/,/g, ''); s = s.slice(0, m.index); }
    if ((m = s.match(/(?:^|\s)(?:[x×]\s?(\d{1,3})|(\d{1,3})\s?[x×])(?=\s|$)/i))) { qty = +(m[1] || m[2]); s = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).trim(); }
    return { name: s.replace(/\s{2,}/g, ' ').trim(), qty, price };
  }).filter(i => /[a-z]{2}/i.test(i.name));
}
function itemsText(items) { return (items || []).map(i => `${i.name}${i.qty > 1 ? ' x' + i.qty : ''}${i.price ? ' - ' + i.price : ''}`).join('\n'); }
// Sizes and pack counts are dropped so "Amul Taaza Milk 500 ml" and "Amul Taaza Milk 1 L" count as one item.
function itemKey(name) { return String(name).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b\d+(?:\.\d+)?\s*(?:ml|l|ltr|litre|liter|g|gm|gms|kg|pcs?|pieces?|pack|packs|units?|n|nos)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }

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
