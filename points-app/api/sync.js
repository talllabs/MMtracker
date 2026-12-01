import { hasSyncToken, loadData, saveData, backupData, readJson, sendError } from "./_lib.js";
import { cleanPrograms, cleanBookings, cleanCards } from "./_programs.js";

// Used by the weekly Gmail check (a scheduled Claude session), not by the app.
// It sends "Authorization: Bearer <SYNC_TOKEN>" instead of logging in.
//
// GET  /api/sync → everything (same as /api/data)
// POST /api/sync { baseUpdatedAt, programs?, bookings?, cards?, note }
//   Replaces whichever lists are sent, with three safety rules:
//   1. baseUpdatedAt must match the data's current updatedAt (from the GET).
//      If you changed something in the app in between, nothing is saved (409).
//   2. Nothing can be deleted: every existing id must still be in each list sent.
//   3. The data from just before is saved as a backup first.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.SYNC_TOKEN) return res.status(503).json({ error: "Automatic updates are off: SYNC_TOKEN isn't set in Vercel." });
  if (!hasSyncToken(req)) {
    await new Promise((r) => setTimeout(r, 800)); // slows down guessing
    return res.status(401).json({ error: "Wrong or missing sync key" });
  }
  try {
    const data = await loadData();
    if (req.method === "GET") return res.status(200).json(data);
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

    const body = readJson(req);
    if ((body.baseUpdatedAt ?? null) !== (data.updatedAt ?? null)) {
      return res.status(409).json({ error: "The data changed since you read it. GET /api/sync again and redo the changes." });
    }
    const next = { ...data };
    const lists = [
      ["programs", cleanPrograms],
      ["bookings", cleanBookings],
      ["cards", cleanCards],
    ];
    for (const [key, clean] of lists) {
      if (body[key] === undefined) continue;
      const cleaned = clean(body[key]);
      const kept = new Set(cleaned.map((x) => x.id));
      const missing = (data[key] || []).filter((x) => !kept.has(x.id));
      if (missing.length) {
        return res.status(400).json({ error: `Automatic updates can't delete anything, but ${missing.length} item(s) are missing from ${key}.` });
      }
      next[key] = cleaned;
    }
    next.updatedAt = new Date().toISOString();
    const note = `Weekly Gmail check: ${String(body.note || "updated").slice(0, 260)}`;
    next.activity = [{ at: next.updatedAt, note }, ...(data.activity || [])].slice(0, 50);

    await backupData(data);
    await saveData(next);
    return res.status(200).json(next);
  } catch (err) {
    sendError(res, err);
  }
}
