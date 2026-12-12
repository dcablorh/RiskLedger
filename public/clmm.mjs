// Concentrated-liquidity (Uniswap v3 / CLMM) position math, shared by the browser and tests.
// Prices are quote per base (USDC per SOL). Liquidity L is in human units: x = SOL, y = USDC.
import {number, positive, nonnegative, positionUSD, validFeeBps} from './math.mjs';

export const RANGES = Object.freeze({
  full: {key: 'full', label: 'Full range (xy=k)', width: null},
  wide: {key: 'wide', label: 'Wide (±25%)', width: 0.25},
  tight: {key: 'tight', label: 'Tight (±10%)', width: 0.10},
});
export const rangeKey = k => Object.hasOwn(RANGES, k) ? k : 'full';

/** Symmetric price band around the entry price. Full range = (0, ∞). */
export function rangeBounds(price, width) {
  const p = positive(price);
  if (p === null) return null;
  if (width == null) return {pa: 0, pb: Infinity};
  const w = positive(width);
  if (w === null || w >= 1) return null;
  return {pa: p * (1 - w), pb: p * (1 + w)};
}

/** Token amounts held per unit of liquidity at price p for a [pa, pb] position. */
export function amountsPerL(p, pa, pb) {
  const s = Math.sqrt(p), sa = Math.sqrt(pa), sb = Math.sqrt(pb);
  if (p <= pa) return {x: 1 / sa - 1 / sb, y: 0};
  if (p >= pb) return {x: 0, y: sb - sa};
  return {x: 1 / s - (Number.isFinite(sb) ? 1 / sb : 0), y: s - sa};
}
export const valuePerL = (p, pa, pb) => { const a = amountsPerL(p, pa, pb); return a.x * p + a.y; };

/** Liquidity per dollar vs a full-range position with the same capital (1 for full range). */
export function capitalEfficiency(p, pa, pb) {
  const v = valuePerL(p, pa, pb);
  return v > 0 ? 2 * Math.sqrt(p) / v : null;
}

/** Share of position value held in the base token (SOL) at price p. */
export function baseShare(p, pa, pb) {
  const a = amountsPerL(p, pa, pb), v = a.x * p + a.y;
  return v > 0 ? a.x * p / v : null;
}

/** Relative IL vs holding the opening token mix: V_lp(p1)/V_hold(p1) - 1. Includes out-of-range exposure. */
export function rangeIL(p0, p1, width) {
  const a = positive(p0), b = positive(p1), r = rangeBounds(a, width);
  if (a === null || b === null || !r) return null;
  const start = amountsPerL(a, r.pa, r.pb), lp = valuePerL(b, r.pa, r.pb), hold = start.x * b + start.y;
  const il = hold > 0 ? lp / hold - 1 : null;
  return Number.isFinite(il) ? il : null;
}

/** Liquidity (human units) a constant-product pool exposes at price p, from TVL: L = TVL / (2√p). */
export const constantProductLiquidity = (tvl, p) => positive(tvl) && positive(p) ? tvl / (2 * Math.sqrt(p)) : null;

/**
 * Range-aware fee + IL scenario over daily candles. Fees accrue only on days the close sits in range.
 * Share of fees per in-range day:
 *  - activeLiquidity known (CLMM active tick, or xy=k pool L): L_pos / (L_active + L_pos)
 *  - otherwise: pool-average yield (position USD / TVL), flagged as an assumption.
 */
export function rangeScenario({candles, days, windowEnd, tvl, feeBps, lpShare = 1, activeLiquidity = null, width = null, size}) {
  const out = {il: null, ilUSD: null, hodl: null, lpValue: null, fees: null, net: null, feeWindow: null, annualized: null,
    daysInRange: null, daysTotal: null, efficiency: null, bounds: null, shareModel: null, coverage: false, contiguous: false, ratio: null};
  const DAY = 86400;
  if (!Array.isArray(candles) || candles.length < 2) return out;
  const first = candles[0], last = candles.at(-1);
  out.coverage = Number.isSafeInteger(windowEnd) && Number.isInteger(days) && days > 0 && first?.time === windowEnd - days * DAY && last?.time === windowEnd;
  out.contiguous = candles.every((c, i) => !i || c.time - candles[i - 1].time === DAY);
  const p0 = positive(first?.close), p1 = positive(last?.close), usd = positionUSD(size);
  if (!out.coverage || p0 === null || p1 === null) return out;
  const bounds = rangeBounds(p0, width);
  if (!bounds) return out;
  out.bounds = bounds; out.ratio = p1 / p0;
  out.efficiency = capitalEfficiency(p0, bounds.pa, bounds.pb);
  out.il = rangeIL(p0, p1, width);
  const inRange = candles.slice(1).map(c => c.close >= bounds.pa && c.close <= bounds.pb);
  out.daysInRange = inRange.filter(Boolean).length; out.daysTotal = inRange.length;
  if (usd === null) return out;
  const L = usd / valuePerL(p0, bounds.pa, bounds.pb);
  const start = amountsPerL(p0, bounds.pa, bounds.pb);
  out.hodl = L * (start.x * p1 + start.y);
  out.lpValue = L * valuePerL(p1, bounds.pa, bounds.pb);
  out.ilUSD = out.lpValue - out.hodl;
  const fee = validFeeBps(feeBps), share = nonnegative(lpShare), active = positive(activeLiquidity), pool = positive(tvl);
  const vols = candles.slice(1).map(c => nonnegative(c.volume));
  if (fee === null || share === null || share > 1 || !out.contiguous || vols.some(v => v === null)) return out;
  let fees = 0;
  if (active !== null) {
    out.shareModel = 'active-liquidity';
    const s = L / (active + L);
    vols.forEach((v, i) => { if (inRange[i]) fees += v * fee / 10000 * share * s; });
  } else if (pool !== null) {
    out.shareModel = 'pool-average';
    vols.forEach((v, i) => { if (inRange[i]) fees += v * fee / 10000 * share * usd / pool; });
  } else return out;
  if (!Number.isFinite(fees)) return out;
  out.fees = fees; out.net = out.ilUSD + fees;
  out.feeWindow = fees / usd; out.annualized = out.feeWindow * 365 / days;
  return out;
}

/**
 * Non-custodial rebalance plan: the SOL/USDC split a new range position needs at the current price.
 * Keeps a SOL reserve for network fees. Excludes swap fees and slippage. Builds no transaction.
 */
export function rebalancePlan({sol, usdc, price, width = null, size = null, reserveSol = 0.05}) {
  const p = positive(price), s = nonnegative(sol), u = nonnegative(usdc), keep = nonnegative(reserveSol) ?? 0;
  if (p === null || s === null || u === null) return null;
  const bounds = rangeBounds(p, width);
  if (!bounds) return null;
  const availableSol = Math.max(0, s - keep);
  const walletUSD = availableSol * p + u;
  const want = size == null || size === '' ? walletUSD : positionUSD(size);
  if (want === null) return null;
  const deploy = Math.min(want, walletUSD);
  const f = baseShare(p, bounds.pa, bounds.pb);
  const targetSol = deploy * f / p, targetUsdc = deploy * (1 - f);
  let swap = null;
  if (targetSol - availableSol > 1e-9) swap = {from: 'USDC', to: 'SOL', amountIn: (targetSol - availableSol) * p, amountOut: targetSol - availableSol};
  else if (targetUsdc - u > 1e-6) swap = {from: 'SOL', to: 'USDC', amountIn: (targetUsdc - u) / p, amountOut: targetUsdc - u};
  return {price: p, bounds, deployUSD: deploy, walletUSD, reserveSol: Math.min(keep, s), solShare: f, targetSol, targetUsdc, swap,
    efficiency: capitalEfficiency(p, bounds.pa, bounds.pb), capped: want > walletUSD};
}

/** Basis in bps between a live token mark and an analyst-entered reference, optional xStocks multiplier. */
export function referenceBasis(mark, reference, multiplier = 1) {
  const m = positive(mark), r = positive(reference), k = positive(multiplier);
  if (m === null || r === null || k === null) return null;
  const bps = (m / k / r - 1) * 10000;
  return Number.isFinite(bps) ? number(bps) : null;
}
