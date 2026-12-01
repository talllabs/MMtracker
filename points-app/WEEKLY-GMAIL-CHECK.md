# Weekly Gmail check

Once a week a scheduled Claude session reads the last week of Gmail (read only) and updates
Points, Trips and Cards. It talks to the app through **`/api/sync`**, using a secret key
instead of your password.

## Switching it on (one time)

1. **Make a key.** Any long random text works, at least 24 characters. For example, on a Mac open
   Terminal and run `openssl rand -hex 32`, then copy what it prints.
2. **Add it to Vercel.** Open the Points app project → **Settings → Environment Variables** →
   add `SYNC_TOKEN` with that key → **Save**. Then **Deployments → ⋯ → Redeploy**.
3. **Give the same key to Claude.** In the Claude Code session that runs the weekly check, Claude
   asks for it with a secure form (you never paste it into the chat). It's saved for the app's web
   address only.

To switch it off, delete `SYNC_TOKEN` in Vercel and redeploy.

## Safety rules built into `/api/sync`

- It only works with `Authorization: Bearer <SYNC_TOKEN>`. The key can't unlock the normal app.
- **It can't delete anything.** Every existing item must still be in each list sent.
- **It won't overwrite your own changes.** It must send back the `updatedAt` it read. If you
  changed something in the app in between, nothing is saved (409) and the check starts over.
- **A backup is kept.** The data from just before each automatic update is saved in Redis under
  `points-app:data:before-sync`.
- Every update shows in Recent activity as "Weekly Gmail check: …".

## How the weekly check uses it

1. `GET /api/sync` → the current data (`programs`, `bookings`, `cards`, `updatedAt`).
2. Search Gmail for the last 8 days: loyalty balances, bookings / changes / cancellations,
   card statements, "payment due" and "payment received" emails.
3. Change only what the emails show, following the same rules as **Paste an update**:
   - a price or points used is never a balance; trips paid with points come off the matching
     person's balance (once: check `pointsDeducted`);
   - match accounts and cards on owner **and** business vs personal **and** last 4;
   - never store more than the last 4 digits of a card;
   - a new due date means a new bill (`paid: false`); a "payment received" email sets `paid: true`;
   - set `source: "gmail"`, `updatedAt` to now, and a short `evidence` quote;
   - if unsure whose account it is, change nothing and list it in the report.
4. `POST /api/sync` with `{ baseUpdatedAt, programs, bookings, cards, note }`, where `note` is a short
   summary such as "Chase statement $1,234.56 due Dec 15; IHG −28,000 for Holiday Inn".
5. Report what changed, with cards due within 7 days first.
