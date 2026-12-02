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

const sameCard = (a, b) =>
  (a.owner || "").toLowerCase() === (b.owner || "").toLowerCase() &&
  (a.last4 || b.last4 ? a.last4 === b.last4 : (a.name || "").toLowerCase() === (b.name || "").toLowerCase());

// Returns true if anything was added (so the caller saves).
export function applySeeds(data) {
  data.seeds = data.seeds || {};
  if (data.seeds[SEED_ID]) return false;
  const now = new Date().toISOString();
  data.cards = data.cards || [];
  let added = 0;
  for (const s of SEED_CARDS) {
    if (data.cards.some((c) => sameCard(c, s))) continue;
    data.cards.push({
      id: `c_seed_${s.owner.toLowerCase()}_${s.last4 || "ccu"}`,
      paid: false, autopay: false, closed: false, minPayment: null, dueDate: null, statementDate: null, notes: null,
      ...s, updatedAt: now, source: "manual",
    });
    added++;
  }
  data.seeds[SEED_ID] = now;
  if (added) {
    data.activity = [{ at: now, note: `Added ${added} credit cards from your list` }, ...(data.activity || [])].slice(0, 50);
  }
  return true;
}
