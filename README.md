<div align="center">

# Range Almanac

**Before you add liquidity: compare what a Solana pool might earn in fees with what the same position might lose versus holding.**

[![live demo: risk-ledger-nine.vercel.app](https://img.shields.io/badge/live%20demo-risk--ledger--nine.vercel.app-2ea44f?style=flat-square)](https://risk-ledger-nine.vercel.app/)
[![demo video: YouTube](https://img.shields.io/badge/demo%20video-YouTube-d73a49?style=flat-square)](https://youtu.be/1uU5mZodXz0)
[![track: Trading & Financial Markets](https://img.shields.io/badge/track-Trading%20&%20Financial%20Markets-5a4fcf?style=flat-square)](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/)
[![tests: 31 passing](https://img.shields.io/badge/tests-31%20passing-brightgreen?style=flat-square)](#evidence)
[![mode: read-only, signs nothing](https://img.shields.io/badge/mode-read--only,%20signs%20nothing-555?style=flat-square)](#how-solana-is-used)
[![data by: CoinGecko API](https://img.shields.io/badge/data%20by-CoinGecko%20API-8cc351?style=flat-square)](https://www.coingecko.com/en/api)

<a href="https://youtu.be/1uU5mZodXz0"><img src="https://img.youtube.com/vi/1uU5mZodXz0/hqdefault.jpg" alt="Watch the Range Almanac demo video" width="480"></a>

[**Live demo**](https://risk-ledger-nine.vercel.app/) · [**Watch the demo video**](https://youtu.be/1uU5mZodXz0) · [**Trading & Financial Markets track**](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/)

</div>

Range Almanac helps Solana liquidity providers compare **what a pool might earn in fees with what the same position might lose versus holding SOL and USDC**. Set a position size, compare pools and price ranges, and export a risk memo with the data and assumptions behind the comparison.

Range Almanac is the product name. The repository and the Vercel project keep the original `RiskLedger` slug (`risk-ledger-nine.vercel.app`).

Submitted to the Superteam Earn **Long Tail** hackathon (Superteam x CoinGecko). Data by CoinGecko API.

## Why it matters

A high advertised APR tells you little about your own position. A tight range can collect a larger share of fees while the price stays inside it. Outside the range, the position stops earning fees and may end up holding mostly the asset you were trying to balance. Range Almanac puts both sides of that trade-off in dollars over the same historical window.

## What judges can verify

| Criterion | What Range Almanac does | Where to look |
|---|---|---|
| **Usefulness** | Puts fees and impermanent loss in dollars over the same 7, 30 or 90 day window for **Full**, **Wide (±25%)** and **Tight (±10%)** ranges, with days in range and the result versus holding. Exports a risk memo with its sources, and counts how many pools were listed, analysed and illiquid. | [Try it](#try-it) · [Estimate conventions](#estimate-conventions-math-footnotes) |
| **CoinGecko API** | Server-side calls for the SOL/USDC pool universe (three result pages), daily pool OHLCV for the IL path and fee volume, and SPYx onchain and aggregate prices with a cross-issuer SPY check. No fixture substitution on error. | [How CoinGecko data drives it](#how-coingecko-data-drives-it) |
| **Solana integration** | Reads Raydium CLMM active liquidity from the PoolState account over Solana RPC, sizes a position from a wallet's SOL and USDC balances, and previews the rebalance swap as an unsigned Jupiter transaction simulated on Solana RPC. | [How Solana is used](#how-solana-is-used) |
| **Technical depth** | A CLMM range IL model whose full-range case reduces exactly to `2√k/(1+k) − 1` (unit-tested), a fee-share model using active liquidity, labelled fallbacks, a survivorship check, and 31 passing tests. | [Evidence](#evidence) |

## Architecture

```mermaid
flowchart LR
  U["LP: window, position size, range"] --> S["Range Almanac server"]
  S -->|"SOL and USDC pools, daily OHLCV, SPYx prices"| CG["CoinGecko API"]
  S -->|"Raydium PoolState, wallet balances, simulateTransaction"| RPC["Solana RPC"]
  S -->|"Whirlpool liquidity"| Orca["Orca API"]
  S -->|"unsigned swap transaction for the rebalance step"| Jup["Jupiter"]
  S --> Model["Range IL and fee-share model"]
  Model --> UI["Pool comparison and risk memo export"]
  UI --> U
```

## Screenshots

Captured from the live deployment with live CoinGecko data (14 and 15 Dec 2026). [Full-page capture of the research desk](docs/screenshots/range-almanac-02-research-desk.png).

| | |
|---|---|
| <img src="docs/screenshots/range-almanac-01-home.png" width="420" alt="Home: open a pool snapshot"> | <img src="docs/screenshots/live-01-pools.png" width="420" alt="Pools with survivorship count"> |
| <sub>Home: open a pool snapshot</sub> | <sub>Pools with survivorship count</sub> |
| <img src="docs/screenshots/live-02-meteora-fallback.png" width="420" alt="Meteora pool with the labelled pool-average fallback"> | <img src="docs/screenshots/live-03-spyx-basis.png" width="420" alt="SPYx basis and peers (the 700.12 SPY figure is an example input)"> |
| <sub>Meteora pool with the labelled pool-average fallback</sub> | <sub>SPYx basis and peers (the 700.12 SPY figure is an example input)</sub> |

## Try it

1. Open the app, select **30 days**, and choose **Load pools**.
2. Select a SOL/USDC pool. Compare **Full**, **Wide (±25%)**, and **Tight (±10%)** where available. Look at the days in range, the fee estimate, and the result versus holding.
3. Select a Meteora pool to see the labeled pool-average fallback. Optionally paste a public wallet address to size a position from its SOL and USDC balances.
4. Choose **Export risk memo** to save the comparison with its sources. For SPYx, you can also compare other issuers' tokens and enter your own SPY reference price.

More detail: [demo walkthrough](docs/demo-script.md).

## Evidence

| Item | Result |
|---|---|
| Tests | `npm test`: 31/31 passing (range IL, fee model, basis, peers, survivorship, fail-closed live adapter, HTTP contract, unsigned rebalance-swap preview) |
| Live runs on the deployed site, 14 Dec 2026 (UTC) | 7-day, 30-day and 90-day snapshots: 4 pools each with 8 / 31 / 91 daily candles; survivorship check: 7 SOL/USDC pools listed on pages 1–3, 4 analysed, 0 under $1k 24h volume |
| Wallet reads (live) | 3 public mainnet wallets read through `/api/wallet/balances` (CLZgo6…, 5HmfQs…, ecvspN…), each returning SOL, USDC and slot |
| Cross-issuer check (live, 20:39 UTC) | SPYx $707.06 vs Ondo SPYON $704.28 (+39 bps) and Robinhood SPY token $700.33 (+96 bps) |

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
- **Unsigned rebalance-swap preview** (`/api/rebalance/preview`, `server.mjs` `rebalancePreview()`): for the swap the plan needs, Jupiter builds the exact transaction for that wallet, the server checks that every signature slot is still empty, and Solana RPC runs `simulateTransaction` with signature verification off. The page shows the route, minimum output, transaction size and version, compute units and the programs it would call, or the simulation error (for example when the wallet lacks the input token). Range Almanac never holds a key, never requests a signature and never sends a transaction. Checked live on 15 Dec 2026 against wallet `CLZgo6…`: a 0.5 SOL → USDC preview simulated successfully (79,027 compute units, unsigned v0 transaction, 559 bytes); a 20 USDC → SOL preview showed the simulation error instead.
- Range Almanac is read-only by design: it signs and sends nothing (the swap preview is built and simulated unsigned), so it has no Devnet transactions. Its end-to-end evidence is the set of live runs in the Evidence section above.

## Limitations

- No licensed NYSE Arca feed: basis against SPY is computed only from a price you type. The automatic check compares other issuers' tokens, not the share price.
- Meteora DLMM active-bin liquidity is not read; DLMM uses the labelled pool-average fee model.
- One pair (SOL/USDC). Survivorship counts cover CoinGecko's first three result pages, and only four pools are modelled.
- Fees are judged on daily closes with today's active liquidity held constant; swap fees and slippage are excluded from the rebalance plan.
- The rebalance plan is advisory. The swap step can be previewed as an unsigned Jupiter transaction simulated on Solana RPC; the liquidity-deposit step (opening the CLMM position) is not built.

## Estimate conventions (math footnotes)

- **Range IL (Uniswap v3 / CLMM):** the band is `[P0(1−w), P0(1+w)]` around the window's opening close. Per unit of liquidity, `x = 1/√P − 1/√Pb` and `y = √P − √Pa` in range. Below `Pa` the position is all SOL, and above `Pb` it is all USDC. IL is `V_lp(P1) / V_hold(P1) − 1` against holding the opening token mix. Full range (`Pa=0, Pb=∞`) reduces exactly to `2√k/(1+k) − 1` (unit-tested).  
- **Capital efficiency:** `2√P0 / (2√P0 − P0/√Pb − √Pa)`, which is about 8.3× for ±25% and 20.4× for ±10%.  
- **Fees (apples to apples with IL):** `Σ in-range days  dailyPoolVolume × feeTier × LPshare × L_pos / (L_active + L_pos)`. `L_active` is the live active-tick liquidity (Orca API, Raydium PoolState) or `TVL / 2√P` for xy=k pools. It is a current snapshot, assumed constant over the window. Meteora DLMM active-bin liquidity is not read, so DLMM uses the pool-average fee per dollar of TVL while in range. That assumes your range is as concentrated as the average LP, and it is labeled in the UI. DLMM has no full-range option because its positions are bin-bounded. In-range is judged on daily closes.  
- **Net:** LP value − HODL value (IL$) + modeled fees. This is a sensitivity scenario, not a return forecast.  
- **Rebalance plan:** SOL share of value at current price `P` = `x·P / (x·P + y)` for the chosen band. Swap fees and slippage are excluded and labeled.  
- **Basis:** `10_000 × (SPYx / multiplier / SPY_ref − 1)` bps, computed only after you enter a SPY reference price; it is labelled user-supplied and stamped with the entry time. Cross-issuer peers use `10_000 × (SPYx / peer − 1)`.  
- **Survivorship:** the UI counts every SOL/USDC pool CoinGecko lists on result pages 1–3 and how many traded under $1,000 in 24h; only four are modelled, so the snapshot is not survivorship-free.

Estimates are not financial advice.

## Run locally

Requires Node.js 22+. No dependency install is needed.

```sh
git clone https://github.com/dcablorh/RiskLedger.git
cd RiskLedger
cp .env.example .env
npm test
npm run dev
```

Open http://127.0.0.1:3811. Add a server-side `COINGECKO_API_KEY` in `.env` to load live data. With no key, live requests show an error instead of sample prices. Use `npm run smoke:live` to check that behavior. Keep keys out of Git and the browser.

## SPYx reference links

Live mode shows real CoinGecko SPYx data.

- [Backed product page](https://assets.backed.fi/products/sp500-xstock) — SPYx tracker; ISIN US78462F1030  
- [Solana Token Directory](https://tokens.solana.com/sp500?solana=XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W) — mint `XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W`  
- [State Street SPY](https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy) — NYSE Arca listing  
- [CoinGecko RWA docs](https://docs.coingecko.com/reference/rwas-id) — tokenized aggregates ≠ underlying spot  
- [xStocks multipliers](https://docs.xstocks.fi/developers/multipliers) — raw × multiplier normalization (calculator input)

## Team and track

- **Track:** [Trading & Financial Markets](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/), Long Tail hackathon (Superteam x CoinGecko).
- **Built by:** Godrich Armah ([RicheySon](https://github.com/RicheySon)) and [dcablorh](https://github.com/dcablorh), as the [commit history](https://github.com/dcablorh/RiskLedger/commits/main) shows.
- **Track specification:** [github.com/RicheySon/ideas/tree/main/tracks/01-trading-lp-rwa-terminal](https://github.com/RicheySon/ideas/tree/main/tracks/01-trading-lp-rwa-terminal)
- **Data attribution:** Data by CoinGecko API.
