import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { requireLogin, loadData, readJson, sendError } from "./_lib.js";
import { last4 } from "./_programs.js";

// POST /api/parse { text } → a list of SUGGESTED changes.
// Nothing is saved here. The app shows you the suggestions and you tap "Apply".

export const config = { maxDuration: 60 };

const Change = z.object({
  action: z.enum(["update", "add"]),
  programId: z.string().nullable().describe("id of the existing program for 'update', null for 'add'"),
  owner: z.string().nullable().describe("Whose account this is, if the text says (a person's first name), else null"),
  name: z.string().describe("Program name, e.g. 'United MileagePlus', 'Marriott Bonvoy', 'Chase Ultimate Rewards'"),
  kind: z.enum(["airline", "hotel", "card", "other"]),
  balance: z.number().nullable().describe("Points/miles balance as a plain number, null if not stated"),
  unit: z.string().describe("'miles' or 'points' (or what the program calls them)"),
  tier: z.string().nullable().describe("Elite status / tier if stated"),
  expires: z.string().nullable().describe("Expiration date or rule if stated, as written"),
  memberLast4: z.string().nullable().describe("Last 4 characters of the member/account number if visible. Never more than 4."),
  notes: z.string().nullable().describe("Short useful note from the text about this account (e.g. expected bonus, plan to cancel), else null"),
  asOf: z.string().nullable().describe("Date the balance was true if the text states one (YYYY-MM-DD), else null"),
  evidence: z.string().describe("Short exact quote from the pasted text that shows this number"),
  confidence: z.enum(["high", "medium", "low"]),
  reason: z.string().describe("One short sentence explaining the change, for a non-technical reader"),
});

const Booking = z.object({
  action: z.enum(["update", "add"]),
  bookingId: z.string().nullable().describe("id of the existing booking for 'update' (same confirmation code / same trip), null for 'add'"),
  type: z.enum(["flight", "hotel", "car", "other"]),
  provider: z.string().describe("Company, e.g. 'United', 'Marriott', 'Hertz', 'Airbnb'"),
  owner: z.string().nullable().describe("Traveler / whose booking, first name, if stated"),
  title: z.string().describe("Short label: for flights 'SFO → JFK' (add flight number if known, e.g. 'UA 1234 SFO → JFK'); for hotels the hotel name"),
  location: z.string().nullable().describe("City or address for hotels/cars, else null"),
  startDate: z.string().nullable().describe("Departure / check-in date as YYYY-MM-DD"),
  startTime: z.string().nullable().describe("Departure / check-in time as written, e.g. '7:15 AM'"),
  endDate: z.string().nullable().describe("Return / check-out date as YYYY-MM-DD"),
  confirmation: z.string().nullable().describe("Confirmation / record locator code exactly as written"),
  travelers: z.string().nullable().describe("Names of travelers if listed"),
  price: z.string().nullable().describe("Total price as written, e.g. '$412.30' or '25,000 miles'"),
  cancelBy: z.string().nullable().describe("Last date to cancel for free/refund as YYYY-MM-DD, only if the text states it"),
  cancelPolicy: z.string().nullable().describe("Short summary of the cancellation rule if stated"),
  cancelUrl: z.string().nullable().describe("A manage/cancel/view-reservation link that appears in the text (must start with https://), else null. Never invent a link."),
  status: z.enum(["confirmed", "cancelled"]),
  pointsCost: z.number().nullable().describe("If this booking was paid with points or miles (award / reward night / points redeemed), the number of points or miles taken from the member's OWN balance, as a plain number, else null. For Points + Cash, do NOT count points that were purchased with the cash part."),
  pointsTotal: z.number().nullable().describe("Total points redeemed for the booking including any purchased in Points + Cash (this is what a cancellation refunds), else null"),
  pointsProgram: z.string().nullable().describe("The loyalty program those points came from, e.g. 'IHG One Rewards', 'United MileagePlus', else null"),
  notes: z.string().nullable(),
  evidence: z.string().describe("Short exact quote from the text identifying this booking"),
  confidence: z.enum(["high", "medium", "low"]),
});

const Card = z.object({
  action: z.enum(["update", "add"]),
  cardId: z.string().nullable().describe("id of the existing credit card for 'update' (same issuer and same last 4 digits), null for 'add'"),
  name: z.string().describe("Card name, e.g. 'Chase Sapphire Preferred', 'Amex Gold', 'Citi AAdvantage Executive'"),
  issuer: z.string().nullable().describe("Bank, e.g. 'Chase', 'American Express', 'Citi', 'Capital One'"),
  owner: z.string().nullable().describe("Whose card, first name, if the text says, else null"),
  last4: z.string().nullable().describe("Last 4 digits of the card/account number if shown, e.g. 'ending in 1234'. NEVER more than 4 digits."),
  balance: z.number().nullable().describe("Statement balance (or new balance) in dollars, e.g. 1234.56. Null if not stated. Not the credit limit or available credit."),
  minPayment: z.number().nullable().describe("Minimum payment due in dollars, null if not stated"),
  dueDate: z.string().nullable().describe("Payment due date as YYYY-MM-DD, null if not stated"),
  statementDate: z.string().nullable().describe("Statement closing date as YYYY-MM-DD, null if not stated"),
  paymentReceived: z.boolean().describe("true only if the text says a payment was received/posted/scheduled-and-completed for the current bill"),
  autopay: z.boolean().nullable().describe("true if the text says AutoPay is on, false if it says it's off, else null"),
  closed: z.boolean().nullable().describe("true if the text says this card/account is closed or cancelled, false if it says it's open/active, else null"),
  annualFee: z.number().nullable().describe("Yearly annual fee in dollars if stated (0 for 'no annual fee'), else null"),
  renewalDate: z.string().nullable().describe("When the card renews / the annual fee is charged: 'YYYY-MM-DD', or 'YYYY-MM' if only the month is known, else null"),
  renewalNote: z.string().nullable().describe("Short note about the fee or renewal if stated, e.g. 'First year waived' or 'Plan: cancel July 2027', else null"),
  evidence: z.string().describe("Short exact quote from the text showing the balance or due date"),
  confidence: z.enum(["high", "medium", "low"]),
  reason: z.string().describe("One short sentence for a non-technical reader"),
});

const Result = z.object({
  changes: z.array(Change),
  bookings: z.array(Booking).describe("Flights, hotel stays, car rentals and other reservations found in the text"),
  cards: z.array(Card).describe("Credit cards found in the text: bills (statement balance, minimum payment, due date, payment received) and also plain lists of cards, even with no balance or a $0 balance"),
  warnings: z.array(z.string()).describe("Anything ambiguous the user should double-check"),
});

const SYSTEM = `You read raw text a person copied from airline, hotel and credit card websites, apps, emails or statements, and turn it into (1) points balance updates and (2) travel bookings for their personal tracker.

Rules:
- Only report numbers that are actually in the text. Never guess or estimate a balance.
- The text may list accounts for several people. The same program for two different people is two separate accounts: match on BOTH the program and the owner, and never merge different owners.
- A business account (e.g. "AAdvantage Business", "Marriott Business") is a different account from a person's personal account in the same airline/hotel, even if that person's name appears on the business page. Never merge business and personal accounts; name business ones clearly, e.g. "AAdvantage Business – Meaningful Marketing".
- If the user writes a note in the text saying an account is shared (e.g. "shared: Brad & Ally"), set owner to the names joined with " & ", e.g. "Brad & Ally". Notes the user adds to the pasted text describe how to file it; follow them.
- Before using "update", check that the owner, the account type (business vs personal) and the account number (if both are known) all match the existing program. If any differ or you are unsure, use "add" instead. Never overwrite one person's or one business's account with another's.
- Match to an existing program when it is clearly the same account (e.g. "MileagePlus" = "United MileagePlus", "Amex MR" = "American Express Membership Rewards"). Use action "update" with its programId. Otherwise use "add".
- If the balance shown equals the existing balance, still include it (it confirms the number is current).
- Pending, projected, or "points earned this trip" numbers are NOT the balance. Skip them or mention them in warnings.
- confidence: "high" when the text clearly labels the number as the current balance for that program; "medium" when labelling is a little unclear; "low" when you had to infer which program or which number.
- Never output full account numbers, only the last 4 characters.
- Bookings: list each flight itinerary, hotel stay, car rental or other reservation once. A round trip on one confirmation is ONE booking. Match an existing booking by confirmation code (use "update" with its bookingId). If the text says a booking was cancelled, set status "cancelled".
- If a booking was paid with points or miles (e.g. "Reward Nights", "Total points redeemed 28,000 Points", "award ticket", "miles used"), put the points taken from the member's own balance in pointsCost, the total redeemed in pointsTotal, and the program in pointsProgram. Points + Cash example: "Total points purchased 8,000", "Total points redeemed 22,000" means pointsCost 14,000 and pointsTotal 22,000. Points used for a booking are NOT a balance: never report them as a program balance in changes. A price in points (e.g. "Total price for Stay 102,000 Points", "51,000 points per night") is what the booking cost, so it goes in pointsCost/pointsTotal, never in changes.
- Only put a cancelUrl if that exact https link is in the text. Only put cancelBy if a deadline is stated.
- Credit card bills go in "cards", never in "changes". A card statement or "payment due" email gives the statement balance, minimum payment and due date. Points/rewards earned on a card (e.g. "Ultimate Rewards balance 52,310") are still a points program in "changes".
- A plain list of credit cards (e.g. "Chase IHG One Rewards ending 1042 $0", or a card name with no amount) also goes in "cards", one entry per card, even with no balance, a $0 balance (balance 0) or no last 4. If the list says whose cards they are (e.g. a heading "Brad's credit cards"), set owner. "Closed", "cancelled" or "(Closed)" next to a card means closed true. A "Renewal Date" or "annual fee" line belongs to the card above it: put it in renewalDate / annualFee / renewalNote.
- For cards: the statement balance is NOT the credit limit, available credit or a single purchase amount. Only use numbers labelled as the statement/new/current balance and the minimum payment.
- Match an existing card only when the issuer matches and the last 4 digits match (if both are known). Otherwise "add". Never output more than the last 4 digits.
- "Payment received", "Thank you for your payment" or "payment posted" for the current bill means paymentReceived true.
- If nothing usable is in the text, return empty lists and explain in warnings.`;

export default async function handler(req, res) {
  if (!requireLogin(req, res)) return;
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const { text } = readJson(req);
    if (!text || !String(text).trim()) return res.status(400).json({ error: "Paste some text first." });
    if (String(text).length > 100_000) return res.status(400).json({ error: "That's a lot of text — try pasting one page at a time." });
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) {
      return res.status(500).json({ error: "No AI key found. Add OPENAI_API_KEY (or ANTHROPIC_API_KEY) in Vercel environment variables." });
    }

    const data = await loadData();
    const existing = data.programs.map((p) => ({
      id: p.id, owner: p.owner, name: p.name, kind: p.kind, balance: p.balance, unit: p.unit, tier: p.tier, memberLast4: p.memberLast4,
    }));
    const existingBookings = (data.bookings || []).map((b) => ({
      id: b.id, type: b.type, provider: b.provider, title: b.title, startDate: b.startDate, confirmation: b.confirmation, owner: b.owner,
    }));
    const existingCards = (data.cards || []).map((c) => ({
      id: c.id, name: c.name, issuer: c.issuer, owner: c.owner, last4: c.last4, balance: c.balance, dueDate: c.dueDate, closed: c.closed,
    }));
    const userContent =
      `Today is ${new Date().toISOString().slice(0, 10)}.\n\n` +
      `My existing programs:\n${JSON.stringify(existing, null, 2)}\n\n` +
      `My existing bookings:\n${JSON.stringify(existingBookings, null, 2)}\n\n` +
      `My existing credit cards:\n${JSON.stringify(existingCards, null, 2)}\n\n` +
      `Pasted text:\n<pasted>\n${text}\n</pasted>`;

    // Uses Claude if ANTHROPIC_API_KEY is set, otherwise OpenAI.
    const result = process.env.ANTHROPIC_API_KEY
      ? await readWithClaude(userContent)
      : await readWithOpenAI(userContent);
    if (result.error) return res.status(result.status).json({ error: result.error });

    // Safety net: only "update" an existing program when it really looks like
    // the same account. Otherwise turn it into a new account.
    const checked = result.output.changes.map((c) => {
      if (c.action !== "update") return c;
      const old = data.programs.find((p) => p.id === c.programId);
      const why = old ? differentAccount(c, old, text) : "no such program";
      if (!why) return c;
      const fixed = { ...c, action: "add", programId: null, reason: `${c.reason} (Added as a separate account: ${why}.)` };
      // Don't copy the other account's name/owner onto the new one.
      if (why === "this is a business account" && !/business/i.test(fixed.name)) fixed.name = `${fixed.name.replace(/\s*\(.*\)$/, "")} Business`;
      if (fixed.owner && old && ownerSet(fixed.owner).size && [...ownerSet(fixed.owner)].join() === [...ownerSet(old.owner)].join() && why !== "different owner") fixed.owner = null;
      return fixed;
    });

    // Only keep a balance if that number is really in the pasted text. (The AI sometimes
    // copies the balance it already knows from the app and calls it an update.)
    const kept = checked.filter((c) => c.balance === null || numberInText(c.balance, text));
    const dropped = checked.length - kept.length;
    // A price / points-used number is what a booking cost, never a balance.
    const redeemed = pointsRedeemedInText(text);
    const purchased = pointsPurchasedInText(text);
    const looksLikeCost = (c) => c.balance !== null &&
      (c.balance === redeemed || c.balance === purchased || COST_WORDS.test(`${c.evidence} ${c.reason}`));
    const costRows = kept.filter(looksLikeCost);
    const changes = kept.filter((c) => !looksLikeCost(c));
    const warnings = [...result.output.warnings];
    if (dropped) warnings.push(`Ignored ${dropped} balance${dropped > 1 ? "s" : ""} the AI guessed that ${dropped > 1 ? "aren't" : "isn't"} in your text.`);
    if (costRows.length) warnings.push(`Ignored ${fmtNum(costRows[0].balance)} as a balance: that's what the booking cost, not what's left in the account.`);

    // A note like "shared: Brad & Ally" in the pasted text sets the owner when there's one account.
    const shared = String(text).match(/^\s*shared\s*:\s*([A-Za-z][A-Za-z ,&/+]*?)(?:\s*[—–-]|$)/im);
    if (shared && changes.length === 1) changes[0].owner = shared[1].trim().replace(/\s+and\s+/i, " & ");

    const bookingIds = new Set((data.bookings || []).map((b) => b.id));
    const bookings = result.output.bookings.map((b) => ({
      ...b,
      ...(b.action === "update" && !bookingIds.has(b.bookingId) ? { action: "add", bookingId: null } : {}),
      cancelUrl: b.cancelUrl && /^https:\/\//i.test(b.cancelUrl) && text.includes(b.cancelUrl) ? b.cancelUrl : null,
      // Points used must also really be in the text.
      pointsCost: b.pointsCost && numberInText(b.pointsCost, text) ? b.pointsCost : null,
      pointsTotal: b.pointsTotal && numberInText(b.pointsTotal, text) ? b.pointsTotal : null,
    }));
    // Use "points redeemed" / "points purchased" / a price in points from the text, so
    // a Points + Cash booking only takes the points that came from the balance.
    const costFromRows = costRows.length ? costRows[0].balance : null;
    if (bookings.length === 1 && (redeemed || costFromRows || bookings[0].pointsCost)) {
      const b = bookings[0];
      const total = redeemed || b.pointsTotal || b.pointsCost || costFromRows;
      b.pointsTotal = total;
      b.pointsCost = purchased && purchased < total ? total - purchased : (b.pointsCost && b.pointsCost <= total ? b.pointsCost : total);
      b.pointsProgram ||= b.provider;
    }

    const cards = checkCards(result.output.cards || [], data.cards || [], text, warnings);

    res.status(200).json({ changes, bookings, cards, warnings });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return res.status(429).json({ error: "Too many requests to the AI right now. Wait a minute and try again." });
    }
    if (err instanceof Anthropic.AuthenticationError) {
      return res.status(500).json({ error: "The ANTHROPIC_API_KEY in Vercel isn't valid." });
    }
    sendError(res, err);
  }
}

// ---------- Claude (used when ANTHROPIC_API_KEY is set) ----------
async function readWithClaude(userContent) {
  const client = new Anthropic();
  const response = await client.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    system: SYSTEM,
    messages: [{ role: "user", content: userContent }],
    output_config: { format: zodOutputFormat(Result) },
  });
  if (response.stop_reason === "refusal") {
    return { status: 422, error: "The AI couldn't read that text. Try pasting a smaller part." };
  }
  if (!response.parsed_output) {
    return { status: 502, error: "The AI reply was incomplete. Please try again." };
  }
  return { output: response.parsed_output };
}

// ---------- OpenAI (used when only OPENAI_API_KEY is set) ----------
// Same approach as webwatch_monitor.py: a direct call, with the model set by
// OPENAI_MODEL (defaults to gpt-4o-mini).
async function readWithOpenAI(userContent) {
  const { $schema, ...schema } = z.toJSONSchema(Result);
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: userContent },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "points_updates", strict: true, schema },
      },
    }),
  });
  const body = await r.json().catch(() => ({}));
  if (r.status === 401) return { status: 500, error: "The OPENAI_API_KEY in Vercel isn't valid." };
  if (r.status === 429) return { status: 429, error: "Too many requests to the AI right now (or your OpenAI account is out of credit). Try again in a minute." };
  if (!r.ok) return { status: 502, error: `OpenAI error: ${body.error?.message || r.status}` };

  const message = body.choices?.[0]?.message;
  if (message?.refusal) return { status: 422, error: "The AI couldn't read that text. Try pasting a smaller part." };
  let parsed;
  try {
    parsed = Result.safeParse(JSON.parse(message?.content || ""));
  } catch {
    parsed = { success: false };
  }
  if (!parsed.success) return { status: 502, error: "The AI reply was incomplete. Please try again." };
  return { output: parsed.data };
}

// ---------- Is this really the same account? ----------
const BUSINESS = /\bbusiness\b|\bcorporate\b|\bcompany account\b/i;
const ownerSet = (o) =>
  new Set(String(o || "").toLowerCase().split(/\s*(?:&|,|\/|\+|\band\b)\s*/).map((x) => x.trim()).filter(Boolean));

export function differentAccount(change, existing, pastedText = "") {
  // Business vs personal
  const newIsBusiness = BUSINESS.test(`${change.name} ${change.reason} ${change.evidence}`) ||
    /aadvantage business|business account|business program|business rewards/i.test(pastedText);
  const oldIsBusiness = BUSINESS.test(existing.name || "");
  if (newIsBusiness !== oldIsBusiness) return newIsBusiness ? "this is a business account" : "the existing one is a business account";

  // Different owners (e.g. "Brad & Ally" vs "Ally")
  const a = ownerSet(change.owner);
  const b = ownerSet(existing.owner);
  if (a.size && b.size && (a.size !== b.size || [...a].some((x) => !b.has(x)))) return "different owner";

  // Different account numbers
  const n1 = String(change.memberLast4 || "").toLowerCase();
  const n2 = String(existing.memberLast4 || "").toLowerCase();
  if (n1 && n2 && n1 !== n2) return "different account number";
  return null;
}

// ---------- Credit card bills: only keep what's really in the text ----------
export function checkCards(found, existingCards, text, warnings = []) {
  let guessed = 0;
  const out = found.map((c) => {
    const card = { ...c, last4: last4(c.last4) };
    // Numbers the AI made up (not in the text) are dropped.
    if (card.balance !== null && !moneyInText(card.balance, text)) { card.balance = null; guessed++; }
    if (card.minPayment !== null && !moneyInText(card.minPayment, text)) { card.minPayment = null; guessed++; }
    if (card.last4 && !String(text).replace(/\D+/g, " ").split(" ").some((d) => d.endsWith(card.last4))) card.last4 = null;
    if (card.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(card.dueDate)) card.dueDate = null;
    if (card.statementDate && !/^\d{4}-\d{2}-\d{2}$/.test(card.statementDate)) card.statementDate = null;
    if (card.renewalDate && !/^\d{4}-\d{2}(-\d{2})?$/.test(card.renewalDate)) card.renewalDate = null;
    if (card.annualFee !== null && card.annualFee !== undefined && card.annualFee !== 0 && !moneyInText(card.annualFee, text)) { card.annualFee = null; guessed++; }
    // Only "update" a card that exists and really is the same card.
    if (card.action === "update") {
      const old = existingCards.find((x) => x.id === card.cardId);
      const sameNumber = !old || !old.last4 || !card.last4 || old.last4 === card.last4;
      if (!old || !sameNumber) {
        card.action = "add";
        card.cardId = null;
        if (old) card.reason = `${card.reason} (Added as a separate card: different card number.)`;
      }
    } else {
      card.cardId = null;
      // Same last 4 (and same owner, if both are known) = the card you already have. No duplicates.
      const owner = (card.owner || "").toLowerCase();
      const match = card.last4 && existingCards.filter((x) => x.last4 === card.last4 &&
        (!owner || !x.owner || x.owner.toLowerCase().startsWith(owner) || owner.startsWith(x.owner.toLowerCase())));
      if (match && match.length === 1) { card.action = "update"; card.cardId = match[0].id; }
    }
    return card;
  // Keep cards with no balance yet too (e.g. a list of cards), but only if the card is
  // really in the text: its last 4 digits, or a distinctive word from its name.
  }).filter((c) => c.name && String(c.name).trim() &&
    (c.balance !== null || c.minPayment !== null || c.dueDate || c.paymentReceived || c.last4 || c.renewalDate || nameInText(c, text)));
  if (guessed) warnings.push(`Ignored ${guessed} card amount${guessed > 1 ? "s" : ""} the AI guessed that ${guessed > 1 ? "aren't" : "isn't"} in your text.`);
  return out;
}

const GENERIC = new Set(["card", "credit", "visa", "mastercard", "signature", "infinite", "world", "elite", "rewards", "business", "preferred", "platinum", "select", "bank", "the", "and"]);
function nameInText(c, text) {
  const t = String(text).toLowerCase();
  const words = `${c.name} ${c.issuer || ""}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !GENERIC.has(w));
  return words.some((w) => t.includes(w));
}

// "$1,234.56" in the text matches 1234.56; "$1,234" matches 1234.
export function moneyInText(n, text) {
  const want = Math.round(Number(n) * 100);
  const found = String(text).match(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g) || [];
  return found.some((s) => Math.round(Number(s.replace(/,/g, "")) * 100) === want);
}

// ---------- Checks against the pasted text ----------
// Every number written in the text, without commas/spaces: "28,000" -> "28000".
function numbersIn(text) {
  // Digit groups may be split by commas or a space on the SAME line ("19,412", "19 412"),
  // never across a line break, so separate numbers aren't glued together.
  const found = String(text).match(/\d{1,3}(?:[,\u00a0 ]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) || [];
  return new Set(found.map((n) => n.replace(/[,\u00a0 ]/g, "").replace(/\.0+$/, "")));
}
export function numberInText(n, text) {
  return numbersIn(text).has(String(Math.round(Number(n))));
}
const NUM = "(\\d{1,3}(?:,\\d{3})+|\\d{3,7})";
const firstNumber = (t, patterns) => {
  for (const p of patterns) {
    const m = String(t).match(new RegExp(p, "i"));
    if (m) return Number(m[1].replace(/,/g, ""));
  }
  return null;
};
// "Total points redeemed 28,000 Points", "Miles redeemed: 25,000", "28,000 points used"
// (A "Total ... redeemed" line wins over per-night lines like "Nightly points used".)
export function pointsRedeemedInText(text) {
  return firstNumber(text, [
    `total\\s+(?:points|miles)\\s+redeemed\\W{0,40}?${NUM}`,
    `(?:points|miles)\\s+redeemed\\W{0,40}?${NUM}`,
    `${NUM}\\s*(?:points|miles|pts)\\s*redeemed`,
    `total\\s+(?:points|miles)\\s+used\\W{0,40}?${NUM}`,
    `${NUM}\\s*(?:points|miles|pts)\\s*used`,
    // Hilton etc.: "Total price for Stay 102,000 Points", "Total for stay: 102,000 Points"
    `total\\s+(?:price|cost|charges?)(?:\\s+for\\s+(?:the\\s+|your\\s+)?(?:stay|trip|reservation|booking))?\\W{0,40}?${NUM}\\s*(?:points|pts|miles)`,
    `total\\s+for\\s+(?:the\\s+|your\\s+)?(?:stay|trip|reservation|booking)\\W{0,40}?${NUM}\\s*(?:points|pts|miles)`,
  ]);
}
const COST_WORDS = /\b(?:price|cost|redeem\w*|purchas\w*|charge\w*|per night|nightly|paid|fare)\b|points?\s+used/i;
const fmtNum = (n) => Number(n).toLocaleString("en-US");
// Points + Cash: "Total points purchased 8,000 Points"
export function pointsPurchasedInText(text) {
  return firstNumber(text, [`(?:points|miles)\\s+purchased\\W{0,40}?${NUM}`, `${NUM}\\s*(?:points|miles)\\s*purchased`]);
}
