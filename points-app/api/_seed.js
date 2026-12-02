// Cards added once, automatically, the first time the app loads after this update.
// They're only added if a card with the same owner and last 4 isn't there already,
// and never again after that (even if you delete one).
// Only the last 4 digits are stored.

const SEED_ID = "cards-2026-12-02";

const ally = (name, issuer, last4, extra = {}) => ({ name, issuer, owner: "Ally", last4, balance: 0, ...extra });
const brad = (name, issuer, last4, extra = {}) => ({ name, issuer, owner: "Brad", last4, balance: 0, ...extra });
const closed = { closed: true };

export const SEED_CARDS = [
  ally("Amex Delta SkyMiles Blue", "American Express", "8100"),
  ally("Barclays Hawaiian Airlines Mastercard", "Barclays", "2132"),
  ally("Bank of America Atmos / Alaska Airlines Visa Signature", "Bank of America", "0326", closed),
  ally("Bank of America Atmos Rewards Ascent Visa Signature", "Bank of America", "2232", closed),
  ally("Chase IHG One Rewards", "Chase", "1042"),
  ally("Citi AAdvantage Platinum Select World Elite Mastercard", "Citi", "6953"),
  ally("Citi AAdvantage Business Mastercard", "Citi", "2786", closed),
  ally("U.S. Bank Business Cash+", "U.S. Bank", "2092"),
  ally("Frontier Airlines World Mastercard", null, "1593"),

  brad("CitiBusiness AAdvantage Business World Elite Mastercard (Meaningful Marketing)", "Citi", "8067"),
  brad("Citi AAdvantage Platinum Select World Elite Mastercard", "Citi", "4003"),
  brad("Chase IHG One Rewards Traveler", "Chase", "3661"),
  brad("Bilt Mastercard", "Bilt", "6615"),
  brad("Bank of America Atmos Rewards Ascent Visa Signature", "Bank of America", "7482", closed),
  brad("Bank of America Premium Rewards Elite Visa Infinite", "Bank of America", "3933"),
  brad("CCU Visa", "Consumers Credit Union", null, { balance: null, notes: "Consumers Credit Union. Last 4 digits not known yet." }),
];

// Batch 2 (Dec 2): cards that were missing from the first list. Only added if no card
// with that last 4 exists yet (you may have added them yourself).
export const SEED_CARDS_2 = [
  ally("Bank of America Atmos Rewards Summit Visa Infinite", "Bank of America", "2429"),
  ally("Chase Sapphire Reserve", "Chase", "7809"),
  ally("Chase Ink Business Unlimited", "Chase", "7877"),
  ally("U.S. Bank Business Cash+ (central bill account)", "U.S. Bank", "8085", { notes: "Central bill account. Secondary card ending 2092." }),
  brad("Chase Prime Visa", "Chase", "4663"),
];

// Annual fee + renewal info from your list (Dec 2). Only fills fields that are still empty.
// renewalDate is "YYYY-MM" or "YYYY-MM-DD"; the app rolls it forward to the next yearly renewal.
const RENEWALS = [
  ["Ally", "2429", { renewalDate: "2027-03-02", renewalNote: "Approved Feb 28, 2026" }],
  ["Ally", "8100", { renewalDate: "2026-06", annualFee: 0 }],
  ["Ally", "2132", { renewalDate: "2025-10" }],
  ["Ally", "0326", { renewalDate: "2025-08" }],
  ["Ally", "7809", { renewalDate: "2025-06" }],
  ["Ally", "1042", { renewalDate: "2025-11-30", renewalNote: "Approved Nov 30, 2024" }],
  ["Ally", "7877", { renewalDate: "2025-11" }],
  ["Ally", "1593", { renewalDate: "2027-06", annualFee: 99, renewalNote: "$0 first year, $99 after. Approved May 9, 2026" }],
  ["Ally", "8085", { renewalNote: "No renewal date (cash back promo structure)" }],
  ["Ally", "2092", { renewalNote: "No renewal date (cash back promo structure)" }],
  ["Brad", "4003", { renewalDate: "2027-03-25", annualFee: 95, renewalNote: "First year waived. Opened Mar 28, 2026" }],
  ["Brad", "8067", { renewalDate: "2026-04" }],
  ["Brad", "7482", { renewalDate: "2026-08-30", annualFee: 95 }],
  ["Brad", "3933", { annualFee: 550, renewalNote: "Plan: cancel in July 2027" }],
  ["Brad", "3661", { renewalDate: "2027-06", renewalNote: "Approved June 16, 2025" }],
  ["Brad", "4663", { annualFee: 0 }],
  ["Brad", "6615", { annualFee: 0 }],
];

// Each batch runs once. A card already there (same owner + last 4) is skipped.
const BATCHES = [
  { id: SEED_ID, cards: SEED_CARDS },
  {
    id: "cards-2026-12-02b",
    cards: SEED_CARDS_2,
    anyOwner: true,
    // The 2092 card is the secondary card on the 8085 bill: say so on it.
    tidy(cards) {
      const c = cards.find((x) => x.last4 === "2092");
      if (c && !c.notes) c.notes = "Secondary card on the U.S. Bank central bill account ending 8085. The bill shows on 8085.";
    },
  },
  {
    id: "renewals-2026-12-02",
    cards: [],
    tidy(cards) {
      for (const [owner, last4, info] of RENEWALS) {
        const c = cards.find((x) => x.last4 === last4 && (x.owner || "").toLowerCase().startsWith(owner.toLowerCase()))
          || cards.find((x) => x.last4 === last4);
        if (!c) continue;
        for (const [k, v] of Object.entries(info)) if (c[k] === null || c[k] === undefined || c[k] === "") c[k] = v;
      }
    },
  },
];

const sameCard = (a, b) =>
  (a.owner || "").toLowerCase() === (b.owner || "").toLowerCase() &&
  (a.last4 || b.last4 ? a.last4 === b.last4 : (a.name || "").toLowerCase() === (b.name || "").toLowerCase());

// Returns true if anything changed (so the caller saves).
export function applySeeds(data) {
  data.seeds = data.seeds || {};
  data.cards = data.cards || [];
  let changed = false;
  for (const batch of BATCHES) {
    if (data.seeds[batch.id]) continue;
    const now = new Date().toISOString();
    let added = 0;
    for (const s of batch.cards) {
      if (data.cards.some((c) => sameCard(c, s) || (batch.anyOwner && s.last4 && c.last4 === s.last4))) continue;
      data.cards.push({
        id: `c_seed_${s.owner.toLowerCase()}_${s.last4 || "ccu"}`,
        paid: false, autopay: false, closed: false, minPayment: null, dueDate: null, statementDate: null, notes: null,
        ...s, updatedAt: now, source: "manual",
      });
      added++;
    }
    if (batch.tidy) batch.tidy(data.cards);
    data.seeds[batch.id] = now;
    if (added) {
      data.activity = [{ at: now, note: `Added ${added} credit card${added > 1 ? "s" : ""} from your list` }, ...(data.activity || [])].slice(0, 50);
    }
    changed = true;
  }
  return changed;
}
