# Risk Ledger — Solana LP & RWA risk terminal

**Track:** Trading & Financial Markets (Long Tail)  
Independent entry: compare estimated LP fees versus a 50/50 hold baseline, inspect a tokenized-asset basis scenario, and export a risk memo. No trading, transaction construction, settlement, or signing.

**Live demo:** https://risk-ledger-nine.vercel.app (choose **Live CoinGecko** → Load pools; the key is held server-side in Vercel env vars).

> **Honesty:** Synthetic demo is labeled and is **not** CoinGecko data. Live CoinGecko mode is **fail-closed** without a server key — it never invents TVL, IL, volume, or prices. Live SPYx / NYSE Arca SPY prices are not shipped; the +1.00% basis card uses synthetic prices with identity citations only.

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

**Judge path (no key):** open the app → keep **Synthetic demo** → Load pools → pick a pool → change size/fee → inspect SPYx basis disclaimer → Export risk memo → optionally select **Live CoinGecko** once to show the honest key-missing error (no fixture swap).

---

## How CoinGecko API is used

| Mode | Behavior |
|------|----------|
| **Synthetic demo** | Local fixtures only. Sources say “Synthetic local scenario”. Not CoinGecko. |
| **Live CoinGecko** | Server BFF `GET /api/coingecko/terminal?mode=live` calls Pro onchain paths with `x-cg-pro-api-key`. |

**Live endpoints (relative to allowlisted `COINGECKO_BASE_URL`, default `https://pro-api.coingecko.com/api/v3`):**

1. `/onchain/networks/solana/tokens/{WSOL}/pools?include=dex&page=1` — discover pools  
2. Filter exact mints: WSOL `So11111111111111111111111111111111111111112` + USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`  
3. `/onchain/networks/solana/pools/{address}/ohlcv/day` — SOL/USD daily OHLCV for IL path  

Rules: key server-side only; redirect disabled; 45s cache; allowlisted host; errors never substitute fixtures. `GET /api/live/status` reports key presence, not the secret. Smoke: `npm run smoke:live` → `artifacts/live-smoke/` (gitignored).

Attribution on every terminal screen: **Data by CoinGecko API** ([guide](https://brand.coingecko.com/resources/attribution-guide)).

---

## How Solana is used

- **Pair identity:** hardcoded mainnet WSOL + USDC mint addresses for live pool discovery (no symbol guessing).  
- **Venues:** Raydium / Orca / Meteora labels from CoinGecko onchain `dex` relationships when present.  
- **Wallet:** optional injected Phantom/Solflare connect for **display only** — no balance read, no pubkey transmission, no signature, no transaction build.  
- **Network honesty:** research terminal is read-only; no program deploy or fund movement in this build.  
- **RWA mint:** SPYx `XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W` identity is documented; live basis vs NYSE Arca SPY is **not** claimed.

---

## Estimate conventions (math footnotes)

- **IL (50/50):** for `k = P1/P0`, relative IL ≈ `2√k/(1+k) − 1`. Both window endpoints must exist; gaps withhold fees. SOL/USD proxies SOL/USDC (assumes stable USDC). Concentrated liquidity is still scored as a constant-product baseline (labeled).  
- **Fees:** period volume × entered fee tier ÷ current TVL × position size. Live fee tier is **never invented** — analyst enters bps.  
- **Net:** IL$ vs ending HODL `startUSD × (1+k)/2`, then add modeled fees. Sensitivity scenario, not a return forecast.  
- **Basis:** `10_000 × (mark/ref − 1)` bps when both prices are proven; otherwise omitted.  
- **Survivorship:** live page-1 discovery is active pools only — no survivorship-free claim.

Estimates are not financial advice.

---

## Screenshots

Captured at 1440×900 from the live deploy (https://risk-ledger-nine.vercel.app), Source = **Live CoinGecko**, SOL / USDC, 30 days.

1. [`01-terminal-demo.png`](docs/screenshots/01-terminal-demo.png): live SOL/USDC pools (Orca, Raydium CLMM, Meteora, Raydium) with TVL, 24h volume and 50/50 IL estimate
2. [`02-live-fail-closed.png`](docs/screenshots/02-live-fail-closed.png): live data, but the upstream gives no fee tier, so fee/net estimates stay **Unavailable** until a verified tier is entered
3. [`03-rwa-basis.png`](docs/screenshots/03-rwa-basis.png): Orca pool with its fee tier entered as 4 bps (Orca whirlpool `feeRate` 400 = 0.04%) plus the SPYx / SPY card (live basis unavailable) and its citations
4. [`04-risk-memo.png`](docs/screenshots/04-risk-memo.png): the exported Markdown memo with CoinGecko endpoints, timestamps and attribution

![Live pools](docs/screenshots/01-terminal-demo.png)
![Fee tier missing](docs/screenshots/02-live-fail-closed.png)
![Scenario + SPYx](docs/screenshots/03-rwa-basis.png)
![Risk memo](docs/screenshots/04-risk-memo.png)

---

## ≤3 min demo script (fail-closed)

See [`docs/demo-script.md`](docs/demo-script.md). Summary:

| Time | Beat |
|------|------|
| 0:00–0:20 | Problem: fee APR hides path-dependent IL; dead pools vanish from marketing charts. Footer shows **Data by CoinGecko API**. |
| 0:20–1:10 | **Synthetic demo** → Load pools → pick pool → size + fee → show fee vs IL vs net (say “synthetic, not live”). |
| 1:10–1:35 | Toggle historical example → state it is fictional, not a failed real pool. |
| 1:35–2:05 | SPYx / SPY card → say **+1.00% uses two made-up prices**; citations prove identity/method only. |
| 2:05–2:35 | Switch to **Live CoinGecko** → Load → show fail-closed error if no key (or live pools if key bound). Never imply fixtures are live. |
| 2:35–3:00 | Export memo → “no transaction created” → close. |

**Demo video link:** _TBD — Royale to record and paste unlisted URL here._

---

## Deploy / run URL

- **Local (authoritative for this PR):** `npm run dev` → http://127.0.0.1:3811  
- **Hosted (production):** https://risk-ledger-nine.vercel.app (Vercel, `api/index.mjs` adapter + `vercel.json`). Demo mode needs **no** secrets; live mode uses the server-only `COINGECKO_API_KEY` set as a sensitive Vercel env var.

---

## Live data (when a key exists)

1. Set `COINGECKO_API_KEY` on the server; optional allowlisted `COINGECKO_BASE_URL`.  
2. Select **Live CoinGecko** → Load pools. Citations include endpoint path + retrieval time.  
3. Enter a verified fee tier (bps). Upstream does not supply `feeBps`.  
4. Live LP and live RWA basis are separate — this build still does not invent SPY marks.

---

## SPYx / NYSE Arca SPY evidence

Product identity is verified; **illustrated prices are synthetic** ($707 scaled SPYx vs $700 SPY = +1.00% / +100 bps).

- [Backed product page](https://assets.backed.fi/products/sp500-xstock) — SPYx tracker; ISIN US78462F1030  
- [Solana Token Directory](https://tokens.solana.com/sp500?solana=XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W) — mint `XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W`  
- [State Street SPY](https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy) — NYSE Arca listing  
- [CoinGecko RWA docs](https://docs.coingecko.com/reference/rwas-id) — tokenized aggregates ≠ underlying spot  
- [xStocks multipliers](https://docs.xstocks.fi/developers/multipliers) — raw × multiplier normalization  

---

## First-slice boundaries

**Shipped:** local terminal, synthetic walkthrough, fail-closed live BFF + smoke, IL/fee math tests, optional display-only wallet entry, Markdown memo, CoinGecko attribution.

**Not claimed:** live TVL/IL without a bound Analyst key, live SPY basis, survivorship-free retained series, venue-native fee adapters, signable rebalance txs, Earn video URL.

---

## Attribution & disclaimer

Data by [CoinGecko API](https://www.coingecko.com/en/api) in live mode. Synthetic demo is not CoinGecko data. Estimates are not financial advice. Hackathon build.
