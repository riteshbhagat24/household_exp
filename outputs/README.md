# Hearth household expenses

Static progressive web app. Gmail connection requests the narrow read-only scope `https://www.googleapis.com/auth/gmail.readonly` only after the user chooses **Connect Gmail** and confirms. The OAuth client ID is a public web client identifier embedded in the browser app; never put a client secret in client-side code.

Gmail import currently searches recent likely transaction emails and extracts an amount/date/description heuristically. Review imported items for accuracy. Expenses remain in browser localStorage and are not synced between devices.
