# Hearth household expenses

Static progressive web app styled like an iPhone app, with sign-out from the account button, and six screens: Overview (totals, trend, top categories, payment methods, merchants), Transactions (search, filters, sorting, 10/20/50/100 per page, bulk edit, CSV export), Categories (essential vs lifestyle, breakdown by category and by type of place such as wine shop, restaurant or quick commerce, month-by-month table, auto-categorise rules, custom categories), Purchases (items bought by type, most bought items, order emails waiting for a payment), Insights (12-month trend, weekday and part-of-month patterns, accounts, people, recurring payments, tags) and Budgets (monthly and per-category budgets with projections).

Code: `core.js` (storage, categories, periods, totals), `gmail.js` (Gmail import and alert parsing), `orders.js` (order emails: items, matched to bank payments by amount and date), `ui.js` (screens). Gmail connection requests the narrow read-only scope `https://www.googleapis.com/auth/gmail.readonly` only after the user chooses **Connect Gmail** and confirms. The OAuth client ID is a public web client identifier embedded in the browser app; never put a client secret in client-side code.

Gmail import currently searches recent likely transaction emails and extracts an amount/date/description heuristically. Review imported items for accuracy. Expenses remain in browser localStorage and are not synced between devices.


Each imported bank alert keeps its text (`message`) and the payee's UPI id (`vpa`); connecting Gmail again fills these in, and the merchant, for older imports. Bank SMS can be pasted, or sent in by an iPhone Shortcut that opens `/#sms=<url-encoded message>`.
