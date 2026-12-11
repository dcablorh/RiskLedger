
# Risk Ledger — Solana LP & RWA risk terminal

Independent Trading & Financial Markets track entry for Long Tail. Compare estimated liquidity fees versus a 50/50 hold baseline; inspect a tokenized-asset reference scenario and export a risk memo. No trading, transaction construction, settlement, or signing.

## Run locally

Node.js 22+ (no package install needed). `npm run dev`, then open http://127.0.0.1:3811. `npm test` runs calculation, upstream-contract and HTTP entry point tests. If that port is taken, set `PORT` in `.env` (see `.env.example`).

Open **Synthetic demo** first. Select 7, 30 or 90 days, press Load pools, choose a pool, change the USD position size or fee assumption, inspect basis, and export the memo. Historical example is synthetic, not evidence that a particular pool failed. Optional wallet connection uses an injected Phantom or Solflare provider, for display only; it does not read balances, transmit the public key, or request a signature.

## Live data

1. Copy `.env.example` to `.env`; set `COINGECKO_API_KEY` to a CoinGecko Pro/Analyst key on the server and restart. Optional: `COINGECKO_BASE_URL` (allowlisted `https://pro-api.coingecko.com/api/v3` or `https://api.coingecko.com/api/v3`).
2. Select **Live CoinGecko**. The local `/api/coingecko/terminal` route uses onchain Solana Top Pools by Token Address with wrapped SOL, filters by the exact SOL and USDC mints, and requests full-day historical SOL/USD OHLCV for up to four pools. It prefers one pool per venue before adding a second pool. Discovery is limited to the first top-pool page. App citations include API endpoint and retrieval time. Cash values are likewise not trade quotes.
3. Live LP data and basis are separate. The app does not show live SPYx / SPY basis. The former generic reference environment variables have been removed: a CoinGecko crypto ID cannot be assumed to supply an independent NYSE Arca share price.
4. Server-only API key with an allowlisted hostname, redirect disabled, a 45-second request cache and a bounded set of read endpoints. Secret is not returned on errors (`GET /api/live/status` reports key presence only). Live access failures remain live failures; fixture values never fill them in. Confirm real plan access and rate limits before hosting.
5. Smoke: `npm run smoke:live` writes JSON under `artifacts/live-smoke/` (gitignored). Without a key it proves fail-closed HTTP 503 and does not invent TVL/IL/prices. With a key it records observed SOL/USDC pools and citations.

## SPYx / NYSE Arca SPY evidence

The product identity is verified, but the prices are synthetic: **$707 per scaled SPYx versus $700 per SPY share = +1.00% (+100 bps)**. The shared fixture date and both price observations are invented. The evidence links support only the identity, methodology and source limits, not the illustrated prices.

- [Backed product page](https://assets.backed.fi/products/sp500-xstock) identifies SPYx as a tracker certificate for the SPDR S&P 500 ETF Trust; the underlying ISIN is US78462F1030.
- [Solana Token Directory](https://tokens.solana.com/sp500?solana=XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W) identifies the exact Solana SPYx mint `XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W`.
- [State Street](https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy) confirms SPY's USD NYSE Arca listing and separately publishes the official market close and NAV. An SPY market close here is not the S&P 500 index level, ETF NAV or a current executable quote.
- [CoinGecko RWA data](https://docs.coingecko.com/reference/rwas-id) aggregates the tokenized market, not the underlying spot market. A token pool snapshot alone is not sufficient: observation time and per-unit denomination must be proven before using it.
- [xStocks](https://docs.xstocks.fi/developers/multipliers) defines displayed quantity as raw × multiplier on Solana. USD per raw decimal token is therefore divided by the effective multiplier to normalize to USD per scaled token. Already-scaled prices are not adjusted again. Raw base-unit prices and unknown unit conventions are refused.
- The local adapter accepts only explicit evidence from the selected inputs. It checks identity, denomination, approved source class/path, observed and retrieved timestamps, requested mode and effective multiplier period. Matched-close snapshots must fall within five minutes. A fresh token mark against an earlier close is labeled a prior-close comparison, never contemporaneous or current basis. Unknown timestamps, unit ambiguity, stale prior-close inputs and mixed fixture/market evidence omit the number. There is no live SPY price or historical multiplier transport in this build.

## Estimate conventions

- Risk: for price change ratio `k=P1/P0`, relative IL is `2√k/(1+k)−1`; both requested daily close endpoints must be present in the live interval. SOL/USD is used as a SOL/USDC ratio proxy (assumes stable USDC). No interpolation, range/tick/bin modeling, or claim of actual results for concentrated positions.
- Fees: observed period volume × entered fee tier ÷ current TVL × initial user position. Historical TVL, ranges, incentives, protocol fees and compounding are omitted. Annualization is linear and not a return forecast. A missing requested endpoint suppresses both estimates; interior gaps or conflicting duplicate candles suppress fees. Unavailable values are never turned into zero. An analyst supplies the live fee tier separately; no venue profile invents it.
- Net: convert relative IL to dollars against ending HODL value `startUSD × (1+k)/2`; then add modeled USD fees. This is a sensitivity scenario, not a rebalance recommendation.
- Basis: `10,000 × (mark / reference − 1)` basis points.
- Survivorship: live discovery does not establish retained history for dead/delisted pools. No survivorship-free claim is made.

Data by [CoinGecko API](https://www.coingecko.com/en/api) in live mode. Synthetic demo is not CoinGecko data. Estimates are not financial advice.

## First-slice boundaries

Built: standalone local app, synthetic risk walkthrough, read-only CoinGecko adapter for SOL/USDC and SPYx evidence normalization, manual position inputs, optional injected wallet entry point, source-bearing memo, keyboard-accessible UI and offline tests.

Not yet verified or shipped: real Analyst-key smoke, specific live tokenized stock pair or historical observation feed, inactive series, true venue-specific fee adapters, wallet connection on a real device, live deploy, public repository, video and submission. No deploy, wallet action, or live transaction is needed for the local walkthrough.


## Interface and motion

The desktop workbench groups pool discovery, scenario and price evidence in one screen; the phone layout stacks the same sections. The scale wave appears only while a request is unresolved. Load errors and empty results have separate messages and explicit retry paths. Partial history withholds the affected estimates and describes why. The export status says the memo was prepared, not that a browser saved it. The 180 ms control feedback and 240 ms, 6 px result reveal are turned off for reduced-motion users; loading, error and export text remains visible.
