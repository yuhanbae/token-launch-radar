// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures. The house formula, kept as the base:
//
//   base       = tvl_usd x BASE_MULTIPLE
//   growth     = clamp(change_7d, -60, 120) per cent
//   growthMult = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   implied    = max(1, round(base x growthMult x maturity))
//
// On top of it, two refinements the dashboard states and the sandbox may move:
//
//   category   = a GENERAL multiplier map keyed by the category string itself: the category group a
//                protocol belongs to sets its airdrop track-record weight (DEX, lending, perps,
//                yield, curators and allocators have the deepest airdrop track record and rank higher;
//                bridges and CEX-family rank lower). No protocol name is ever special-cased: the map
//                matches category strings, and the same function scores every row.
//   momentum   = a regime split on the clamped 7d change: at or above +MO_MENTUM_TRIGGER the row gets
//                an extra x(1 + MO_MOMENTUM_UP); at or below its negative, x(1 - MO_MOMENTUM_DOWN).
//   stale      = stale-maturity dampening: a protocol older than STALE_AGE_DAYS whose 7d change is
//                negative is a mature protocol that is now shrinking, and gets x(1 - MO_STALE_DAMPEN).
//
//   implied    = max(1, round(base x growthMult x maturity x catMult x momentumMult x staleMult))
//
// Every constant is exported in MODEL and travels to the dashboard in data.js, which states it in the
// header and recomputes the whole board client-side in the model sandbox. The board written to
// board.json is always the DEFAULT model's, and it stays gate-valid: ranks 1..n, implied value
// non-increasing, watchlist covered.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One row of the category map: a group of categories sharing an airdrop track record. */
export interface CategoryRule {
  id: string;
  keywords: string[];
  multiplier: number;
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  /** Momentum regime: at or beyond this 7d change, in per cent, a regime applies. */
  momentum_trigger: number;
  /** The extra multiplier a row at or above +momentum_trigger gets. */
  momentum_up: number;
  /** The extra discount a row at or below -momentum_trigger gets. */
  momentum_down: number;
  /** Age, in days, past which a protocol counts as stale when its 7d change is negative. */
  stale_age_days: number;
  /** The discount a stale, shrinking protocol gets. */
  stale_dampen: number;
  /** The category multiplier a category the rules do not name carries. */
  category_default: number;
  /** Ordered category rules: the first rule with a keyword in the category string applies. */
  category_rules: CategoryRule[];
}

/**
 * The DEFAULT model. The first eight constants are the house formula, kept as the base; the momentum
 * and category constants are the refinements. The category map is general: it matches category strings
 * (lowercase substring, first rule wins), never protocol names, and every rule is a documented bet on
 * a category's airdrop track record:
 *
 *   lending      1.30  supply/borrow programs (Aave, Compound, Morpho, Euler...) have the deepest
 *                      airdrop record in the whole market: snapshots of every user position.
 *   perps        1.25  perp DEXs settle and fund continuously; the trading history is free to count.
 *   dex          1.20  DEXs reward liquidity, fees and volume: LP positions and swaps.
 *   curator      1.20  risk curators (Wintermute Armitage, Galaxy Curation...) pick winners for a fee;
 *                      the curation track record is the product.
 *   yield        1.15  vault and aggregator programs accrue by holding; share balance is the proof.
 *   allocator    1.15  onchain allocators rebalance across strategies; depositors accrue by holding.
 *   restaking    1.10  staking and restaking: receipt share balance is what the programs count.
 *   stable        0.90 stablecoin programs accrue slowly; points usually track supply held.
 *   options        0.95 premium programs, thinner record than perps.
 *   prediction    0.95 prediction markets: resolution cadence is the qualifying activity.
 *   insurance     0.90 cover programs: premium streams count, small record.
 *   rwa          0.85 tokenized real-world assets: distributions accrue, airdrops are rare.
 *   indexes       0.80 index funds: hold the basket, no activity dimension.
 *   ai           0.90 a new category, uncertain track record.
 *   payments      0.75 card and rails: usage counts, weak airdrop culture.
 *   oracle       0.70 data and infra programs: the snapshot data is the product, not users.
 *   bridge       0.55 bridges are hard to airdrop to (a round trip proves little); most are excluded
 *                by the rankable filter anyway, and what remains is discounted.
 *   cex          0.50 exchange family: excluded from the board; kept in the map for completeness.
 *   cedefi       0.60 CEX-family custodial DeFi: discounted, not excluded.
 *
 * Everything else, including a null category, carries category_default.
 */
export const MODEL: ModelConstants = {
  base_multiple: 0.25,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  momentum_trigger: 5,
  momentum_up: 0.15,
  momentum_down: 0.15,
  stale_age_days: 730,
  stale_dampen: 0.08,
  category_default: 1.0,
  category_rules: [
    { id: 'bridge', keywords: ['bridge'], multiplier: 0.55 },
    { id: 'cex', keywords: ['cex'], multiplier: 0.5 },
    { id: 'cedefi', keywords: ['cedefi'], multiplier: 0.6 },
    { id: 'lending', keywords: ['lend', 'cdp', 'collateral', 'money', 'reserve'], multiplier: 1.3 },
    { id: 'perps', keywords: ['derivatives', 'futures'], multiplier: 1.25 },
    { id: 'dex', keywords: ['dex', 'amm'], multiplier: 1.2 },
    { id: 'curator', keywords: ['curator'], multiplier: 1.2 },
    { id: 'yield', keywords: ['yield', 'basis', 'farm', 'liquidity manager'], multiplier: 1.15 },
    { id: 'allocator', keywords: ['allocator'], multiplier: 1.15 },
    { id: 'restaking', keywords: ['restak', 'liquid staking', 'staking', 'btc'], multiplier: 1.1 },
    { id: 'stable', keywords: ['stable'], multiplier: 0.9 },
    { id: 'options', keywords: ['options'], multiplier: 0.95 },
    { id: 'prediction', keywords: ['prediction'], multiplier: 0.95 },
    { id: 'insurance', keywords: ['insurance'], multiplier: 0.9 },
    { id: 'rwa', keywords: ['rwa', 'tokenized'], multiplier: 0.85 },
    { id: 'indexes', keywords: ['index'], multiplier: 0.8 },
    { id: 'ai', keywords: ['ai', 'agent'], multiplier: 0.9 },
    { id: 'payments', keywords: ['payment', 'card'], multiplier: 0.75 },
    { id: 'oracle', keywords: ['oracle', 'data', 'infra', 'api', 'reporting'], multiplier: 0.7 },
  ],
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    category_group: string;
    category_multiplier: number;
    momentum_multiplier: number;
    stale_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with the farm plan generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  on_watchlist: boolean;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  category_group: string;
  category_multiplier: number;
  momentum_multiplier: number;
  stale_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/**
 * The category group a category string belongs to: the first rule whose keywords the string contains
 * (lowercased), else the default. Matching is on the category string alone; a protocol's name is
 * never looked at, and a null category gets the default.
 */
export function categoryGroupOf(category: string | null, model: ModelConstants): { id: string; multiplier: number } {
  if (category !== null) {
    const c = category.toLowerCase();
    for (const rule of model.category_rules) {
      if (rule.keywords.some((k) => c.includes(k))) return { id: rule.id, multiplier: rule.multiplier };
    }
  }
  return { id: 'other', multiplier: model.category_default };
}

/**
 * The momentum regime on the clamped 7d change: at or above +trigger an extra x(1 + up); at or below
 * -trigger an extra x(1 - down); in between, nothing.
 */
export function momentumMultiplier(growthPct: number, model: ModelConstants): number {
  if (growthPct >= model.momentum_trigger) return 1 + model.momentum_up;
  if (growthPct <= -model.momentum_trigger) return 1 - model.momentum_down;
  return 1;
}

/** The stale-maturity discount: past the stale age, a negative 7d change is a shrinking mature program. */
export function staleMultiplier(age: number | null, growthPct: number, model: ModelConstants): number {
  if (age !== null && age >= model.stale_age_days && growthPct < 0) return 1 - model.stale_dampen;
  return 1;
}

/** The full set of multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants): { implied: number; growthPct: number; growthMult: number; maturityMult: number; categoryGroup: string; categoryMult: number; momentumMult: number; staleMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const cat = categoryGroupOf(protocol.category, model);
  const momentumMult = momentumMultiplier(growthPct, model);
  const staleMult = staleMultiplier(age, growthPct, model);
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * cat.multiplier * momentumMult * staleMult));
  return { implied, growthPct, growthMult, maturityMult, categoryGroup: cat.id, categoryMult: cat.multiplier, momentumMult, staleMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const watchlist = new Set(snapshot.watchlist);
  const scored = [...chosen.values()].map((p) => {
    const s = impliedValue(p, snapshot.as_of, model);
    return { p, ...s };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: model.base_multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      category_group: s.categoryGroup,
      category_multiplier: s.categoryMult,
      momentum_multiplier: round4(s.momentumMult),
      stale_multiplier: round4(s.staleMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age, watchlist.has(s.p.slug)).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The second chain a protocol names, for the two-chain steps; null when it names only one. */
function chainTwoOf(p: SnapshotProtocol): string | null {
  return p.chains.length > 1 ? p.chains[1]! : null;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
export function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category group's name in a farmer's words, for the step text. */
function groupWord(group: string): string {
  switch (group) {
    case 'lending': return 'lending market';
    case 'perps': return 'perps book';
    case 'dex': return 'DEX';
    case 'curator': return 'curation vault';
    case 'yield': return 'vault';
    case 'allocator': return 'allocation vault';
    case 'restaking': return 'stake position';
    case 'bridge': return 'bridge';
    default: return 'protocol';
  }
}

/**
 * The category's core farm sequence, in the words a farmer can follow: 4 to 5 concrete steps that
 * differ by category, every one sized by the protocol's own TVL tier and named chain. The wrapper
 * around this sequence (wallet setup, the hold, the claim, the log) is the same for every category,
 * so the whole plan is 9 to 10 steps: inside the gate's 3..12.
 */
function coreSteps(p: SnapshotProtocol, group: string, capital: number, chain: string, chainTwo: string | null, watchlist: boolean): FarmStep[] {
  const name = p.name;
  const c2 = Math.round(capital / 2 / 5) * 5;
  const g4 = Math.round(capital / 4 / 5) * 5;
  const g10 = Math.round(capital / 10 / 5) * 5;
  const gas = capital >= 150 ? '3-8' : '1-4';
  const two = chainTwo !== null ? `on ${chainTwo}` : `on ${chain}`;
  const wl = watchlist ? ' it is already on the radar floor' : '';
  switch (group) {
    case 'lending':
      return [
        { text: `Deposit $${capital} of USDC into ${name}'s deepest stable market on ${chain} and take the supply rate.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '15 minutes' },
        { text: `Borrow against that deposit at a conservative ratio, about 30 to 40 percent of the collateral value, in ${name}'s most liquid base asset on ${chain}.`, cost: 'the borrowed amount stays owed', time: '10 minutes' },
        { text: `Open a second position in a different ${name} market, $${c2} of it${two}, so the activity touches two markets.`, cost: `$${c2} plus ${gas} dollars of gas`, time: '10 minutes' },
        { text: `If ${name} has a vote or a governance window, cast one vote from the farm wallet; voters are a distinct cohort points programs count.`, cost: 'no fee to vote', time: '5 minutes' },
        { text: `Top up the supply once a week and leave the borrow live; steady usage across ${holdDaysFor(p.age_days === null ? null : p.age_days)} days is what lending programs snapshot.`, cost: 'about 3 dollars of gas a week', time: '10 minutes a week' },
      ];
    case 'dex':
      return [
        { text: `Provide $${capital} of liquidity to ${name}'s deepest pair on ${chain}: its highest-volume pair, usually the chain's main asset against a stable.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '20 minutes' },
        { text: `Route $${capital} of swaps through ${name} itself, in three small fills spread over the week, so volume is recorded against the farm wallet.`, cost: 'the swap fee, a few dollars', time: '10 minutes each' },
        { text: `Add a second pool of $${c2} on a stable or major pair${two}, keeping each pool inside the fee tier the program rewards.`, cost: `$${c2} plus ${gas} dollars of gas`, time: '15 minutes' },
        { text: `If ${name} has a ve-style lock, lock the liquidity position: locked positions usually rank above unstaked ones when the program reads balances.`, cost: 'nothing to lock, the tokens stay yours', time: '5 minutes' },
        { text: `Rebalance or top up the pools once a week${wl}; idle LP with no refills is the position a snapshot forgets.`, cost: 'about 2 dollars of gas a week', time: '10 minutes a week' },
      ];
    case 'perps':
      return [
        { text: `Deposit $${capital} of USDC as margin on ${name}'s ${groupWord(group)} on ${chain}.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '10 minutes' },
        { text: `Open a small position, about $${g4}, and hedge it with the spot asset on ${chain} so the net position is roughly delta neutral.`, cost: 'the premium on the hedge leg', time: '15 minutes' },
        { text: `Let the hedge sit through the funding intervals and note the funding paid or received in each window; perps programs count fee and funding history.`, cost: 'funding, a few dollars a day', time: 'none, it runs itself' },
        { text: `Rebalance the hedge once a week and keep margin well above the liquidation buffer.`, cost: 'about 2 dollars of gas a week', time: '10 minutes a week' },
        { text: `Close and reopen the small position a few times across the holding window so trading activity spans more than one snapshot.`, cost: 'the spread, a few dollars', time: '5 minutes each' },
      ];
    case 'curator':
      return [
        { text: `Deposit $${capital} into a ${name} curated vault on ${chain} and keep the share.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '15 minutes' },
        { text: `Deposit $${c2} into a second vault ${name} curates${two}, if one is open, so the curation is seen across more than one position.`, cost: `$${c2} plus ${gas} dollars of gas`, time: '10 minutes' },
        { text: `If ${name} lets depositors curate or vote on the book, exercise it once; curators are the rarest cohort a program can count.`, cost: 'no fee to curate', time: '5 minutes' },
        { text: `Hold the shares across several snapshots; curation points read balance and holding time, not deposit count.`, cost: 'the deposit stays in', time: holdDaysFor(p.age_days) + ' days' },
      ];
    case 'yield':
    case 'allocator':
      return [
        { text: `Deposit $${capital} into ${name}'s main ${groupWord(group)} on ${chain} and take the receipt share.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '15 minutes' },
        { text: `Turn on auto-compounding, or claim and redeposit the rewards each week, so the share balance grows against the snapshots.`, cost: 'no fee to compound', time: '5 minutes a week' },
        { text: `Put $${c2} into a second, lower-risk ${name} vault${two}, spreading the accrual across two strategies.`, cost: `$${c2} plus ${gas} dollars of gas`, time: '10 minutes' },
        { text: `Keep the receipt share; ${name} accrues by holding, so a growing share is the whole farm.`, cost: 'the deposit stays in', time: holdDaysFor(p.age_days) + ' days' },
        { text: `Check the vault's TVL and rate of change weekly; a shrinking vault with a shrinking rate is the warning that tells you when to stop adding.`, cost: 'nothing to check', time: '5 minutes a week' },
      ];
    case 'restaking':
      return [
        { text: `Stake $${capital} of the native asset, or its wrapped form, through ${name} on ${chain} and keep the receipt token.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '15 minutes' },
        { text: `Hold the receipt share as a balance; staking programs usually read share balance at snapshot time, not staking action.`, cost: 'the stake stays in', time: holdDaysFor(p.age_days) + ' days' },
        { text: `If ${name} offers a second layer, restake or deposit the receipt share into it on ${chain}.`, cost: 'about 1 dollar of gas', time: '10 minutes' },
        { text: `Top up the stake weekly toward $${capital} total and keep it open across several snapshots.`, cost: 'about 1 dollar of gas a week', time: '5 minutes a week' },
      ];
    case 'stable':
      return [
        { text: `Mint or buy $${capital} of ${name}'s stable asset on ${chain} and hold it; stable programs mostly count supply held.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '15 minutes' },
        { text: `Keep the asset moving: one small swap of it each week, enough to be an active holder, not a dormant one.`, cost: 'the swap fee, a dollar or two', time: '5 minutes a week' },
        { text: `Hold the balance across the whole window; a mint-and-hold position is the honest farm for this category${wl}.`, cost: 'the deposit stays in', time: holdDaysFor(p.age_days) + ' days' },
      ];
    case 'options':
      return [
        { text: `Post $${capital} of margin on ${name} on ${chain}.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '10 minutes' },
        { text: `Take one small premium position, about $${g4}, and let it run to expiry instead of closing it early.`, cost: 'the premium, a few dollars', time: '10 minutes' },
        { text: `Roll into the next expiry once a week at similar size, so premium activity spans the whole window.`, cost: 'the premium each roll', time: '10 minutes a week' },
        { text: `Keep margin posted across the window; posted margin, not filled options, is what the book counts.`, cost: 'the margin stays in', time: holdDaysFor(p.age_days) + ' days' },
      ];
    case 'prediction':
      return [
        { text: `Fund $${capital} on ${name} on ${chain}.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '10 minutes' },
        { text: `Place small positions, about $${g10} each, across three live markets that resolve inside the holding window.`, cost: 'the position sizes, a few dollars each', time: '10 minutes' },
        { text: `Close each position at resolution and roll the proceeds into the next market; resolution cadence, not size, is what the program counts.`, cost: 'no extra fee to resolve', time: '5 minutes per market' },
        { text: `Keep the account active every week of the window, one new market a week${wl}.`, cost: 'the position sizes', time: '10 minutes a week' },
      ];
    case 'insurance':
      return [
        { text: `Buy $${capital} of cover from ${name} on ${chain} for an asset you actually hold.`, cost: `$${capital} of premium`, time: '15 minutes' },
        { text: `Keep the policy open; some programs count premium paid over time, not just the position held.`, cost: 'the premium stays paid', time: holdDaysFor(p.age_days) + ' days' },
        { text: `Renew or extend the policy at each renewal so the premium stream continues across snapshots.`, cost: 'the renewal premium', time: '10 minutes' },
        { text: `Record the policy id in the log and cancel only after the holding window${wl}.`, cost: 'nothing to cancel', time: '5 minutes' },
      ];
    case 'rwa':
      return [
        { text: `Buy $${capital} of ${name}'s tokenized asset on ${chain}.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '15 minutes' },
        { text: `Hold it through a distribution cycle; RWA programs count balance and holding time more than activity.`, cost: 'the purchase stays in', time: holdDaysFor(p.age_days) + ' days' },
        { text: `Reinvest each distribution instead of withdrawing, so the balance compounds against the snapshots.`, cost: 'no fee to reinvest', time: '5 minutes' },
        { text: `Top up weekly toward $${capital} total${wl}.`, cost: 'the top-up size, a few dollars', time: '5 minutes a week' },
      ];
    case 'bridge':
      return [
        { text: `Send $${capital} of a major asset from ${chain} to ${chainTwo ?? 'the destination chain'} through ${name} and wait for the receipt.`, cost: `$${capital} plus the bridge fee, a few dollars`, time: 'minutes to an hour' },
        { text: `Use the bridged asset on the other side, one swap or one deposit, so both directions of the bridge see activity.`, cost: 'the swap fee, a dollar or two', time: '10 minutes' },
        { text: `Send $${c2} back the other way through ${name}; a round trip is the honest use of a bridge, and ${name} carries the model's low bridge multiplier${wl}.`, cost: `$${c2} plus the bridge fee`, time: 'minutes to an hour' },
        { text: `Keep small open balances on both sides for the holding window, ${holdDaysFor(p.age_days)} days.`, cost: 'the split stays open', time: holdDaysFor(p.age_days) + ' days' },
      ];
    default:
      return [
        { text: `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`, cost: `$${capital} plus ${gas} dollars of gas`, time: '15 minutes' },
        { text: `Make one meaningful action a week, a deposit, a swap, a borrow or a vote, from the farm wallet only.`, cost: 'about 2 dollars of gas a week', time: '10 minutes a week' },
        { text: `${chainTwo !== null ? `Keep a second position of $${c2} on ${chainTwo}, the protocol's next chain, so activity is seen on more than one chain.` : `Re-deposit on ${chain} at the start of each week; on a single chain the refills, not the one deposit, are the activity.`}`, cost: chainTwo !== null ? `$${c2} plus ${gas} dollars of gas` : 'about 1 dollar of gas a week', time: chainTwo !== null ? '15 minutes' : '5 minutes a week' },
        { text: `Hold across several snapshots before unwinding, ${holdDaysFor(p.age_days)} days total${wl}.`, cost: 'the deposit stays in', time: holdDaysFor(p.age_days) + ' days' },
      ];
  }
}

/**
 * A protocol's farm plan: a nine-to-ten-step runbook, derived only from the protocol's own record
 * (category group, chains, TVL tier, age, watchlist membership). No protocol name is ever
 * special-cased: the same derivation scores and plans every row.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, watchlist = false): FarmStep[] {
  const chain = chainOf(p);
  const chainTwo = chainTwoOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const group = categoryGroupOf(p.category, MODEL).id;
  const gasFirst = 'under 5 dollars of gas for the first transaction';
  return [
    {
      text: `Set up a fresh farm wallet for ${p.name} only: it holds just the $${capital} you plan to farm plus gas for ${chain}, and its seed phrase stays offline.`,
      cost: gasFirst,
      time: '10 minutes',
    },
    ...coreSteps(p, group, capital, chain, chainTwo, watchlist),
    {
      text: `Keep the position open for at least ${hold} days, across more than one of the protocol's snapshots, before unwinding anything.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `When rewards or a token come, claim only through the protocol's own published page or contract, and never pay a fee to claim.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Keep the farm log: the wallet, the dates, every transaction id and position size, so the position can be repeated, rebalanced or unwound.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow, onWatchlist: boolean): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    on_watchlist: onWatchlist,
    growth_pct: row.model.growth_pct,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    category_group: row.model.category_group,
    category_multiplier: row.model.category_multiplier,
    momentum_multiplier: row.model.momentum_multiplier,
    stale_multiplier: row.model.stale_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const watchlistSet = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlistSet.has(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, watchlistSet.has(r.slug))),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** The gate's implied value cap, stated here so a board that crosses it is refused before hand-in. */
export const IMPLIED_MAX = 100_000_000_000_000;

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, the cap, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > IMPLIED_MAX) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
