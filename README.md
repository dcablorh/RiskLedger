# Risk Ledger — Solana LP & RWA risk terminal

**Track:** Trading & Financial Markets (Long Tail)  
Independent entry: compare live Solana LP pools with **range-aware concentrated-liquidity (CLMM) math**, live venue fee tiers, and fee share based on active liquidity. Track a **live SPYx (tokenized S&P 500) mark** from CoinGecko, read a real wallet's SOL/USDC balances, and export a risk memo with a **non-custodial rebalance plan**. No transaction is built, signed, or sent.

**Live demo:** https://risk-ledger-nine.vercel.app (choose **Live CoinGecko** → Load pools; the key is held server-side in Vercel env vars).

> **Honesty:** Synthetic demo is labeled and is **not** CoinGecko data. Live CoinGecko mode is **fail-closed** without a server key and never invents TVL, IL, volume, fee tiers, or prices. In live mode, SPYx prices, volume, and liquidity come from CoinGecko. No independent NYSE Arca SPY feed is connected, so basis is computed only from a SPY reference price that the analyst enters. The +1.00% basis card appears only in the synthetic demo.

### What a judge can verify live (30-day window, SOL/USDC)

| Check | Where |
|---|---|
| Live pools from 4 venues (Orca Whirlpool, Raydium CLMM, Meteora DLMM, Raydium AMM) with TVL, 24h volume, and 30 daily candles | Table **01** |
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

**Judge path (hosted):** open https://risk-ledger-nine.vercel.app → **Live CoinGecko** → Load pools → pick a pool → switch **Position range** → paste any Solana address under the wallet panel → **Read balances** → review the rebalance plan → enter a SPY reference in the SPYx card → **Export risk memo**.  
**Judge path (local, no key):** keep **Synthetic demo** → Load pools → same flow. **Live CoinGecko** without a key shows the honest key-missing error (no fixture swap).

---

## How CoinGecko API is used

| Mode | Behavior |
|------|----------|
| **Synthetic demo** | Local fixtures only. Sources say “Synthetic local scenario”. Not CoinGecko. |
| **Live CoinGecko** | Server BFF `GET /api/coingecko/terminal?mode=live` calls Pro onchain paths with `x-cg-pro-api-key`. |

**Live endpoints (relative to allowlisted `COINGECKO_BASE_URL`, default `https://pro-api.coingecko.com/api/v3`):**

1. `/onchain/networks/solana/tokens/{WSOL}/pools?include=dex&page=1` — discover pools  
2. Filter exact mints: WSOL `So11111111111111111111111111111111111111112` + USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`  
3. `/onchain/networks/solana/pools/{address}/ohlcv/day` — SOL/USD daily OHLCV for the IL path and daily pool volume  
4. `/onchain/networks/solana/tokens/{SPYx}` — SPYx onchain price, 24h volume, total pool liquidity  
5. `/onchain/networks/solana/tokens/{SPYx}/pools?include=dex` — top SPYx pools (price, liquidity, volume)  
6. `/simple/token_price/solana?contract_addresses={SPYx}&vs_currencies=usd&include_24hr_vol=true&include_last_updated_at=true` — CoinGecko aggregate SPYx price  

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
- **Basis:** `10_000 × (SPYx / multiplier / SPY_ref − 1)` bps, computed only after an analyst enters a SPY reference price. Synthetic demo uses the attested-pair adapter.  
- **Survivorship:** live page-1 discovery is active pools only — no survivorship-free claim.

Estimates are not financial advice.

---

## Screenshots

Captured at 1440×900 from the live deploy (https://risk-ledger-nine.vercel.app), Source = **Live CoinGecko**, SOL / USDC, 30 days.

1. [`01-terminal-demo.png`](docs/screenshots/01-terminal-demo.png): live SOL/USDC pools (Orca, Raydium CLMM, Meteora DLMM, Raydium AMM) with model, **auto-filled venue fee tier**, TVL, 24h volume, full-range IL, and IL for the selected range
2. [`02-live-fail-closed.png`](docs/screenshots/02-live-fail-closed.png): Orca position scenario, Wide (±25%) range, with fees credited only on in-range days by active-tick liquidity share, range-aware IL, days in range, capital efficiency, the shaded range band, and a visible assumption note
3. [`03-rwa-basis.png`](docs/screenshots/03-rwa-basis.png): live **SPYx** CoinGecko onchain and aggregate price, 24h volume, pool liquidity, top pools, and the SPY reference basis calculator (no SPY price assumed), with endpoint citations
4. [`04-risk-memo.png`](docs/screenshots/04-risk-memo.png): exported Markdown memo with range, fee source, share model, rebalance plan, SPYx data, endpoints, and timestamps
5. [`05-wallet-plan.png`](docs/screenshots/05-wallet-plan.png): real wallet SOL/USDC balances over Solana RPC and the non-custodial rebalance / range adjustment plan

![Live pools with venue fee tiers](docs/screenshots/01-terminal-demo.png)
![Range-aware CLMM scenario](docs/screenshots/02-live-fail-closed.png)
![Live SPYx panel and basis calculator](docs/screenshots/03-rwa-basis.png)
![Risk memo](docs/screenshots/04-risk-memo.png)
![Wallet balances and rebalance plan](docs/screenshots/05-wallet-plan.png)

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

**Demo video link:** _TBD — Royale to record and paste unlisted URL here._

---

## Deploy / run URL

- **Hosted (production):** https://risk-ledger-nine.vercel.app (Vercel, `api/index.mjs` adapter + `vercel.json`). Live mode uses the server-only `COINGECKO_API_KEY` set as a sensitive Vercel env var. Optional `SOLANA_RPC_URL` (https) overrides the public RPC for balance and PoolState reads.  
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

**Not claimed:** an independent live SPY equity feed, survivorship-free retained pool series, Meteora DLMM active-bin liquidity (it uses the labeled pool-average model), or signable rebalance transactions (the plan is non-custodial and advisory).

---

## Attribution & disclaimer

Data by [CoinGecko API](https://www.coingecko.com/en/api) in live mode. Synthetic demo is not CoinGecko data. Estimates are not financial advice. Hackathon build.
