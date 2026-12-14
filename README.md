# Range Almanac — Solana Liquidity Research Desk

**Pitch:** Before you deposit into a Solana pool, see what the fee estimate leaves out: compare one position across live SOL/USDC pools and price ranges, then export the decision with its sources.

**Track:** [Trading & Financial Markets](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/) · **Live:** https://risk-ledger-nine.vercel.app · Data by CoinGecko API

## Problem

A liquidity provider putting $1,000 into SOL/USDC sees one advertised APR per pool. That number hides three things: the fee tier and the share of fees an LP actually keeps, how often a concentrated range is out of range and earning nothing, and impermanent loss over the same window. Range Almanac puts fees and IL in the same dollars for the same position, across the venues CoinGecko lists, and states every assumption it makes.

## Judge quick start (60 seconds)

1. Open https://risk-ledger-nine.vercel.app, pick **30 days**, press **Load pools**. Four live SOL/USDC pools (Orca, Raydium CLMM, Meteora DLMM, Raydium AMM) load with fee tiers read from each venue's API. The line above the table is a survivorship check over every SOL/USDC pool CoinGecko lists on its first three result pages.
2. Click **Orca**, then switch **Position range** between Full, Wide (±25%) and Tight (±10%). Fees count only in-range days; IL, days in range and capital efficiency update.
3. Click **Meteora**. An amber **Fallback: pool-average fees** badge appears because DLMM active-bin liquidity is not read.
4. In **SPYx basis**, read the live SPYx mark and the automatic cross-issuer check against Ondo SPYON and the Robinhood SPY token. Type a SPY price from your broker: the result is labelled a premium or discount against a *user-supplied* reference, stamped with the time you entered it.
5. Paste any Solana address under **Size from wallet balances**, press **Read balances**, then **Export risk memo**. The memo lists every endpoint used. No transaction is created.

## How CoinGecko data drives it

All CoinGecko calls are made server-side in [`server.mjs`](server.mjs) (function `live()` and `rwaLive()`), with the key in a server-only env var, a 45 s cache, an allowlisted host and no fixture substitution on error.

| Endpoint | Used for | Code |
|---|---|---|
| `/onchain/networks/solana/tokens/{WSOL}/pools?include=dex&page=1` | Pool universe; exact WSOL + USDC mint filter | `server.mjs` `live()` |
| same, `page=2` and `page=3` | Survivorship count (listed vs analysed vs pools under $1k 24h volume) | `server.mjs` `live()` → `public/ui.mjs` `renderPools()` |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` | Daily SOL/USD closes (IL path, in-range days) and daily pool volume (fees) | `server.mjs` `live()` → `public/clmm.mjs` |
| `/onchain/networks/solana/tokens/{SPYx}` | SPYx onchain mark, 24h volume, liquidity | `server.mjs` `rwaLive()` |
| `/onchain/networks/solana/tokens/{SPYx}/pools?include=dex` | Top SPYx pools | `server.mjs` `rwaLive()` |
| `/simple/token_price/solana?contract_addresses={SPYx}…` | CoinGecko aggregate SPYx price | `server.mjs` `rwaLive()` |
| `/simple/price?ids=spdr-s-p-500-etf-ondo-tokenized-etf,spdr-s-p-500-etf-trust-robinhood-tokenized-stock` | Cross-issuer SPY check (tokenized peers, not NYSE Arca) | `server.mjs` `rwaLive()` → `public/ui.mjs` |

## How Solana is used

- Pools are identified by mainnet mint addresses (WSOL, USDC, SPYx `XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W`), never by symbol.
- Raydium CLMM active liquidity and price are read from the PoolState account over Solana RPC; Orca Whirlpool liquidity comes from the Orca API. Both feed the fee-share model in [`public/clmm.mjs`](public/clmm.mjs).
- Wallet sizing: Phantom/Solflare connect or a pasted address → `getBalance` + `getTokenAccountsByOwner` (USDC) over Solana RPC → position size and a rebalance plan (target SOL/USDC split and the swap needed).
- Range Almanac is read-only by design: it signs and sends nothing, so it has no Devnet transactions. Its end-to-end evidence is the set of live runs below.

## Evidence

| Item | Result |
|---|---|
| Tests | `npm test`: 29/29 passing (range IL, fee model, basis, peers, survivorship, fail-closed live adapter, HTTP contract) |
| Live runs on the deployed site, 14 Dec 2026 (UTC) | 7-day, 30-day and 90-day snapshots: 4 pools each with 8 / 31 / 91 daily candles; survivorship check: 7 SOL/USDC pools listed on pages 1–3, 4 analysed, 0 under $1k 24h volume |
| Wallet reads (live) | 3 public mainnet wallets read through `/api/wallet/balances` (CLZgo6…, 5HmfQs…, ecvspN…), each returning SOL, USDC and slot |
| Cross-issuer check (live, 20:39 UTC) | SPYx $707.06 vs Ondo SPYON $704.28 (+39 bps) and Robinhood SPY token $700.33 (+96 bps) |
| Screenshots (live data) | [Pools + survivorship](docs/screenshots/live-01-pools.png) · [Meteora fallback badge](docs/screenshots/live-02-meteora-fallback.png) · [SPYx basis, peers, user-supplied reference](docs/screenshots/live-03-spyx-basis.png) (the 700.12 SPY figure in this capture is an example input) |
| Secret scan (14 Dec 2026) | Full git history (all 17 commits at scan time) and tracked files searched for the live CoinGecko key and Vercel token values, common key patterns (CG-, gh*_, AKIA, PEM, sk-) and 64-byte keypair arrays: 0 matches |
| Cold start (14 Dec 2026) | Fresh `git clone` → `cp .env.example .env` → `npm test` (all passing) → start command → `GET /` returned 200, with no API key set |

## Built since December 1

Range-aware CLMM planner, venue fee tiers and active-liquidity fee share, Meteora pool-average fallback with a visible badge, live SPYx panel with cross-issuer peers and a user-supplied, timestamped basis calculator, survivorship count, wallet sizing with a rebalance plan, and the cited risk memo.

## Limitations

- No licensed NYSE Arca feed: basis against SPY is computed only from a price you type. The automatic check compares other issuers' tokens, not the share price.
- Meteora DLMM active-bin liquidity is not read; DLMM uses the labelled pool-average fee model.
- One pair (SOL/USDC). Survivorship counts cover CoinGecko's first three result pages, and only four pools are modelled.
- Fees are judged on daily closes with today's active liquidity held constant; swap fees and slippage are excluded from the rebalance plan.
- The rebalance plan is advisory; no rebalance transaction is built.

## Reference

### What to verify if a server-side live key is configured (SOL / USDC, 30 days)

| Check | Where |
|---|---|
| Live pools from up to four returned venues (for example Orca Whirlpool, Raydium CLMM, Meteora DLMM, or Raydium AMM) with TVL, 24h volume, and 30 daily candles | Table **01** |
| Fee tiers **auto-filled from venue APIs** (Orca `feeRate 400` → 4 bps, Raydium CLMM `0.0004` → 4 bps, Meteora DLMM `base_fee_pct 0.04` → 4 bps, Raydium AMM `0.0025` → 25 bps), still editable | Table **01**, card **02** |
| **Position Range Selector**: Full range (xy=k), Wide (±25%), Tight (±10%), with CLMM IL, out-of-range exposure, days in range, and capital-efficiency multiplier | Card **02** |
| Fees credited only on in-range days, with **fee share = your liquidity ÷ (active-tick liquidity + yours)** (Orca API / Raydium PoolState over Solana RPC), net of the protocol cut | Card **02**, "Method" |
| Live **SPYx** (`XsoCS1…DF2W`) CoinGecko onchain + aggregate price, 24h volume, pool liquidity, top pools, and endpoint citations | Card **03** |
| SPY reference **basis calculator** (enter a live SPY price → exact bps; optional xStocks multiplier) | Card **03** |
| **Wallet**: connect Phantom/Solflare or paste any address → real SOL + USDC balances over Solana RPC → auto-sized position → **rebalance / range adjustment plan** (exact SOL/USDC split + swap needed) | Card **02**, wallet panel |
| Memo export with range, fee source, share model, plan, SPYx data, and every endpoint | **Export risk memo** |

---

## Setup

**Requirements:** Node.js 22+ (no `npm install` — zero dependencies).

```bash
git clone https://github.com/dcablorh/RiskLedger.git
cd RiskLedger
cp .env.example .env          # secrets stay empty for demo / fail-closed live
npm test                      # offline math + HTTP contract tests
npm run smoke:live            # proves fail-closed without COINGECKO_API_KEY
npm run dev                   # http://127.0.0.1:3811
```

Optional: set `PORT` in `.env` if `3811` is taken. For live pools later, set server-only `COINGECKO_API_KEY` (never `NEXT_PUBLIC_` / `VITE_`).

**Judge path (hosted):** open https://risk-ledger-nine.vercel.app → Load pools → pick a pool → switch **Position range** → paste any Solana address under the wallet panel → **Read balances** → review the rebalance plan → enter a SPY reference in the SPYx card → **Export risk memo**.
**Local preview (no key):** the research desk starts empty. Choose **Load pools** to request live data. Missing provider access is shown as an error.

---

## How CoinGecko API is used

| Mode | Behavior |
|------|----------|
| **Live CoinGecko** | Server BFF `GET /api/coingecko/terminal?mode=live` calls Pro onchain paths with `x-cg-pro-api-key`. |

**Live endpoints (relative to allowlisted `COINGECKO_BASE_URL`, default `https://pro-api.coingecko.com/api/v3`):**

1. `/onchain/networks/solana/tokens/{WSOL}/pools?include=dex&page=1` — discover pools  
2. Filter exact mints: WSOL `So11111111111111111111111111111111111111112` + USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`  
3. `/onchain/networks/solana/pools/{address}/ohlcv/day` — SOL/USD daily OHLCV for the IL path and daily pool volume  
4. `/onchain/networks/solana/tokens/{SPYx}` — SPYx onchain price, 24h volume, total pool liquidity  
5. `/onchain/networks/solana/tokens/{SPYx}/pools?include=dex` — top SPYx pools (price, liquidity, volume)  
6. `/simple/token_price/solana?contract_addresses={SPYx}&vs_currencies=usd&include_24hr_vol=true&include_last_updated_at=true` — CoinGecko aggregate SPYx price  
7. `/simple/price?ids=spdr-s-p-500-etf-ondo-tokenized-etf,spdr-s-p-500-etf-trust-robinhood-tokenized-stock&vs_currencies=usd&include_last_updated_at=true` — cross-issuer tokenized SPY peers  
8. Pool list pages 2 and 3 — survivorship count only  

**Venue fee-tier sources (public, keyless, fixed hosts):** Orca `https://api.orca.so/v2/solana/pools/{id}` (`feeRate`, `protocolFeeRate`, `liquidity`), Raydium `https://api-v3.raydium.io/pools/info/ids?ids={id}` (`feeRate`, CLMM `config.protocolFeeRate`/`fundFeeRate`), Meteora `https://dlmm.datapi.meteora.ag/pools/{id}` (`pool_config.base_fee_pct`, `protocol_fee_pct`). Raydium CLMM active liquidity is read from the PoolState account over Solana RPC. If a venue API fails, the fee field stays empty with a note and is **never guessed**.

Rules: key server-side only; redirect disabled; 45s cache; allowlisted host; errors never substitute fixtures. `GET /api/live/status` reports key presence, not the secret. Smoke: `npm run smoke:live` → `artifacts/live-smoke/` (gitignored).

Attribution on every terminal screen: **Data by CoinGecko API** ([guide](https://brand.coingecko.com/resources/attribution-guide)).

---

## How Solana is used

- **Pair identity:** hardcoded mainnet WSOL + USDC mint addresses for live pool discovery (no symbol guessing).  
- **Venues:** Raydium / Orca / Meteora labels from CoinGecko onchain `dex` relationships when present.  
- **Wallet:** connect Phantom/Solflare or paste any public address. The server calls `getBalance` and `getTokenAccountsByOwner` (USDC mint) through Solana RPC (`SOLANA_RPC_URL` if set, otherwise public mainnet RPC with a fallback). The public address is the only thing sent. It returns the SOL and USDC balances, auto-sizes the position (keeping a 0.05 SOL fee reserve), and builds a **rebalance / range adjustment plan**: the target SOL/USDC split for the selected pool and range at the current pool price, plus the swap needed first. No signature is requested and no transaction is built.  
- **Pool state:** Raydium CLMM `liquidity` / `sqrt_price_x64` read directly from the PoolState account (verified: `sqrt_price`² × 10³ matches the pool price).  
- **Network honesty:** research terminal reads chain state only; no program deploy, signature, or fund movement in this build.  
- **RWA mint:** SPYx `XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W` identity is documented; live basis vs NYSE Arca SPY is **not** claimed.

---

## Estimate conventions (math footnotes)

- **Range IL (Uniswap v3 / CLMM):** the band is `[P0(1−w), P0(1+w)]` around the window's opening close. Per unit of liquidity, `x = 1/√P − 1/√Pb` and `y = √P − √Pa` in range. Below `Pa` the position is all SOL, and above `Pb` it is all USDC. IL is `V_lp(P1) / V_hold(P1) − 1` against holding the opening token mix. Full range (`Pa=0, Pb=∞`) reduces exactly to `2√k/(1+k) − 1` (unit-tested).  
- **Capital efficiency:** `2√P0 / (2√P0 − P0/√Pb − √Pa)`, which is about 8.3× for ±25% and 20.4× for ±10%.  
- **Fees (apples to apples with IL):** `Σ in-range days  dailyPoolVolume × feeTier × LPshare × L_pos / (L_active + L_pos)`. `L_active` is the live active-tick liquidity (Orca API, Raydium PoolState) or `TVL / 2√P` for xy=k pools. It is a current snapshot, assumed constant over the window. Meteora DLMM active-bin liquidity is not read, so DLMM uses the pool-average fee per dollar of TVL while in range. That assumes your range is as concentrated as the average LP, and it is labeled in the UI. DLMM has no full-range option because its positions are bin-bounded. In-range is judged on daily closes.  
- **Net:** LP value − HODL value (IL$) + modeled fees. This is a sensitivity scenario, not a return forecast.  
- **Rebalance plan:** SOL share of value at current price `P` = `x·P / (x·P + y)` for the chosen band. Swap fees and slippage are excluded and labeled.  
- **Basis:** `10_000 × (SPYx / multiplier / SPY_ref − 1)` bps, computed only after you enter a SPY reference price; it is labelled user-supplied and stamped with the entry time. Cross-issuer peers use `10_000 × (SPYx / peer − 1)`. Synthetic demo uses the attested-pair adapter.  
- **Survivorship:** the UI counts every SOL/USDC pool CoinGecko lists on result pages 1–3 and how many traded under $1,000 in 24h; only four are modelled, so the snapshot is not survivorship-free.

Estimates are not financial advice.

---

## Redesign screenshots

The following captures show the Range Almanac local preview, not live-market verification.

- [Desktop research desk](docs/screenshots/range-almanac-desktop.webp) — the original illustration and actual research instrument, with no figures on entry.
- [Mobile research desk](docs/screenshots/range-almanac-mobile.webp) — the initial workspace and its explicit source controls.
- Live-data captures are in the Evidence table above.

Earlier published-release screenshots remain in [the archive](docs/screenshots/README.md). Illustration never represents market data. See [the design system](docs/brand-system.md) for typography, palette, components and truth states.

---

## ≤3 min demo script

See [`docs/demo-script.md`](docs/demo-script.md). Live path summary:

| Time | Beat |
|------|------|
| 0:00–0:20 | Problem: a pool's fee APR hides path-dependent IL, and full-range IL next to concentrated fee yields misleads LPs. The footer shows **Data by CoinGecko API**. |
| 0:20–0:55 | **Live CoinGecko** → Load pools → 4 venues with fee tiers auto-filled from venue APIs. |
| 0:55–1:45 | Orca → switch Full / Wide / Tight → fees fall to in-range days and IL grows outside the band. Show the efficiency multiplier and active-liquidity share note. |
| 1:45–2:15 | Paste a wallet (or connect Phantom) → real SOL/USDC → auto-size → rebalance plan with the exact split and swap. |
| 2:15–2:40 | SPYx card → live CoinGecko price, volume, and liquidity → enter a SPY reference → basis in bps. |
| 2:40–3:00 | Export memo → every endpoint is cited → "no transaction created". |

**Demo video:** coming soon.

---

## Deploy / run URL

- **Hosted (Range Almanac, current `main`):** https://risk-ledger-nine.vercel.app (Vercel, `api/index.mjs` adapter + `vercel.json`). When live access is configured, keep `COINGECKO_API_KEY` as a sensitive server-only env var. Optional `SOLANA_RPC_URL` (https) overrides the public RPC for balance and PoolState reads.
- **Local:** `npm run dev` → http://127.0.0.1:3811

---

## SPYx / NYSE Arca SPY evidence

Live mode shows real CoinGecko SPYx data. The synthetic demo keeps an illustrated pair ($707 scaled SPYx vs $700 SPY = +1.00% / +100 bps) that is clearly labeled.

- [Backed product page](https://assets.backed.fi/products/sp500-xstock) — SPYx tracker; ISIN US78462F1030  
- [Solana Token Directory](https://tokens.solana.com/sp500?solana=XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W) — mint `XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W`  
- [State Street SPY](https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy) — NYSE Arca listing  
- [CoinGecko RWA docs](https://docs.coingecko.com/reference/rwas-id) — tokenized aggregates ≠ underlying spot  
- [xStocks multipliers](https://docs.xstocks.fi/developers/multipliers) — raw × multiplier normalization (calculator input)  

---

## Scope

**Shipped:** live SOL/USDC pool terminal with venue fee tiers, range-aware CLMM IL and fees, active-liquidity fee share, a live SPYx CoinGecko panel with a basis calculator, real wallet balance reads with a rebalance plan, a Markdown memo, a fail-closed live BFF with smoke tests, a synthetic walkthrough, and CoinGecko attribution.

**Not claimed:** an independent live SPY equity feed (peers are other tokenized SPY issuers), survivorship-free retained pool series, Meteora DLMM active-bin liquidity (it uses the labeled pool-average model), or signable rebalance transactions (the plan is non-custodial and advisory).

---

## Attribution & disclaimer

Data by [CoinGecko API](https://www.coingecko.com/en/api) in live mode. Synthetic demo is not CoinGecko data. Estimates are not financial advice. Hackathon build.
