# Points Wallet

A private, phone-friendly tracker for your airline miles, hotel points, credit card points, trips and credit card bills.

- **Paste anything.** Copy text from an airline, hotel or card account page, app, email or statement and paste it in. The AI finds the balances and shows you what it found. Nothing is saved until you tap **Apply**.
- **You can always see how accurate it is.** Every balance has a colored label:
  - 🟢 **Up to date**: updated in the last 7 days
  - 🟠 **Getting old**: 8–30 days
  - 🔴 **Out of date**: more than 30 days
  - The top of the screen tells you how many are current and which one is oldest.
  - Paste updates also show how sure the AI was ("Confident", "Probably right", "Double-check") and the exact words it read the number from.
- **Trips tab.** Paste a flight, hotel or car confirmation email and the booking shows up under 🧳 Trips. Each trip shows:
  - the dates and the confirmation code, with a Copy button
  - the free-cancellation deadline and how many days are left (red when 3 days or fewer)
  - a **Cancel or change on …** button. It opens the link from your email if there was one, otherwise the company's "My trips" page.

  After cancelling, tap the trip and choose **Mark as cancelled**.
- **Points used for trips come off automatically.** When a pasted booking was paid with points (e.g. "28,000 Points redeemed"), the review screen adds a row taking them off the matching account, such as Ally's IHG. Pasting the same email again won't take them twice. Cancelling the trip, or pasting the cancellation email, offers to add them back.
- **Cards tab (credit card bills).** Each card shows the statement balance, the minimum payment and when it's due, soonest first:
  - 🔴 **Past due** or **Due today**
  - 🟠 **Due in 1–7 days**
  - ⚪ **Due in 8+ days**
  - 🟢 **Paid**: tap **Mark paid** on the card (or **Undo paid**)

  The top line shows the total to pay and which card is next. Paste a statement or a "payment due" email and the review screen shows the new balance and due date before anything is saved. A "We received your payment" email marks the card paid. A new statement with a new due date starts unpaid again. Only the **last 4 digits** of a card are ever saved, even if a full number is pasted.

  **All cards** is the tab you see first. Each card can also have an **annual fee** and a **renewal date** (when the fee hits). A card shows "🔄 Renews Jun 2027 · $99 fee", and the label turns amber 30 days before a renewal that has a fee. A past renewal date rolls forward a year at a time, so you only enter it once. Use **Sort by** to sort by bill due date, renewal date or person. The app remembers your choice.
- **Weekly Gmail check (optional).** Once a week a scheduled Claude session reads your Gmail for points, trip and card emails and updates the app through `/api/sync`. See [WEEKLY-GMAIL-CHECK.md](WEEKLY-GMAIL-CHECK.md). It's switched off until you add `SYNC_TOKEN` in Vercel.
- **Logos** for airlines, hotels, cards and booking sites. They're loaded from Google's public favicon service, which only sees the company's web address. A colored initial shows if a logo can't load.
- **Filters.** Tap a person (👥 Everyone · Ally · Brad…) and/or pick one company from the drop-down. This works on both Points and Trips, the summary card updates to match, and the app remembers your choice.
- **Easy edits.** Tap any card to change it, or tap **✓ Balance is still correct** to mark it as checked today.
- **Password protected.** Nothing loads until you enter your password.

This folder is completely separate from the rest of the MMtracker repo.

---

## One-time setup in Vercel (about 10 minutes)

### 1. Create a new Vercel project for this folder
1. Go to vercel.com → **Add New… → Project**.
2. Pick the **MMtracker** GitHub repo.
3. Next to **Root Directory**, click **Edit** and choose **`points-app`**. This keeps it separate from your other site.
4. Leave Framework Preset as **Other**. Click **Deploy**. (It will deploy, but it won't work until you finish steps 2–4.)

### 2. Add a database
1. In the new project, open the **Storage** tab.
2. Choose **Upstash for Redis** (free tier is plenty) → **Create** → connect it to this project.
3. That adds the database settings for you automatically. You don't need to copy anything.

### 3. Add your settings (Settings → Environment Variables)

| Name | Value |
|---|---|
| `APP_PASSWORD` | The password you want to use to unlock the app |
| `OPENAI_API_KEY` | Your OpenAI API key. This powers the "read my pasted text" feature. |
| `OPENAI_MODEL` *(optional)* | Which OpenAI model to use. Defaults to `gpt-4o-mini`, the same as WebWatch. |
| `SYNC_TOKEN` *(optional)* | A long random key (at least 24 characters) that lets the weekly Gmail check update the app. Leave it out to keep automatic updates off. |

You can use `ANTHROPIC_API_KEY` (Claude) instead of OpenAI. If both keys are set, Claude is used.

To change your password later, edit `APP_PASSWORD` and redeploy. Every device gets logged out when you do.

### 4. Redeploy
**Deployments** tab → the **⋯** menu on the latest one → **Redeploy**. Then open the site and log in.

**Tip:** On your iPhone, open the site in Safari → Share → **Add to Home Screen**. It then works like an app.

---

## Privacy notes
- The app only stores the **last 4** characters of account numbers.
- Pasted text is sent to the AI (OpenAI or Claude, whichever key you set) to be read, and is not stored. Only the balances you approve are saved.
- Please don't paste passwords or full card numbers.

## Ideas for later (auto-updating)
- **Email forwarding:** many programs email monthly statements. A forwarding address could feed those emails straight into the same "read this text" step.
- **AwardWallet:** a service that already logs into many loyalty programs. Its API could fill this app in automatically.
