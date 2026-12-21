# Hearth — household expenses

Hearth tracks a household's spending from the bank alerts already arriving in Gmail. It shows where money goes: category, type of place (wine shop, restaurant, quick commerce…), essential or lifestyle, and the items bought. It runs entirely in the browser, keeps data on the device, and installs on a phone like an app.

**Live app:** https://household-expense-black.vercel.app

- [Features](#features)
- [How it works](#how-it-works)
- [Project structure](#project-structure)
- [Setup](#setup)
- [Usage](#usage)
- [Your data](#your-data)
- [Extending Hearth](#extending-hearth)
- [Troubleshooting](#troubleshooting)
- [Limitations](#limitations)

---

## Features

**Getting expenses in**
- **Gmail import** of bank alert emails.
  - Banks: State Bank of India, HDFC, ICICI, Axis, Kotak, PNB, Bank of Baroda, Canara, Union Bank, IDFC FIRST, Yes Bank, IndusInd, American Express, or any bank by name.
  - Looks back 30 days to 12 months.
  - Credits, refunds, OTPs, statements and offers are skipped.
- **Order emails** from Blinkit, Zepto, Swiggy/Instamart, Zomato, BigBasket, JioMart, Amazon, Flipkart and Myntra. The items are added to the bank payment that paid for the order.
- **Paste a bank SMS or email**, or send each bank SMS in automatically with an iPhone Shortcut.
- **Add by hand**, e.g. for cash spending.

**Six screens**

| Screen | What it shows |
|---|---|
| **Overview** | Total for the period vs the previous one, daily average, biggest expense, budget left, spending trend, top categories, essential vs lifestyle, where you spent, payment methods, top merchants, recent transactions |
| **Transactions** | Every expense: search by merchant, item, message, note or tag; filters by category, type of place, nature, item type, source, payment method, account, person, tag and amount; sorting; 10/20/50/100 per page; bulk edit; CSV export |
| **Categories** | Essential vs lifestyle, spending by category with its top places, spending by type of place, a 6-month category table, auto-categorise rules, custom categories, and a **Where was this spent?** list for unknown shops |
| **Purchases** | Items bought by type (dairy, vegetables, alcohol, meals…), most bought items, recent purchases with items, order emails waiting for a payment |
| **Insights** | 12-month trend, spending by weekday and part of month, highest-spending day, no-spend days, by account and by person, biggest expenses, recurring payments, tags |
| **Budgets** | A monthly budget and per-category budgets with status, what's left per day, a month-end projection, and 3-month averages |

**Every expense records**
- amount, date, merchant and category (23 built-in categories plus your own);
- type of place (40+ types), nature (Essential, Lifestyle, Savings & loans, Other) and payment method;
- the account or card (last 4 digits), who paid, tags and a note;
- the items bought, and the original bank message.

**Also**
- iPhone-style design that works on desktop and phone, and installs to the Home Screen.
- Works offline once loaded.
- Sign out from the account button.

---

## How it works

Hearth is a static web app: HTML, CSS and plain JavaScript, with no server, build step or database.

1. **Sign-in.** Google Identity Services signs the user in, just to get a name to show. Nothing is sent to a Hearth server; there isn't one.
2. **Gmail.** When the user clicks **Connect Gmail**, the browser asks Google for the read-only scope `gmail.readonly`.
   - Hearth searches for alert emails that mention the chosen bank, then reads each one in the browser.
   - The access token is held in memory only and is never stored.
3. **Reading an alert** (`gmail.js`).
   - Finds the amount (₹, Rs or INR, ignoring the balance and limit) and the date.
   - Finds the merchant from many bank wordings, for example:
     - `UPI/P2M/…/BLINKIT`
     - `; SRI SAI WINES credited`
     - `at DMART`
     - `on 18-Dec-26 on AMAZON`
     - `Info: UPI-CHAI POINT`
     - `payment to zomato@hdfcbank`
   - Also gets the payment method and the card or account.
   - The alert's text is kept with the expense.
4. **Classifying** (`core.js`). Each merchant name is matched against more than 40 types of place, and each type belongs to a category. Your own rules always come first. Nature follows the category unless you change it.
5. **Orders** (`orders.js`). Order emails give the items and the total. Each order is linked to the bank payment of the same amount (within ₹1) made within 3 days, so the payment gets the items.
6. **Storage.** Everything is saved in the browser's `localStorage` on that device.

---

## Project structure

The deployable app is the `outputs/` folder.

```
outputs/
├── index.html       Page structure: sign-in, header, screens, dialogs
├── style.css        iPhone-style design, desktop and phone layouts
├── core.js          Storage, formatting, categories, places, nature, items, periods, totals
├── gmail.js         Gmail search and bank-alert reading
├── orders.js        Order emails: items, totals, matching to bank payments
├── ui.js            The six screens, charts, filters, dialogs, sign-in and sign-out
├── sw.js            Service worker: offline copy of the app (network first)
├── manifest.json    Home Screen app name and icons
├── privacy.html     Privacy policy
├── terms.html       Terms of service
└── assets/          Icons and logo
```

Scripts load in this order: `core.js` → `gmail.js` → `orders.js` → `ui.js`. Each file uses the ones before it.

---

## Setup

### Run it locally

You need Git and any static file server. Python 3 is used below.

```bash
git clone https://github.com/riteshbhagat24/household_exp.git
```

```bash
cd household_exp/outputs
```

```bash
python3 -m http.server 8765
```

Open http://localhost:8765. Serve it over `http://` as above. Opening `index.html` directly as a file stops Google sign-in and the service worker from working.

Google sign-in only works on addresses added to the OAuth client, as described next.

### Set up Google sign-in and Gmail access

The app ships with a Google OAuth **client ID** in `ui.js` (`GOOGLE_CLIENT_ID`). To run your own copy, create your own client:

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project, or pick an existing one.
2. **APIs & Services → Library:** enable the **Gmail API**.
3. **OAuth consent screen:**
   - Set the app name, support email and the links to your `privacy.html` and `terms.html`.
   - Add the scope `https://www.googleapis.com/auth/gmail.readonly`.
   - While the app is in **Testing**, add each Gmail address that will use it as a **test user**.
4. **Credentials → Create credentials → OAuth client ID → Web application.**
   - Under **Authorised JavaScript origins**, add every address the app runs on, e.g. `http://localhost:8765` and `https://your-app.vercel.app`.
   - No redirect URI is needed.
5. Copy the client ID into `ui.js`:
   ```js
   const GOOGLE_CLIENT_ID = 'xxxxxxxx.apps.googleusercontent.com';
   ```

A web client ID is public by design. Never put a **client secret** in this app: it would be visible to everyone.

`gmail.readonly` is a restricted Google scope. In Testing mode only your listed test users can connect, and Google may ask them to sign in again every few days. To open the app to anyone, Google requires the app to pass its verification.

### Deploy to Vercel

1. In Vercel, **Add New → Project** and import the GitHub repository.
2. Set **Framework Preset** to **Other** and **Root Directory** to `outputs`. Leave the build command empty.
3. Deploy. Every push to `main` deploys again, and pull requests get preview links.
4. Add the Vercel address to the OAuth client's **Authorised JavaScript origins** (Setup step 4 above).

Any static host works the same way: serve the contents of `outputs/`.

### When you change the code

- **Bump the cache name** in `sw.js` (`const CACHE='hearth-v6'` → `hearth-v7`) whenever you add, rename or remove a file. Also add new files to `PRECACHE`.
- **Check syntax** before committing:
  ```bash
  for f in outputs/*.js; do node --check "$f"; done
  ```
- There's no build step or test suite. Test changes in a browser, on a desktop width and a phone width.

---

## Usage

### 1. Sign in
Open the app and choose **Sign in with Google**. This only identifies you. It doesn't give Hearth access to your email.

### 2. Import from Gmail
1. Click **Connect Gmail**.
2. Choose your bank, or **All my banks**.
3. Choose how far back to look (30 days to 12 months).
4. Leave **Also read order emails** on to get the items bought.
5. Click **Continue to Google permission** and allow read-only access.

Hearth then shows a summary: new transactions, orders matched, and what was skipped and why. Running it again is safe, because emails already imported are skipped. It also fills in the shop and the message for older imports that are missing them.

### 3. Add an expense yourself
- **＋ Add expense:** for cash or anything else. Hearth suggests a category from the name.
- **Paste SMS or email:** paste the bank's message, or tap **Paste from clipboard**. The form opens filled in; check it and save.

### 4. Send bank SMS in automatically (iPhone)
A website can't read SMS on iPhone, but the Shortcuts app can pass each bank SMS to Hearth:

1. Open **Shortcuts › Automation › ＋ › Message**.
2. Set **Message Contains** to `debited`, choose **Run Immediately**, then **New Blank Automation**.
3. Add **URL Encode**, with **Shortcut Input › Message** as its input.
4. Add **Open URLs** with `https://household-expense-black.vercel.app/#sms=` followed by the **URL Encoded Text** variable.

Each debit SMS then opens Hearth with the expense ready to save.

This opens Hearth in Safari, which keeps its own data separate from the Home Screen app. If you use the Home Screen app instead, make the automation **Copy to Clipboard**, then use **Paste from clipboard** in Hearth.

### 5. See where money went
- **Overview:** the big picture for the chosen period. Click any bar, category or place to see those transactions.
- **Transactions:** find anything. Use **Filters** (on phones), the page size (10/20/50/100) and the page buttons. Tick rows to change their category, add a tag or delete them together.
- **Categories:**
  - Check **Where was this spent?** first. Pick a type of place once per shop and Hearth remembers it for every past and future payment there.
  - Add rules, e.g. "swiggy → Dining", and your own categories.
  - **Re-check expenses in Other** moves older expenses once a new keyword or rule matches them.
- **Purchases:** what you bought. Orders with no matching payment, such as cash on delivery, can be added as an expense or dismissed.
- **Insights:** habits and recurring payments.
- **Budgets:** set a monthly total and per-category budgets, or fill them from your 3-month averages.

### 6. Edit an expense
Click any transaction to change its details: amount, date, category, type of place, nature, payment method, account, who paid, tags, note and items. To list items, put one per line, e.g. `Milk 1L x2 - 68`.

**Original message** shows the bank's alert or SMS. **Always use this category and type of place for this merchant** saves the choice as a rule.

### 7. Export
**Export CSV** on Transactions downloads the filtered list. It includes place, nature, items and the original message.

### 8. Install on your phone
- **iPhone:** open the app in Safari, tap **Share → Add to Home Screen**.
- **Android:** open it in Chrome and tap **Install app**.

### 9. Sign out
Tap your initial at the top right. **Sign out** locks Hearth and keeps your data on the device. **Sign out and remove data from this device** deletes it, after asking you to confirm.

---

## Your data

- **Where it's kept:** everything stays in the browser on the device you use. Nothing is synced between devices or sent to a Hearth server. Different browsers on the same phone, and Safari vs the Home Screen app, each keep their own copy.
- **What Gmail access covers:** Hearth asks for read-only Gmail access, only when you choose Connect Gmail. You can withdraw it in your Google Account under **Security → Your connections to third-party apps & services**.
- **Storage keys** (in `localStorage`):

| Key | Contents |
|---|---|
| `hearth-transactions-v1` | Expenses |
| `hearth-settings-v1` | Rules, custom categories, budgets |
| `hearth-orders-v1` | Order emails read, and whether each is matched |
| `hearth-dismissed-gmail-v1` | Deleted Gmail imports, so they aren't imported again |
| `hearth-ui-v1` | Screen settings (period, filters, page size) |

The signed-in name and email are kept in `localStorage` (`hearth-google-login`), so you stay signed in on that device until you sign out.

- **Backing up:** use **Export CSV**. To move your data to another device, export it from the old one; importing a CSV isn't built in yet.

See [privacy.html](privacy.html) for the full privacy policy.

---

## Extending Hearth

| To add… | Edit |
|---|---|
| A bank, or another name for one in alerts | `BANK_ALIASES` in `gmail.js`, and the `<select id="bankSelect">` list in `index.html` |
| A bank alert wording for the merchant | The `tries` list in `extractMerchant()` in `gmail.js` |
| A type of place | `PLACE_TYPES` in `core.js`: `[name, icon, category, merchant pattern]`, most specific first |
| A built-in category | `BUILTIN_CATEGORIES`, `KEYWORD_CATEGORIES` and `CATEGORY_NATURE` in `core.js` |
| An item type | `ITEM_GROUPS` in `core.js` |
| An order store | `STORES` and `ORDER_QUERY` in `orders.js` |
| A screen | `VIEWS` and the render map in `ui.js`, a nav link and a `<section>` in `index.html` |

Charts follow a few fixed rules:
- single-series bars use one colour;
- payment methods and nature keep a fixed colour in a fixed order;
- every chart has a hover tooltip and a **Show table** option.

---

## Troubleshooting

| Problem | What to do |
|---|---|
| "No emails found" | Check that you signed in to the Gmail account that receives the alerts, pick **All my banks**, and choose a longer period |
| Imported 0, everything skipped | The summary says why, with example subjects. Send one alert's text (account number hidden) to have its format added |
| Expenses show no shop, or "Unnamed payee" | Connect Gmail again to refresh older imports. Payments to shop QR codes don't name the shop: use **Where was this spent?** or open the expense and read **Original message** |
| An order wasn't matched | The bank amount must equal the order total (within ₹1) and be within 3 days. Otherwise the order waits on Purchases to be added or dismissed |
| The old design or old data shows after an update | Reload once or twice. The service worker loads the newest files when online |
| Google sign-in button missing or "origin not allowed" | Add the address to **Authorised JavaScript origins**, and serve over `http://localhost`, not as a file |
| SMS Shortcut expenses don't appear in the Home Screen app | Safari and the Home Screen app keep separate data. Use one, or the clipboard method |

---

## Limitations

- Alert and order-email formats differ by bank and store, and change over time, so imports are a best guess. Check new imports.
- Data isn't synced between devices, and clearing the browser's site data deletes it. Export CSV regularly.
- A website can't read SMS on iPhone; SMS comes in only by pasting or through a Shortcut.
- Gmail import reads up to 1,500 matching emails per run.
