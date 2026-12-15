# Range Almanac: demo walkthrough (3 minutes or less)

Live app: https://risk-ledger-nine.vercel.app. Keep the footer **Data by CoinGecko API** visible while recording.

## 60-second judging cut

| Time | What to say and show |
|---|---|
| 0–10 seconds | Two SOL/USDC pools can advertise similar yield while exposing a liquidity provider to very different range risk. |
| 10–40 seconds | Choose **30 days** and **Load pools**, pick an active pool and switch between **Wide (±25%)** and **Tight (±10%)**. Read the fee estimate, the loss versus holding, and the days in range. |
| 40–60 seconds | Choose **Export risk memo** and open the Markdown. Point to the fee source, position inputs, price window and sources. |

**If the live demo is down:** use the screenshots in [docs/screenshots](screenshots/README.md) and point at the fee and range fields. The repository tests cover out-of-range positions, missing venue fees and the fail-closed live adapter.

## Full walkthrough

| Time | On screen | Say |
|---|---|---|
| 0:00–0:20 | Home | Advertised APR hides path-dependent impermanent loss, and dashboards that list only surviving pools hide the rest. This is Range Almanac. |
| 0:20–1:10 | Source **Live CoinGecko**, window 30 days, **Load pools**, select a pool, set a position size | Fees count only on in-range days; impermanent loss is worked out over the same window. Show the net result versus holding. |
| 1:10–1:35 | Survivorship count | The count shows how many SOL/USDC pools CoinGecko listed, how many were analysed and how many traded under $1,000 in 24 hours. Only four pools are modelled, so the snapshot is not survivorship-free. |
| 1:35–2:05 | SPYx card | SPYx is compared with other issuers' tokenized S&P 500 products. Basis against SPY is computed only from a SPY reference price you type, and is labelled user-supplied. |
| 2:05–2:35 | Wallet sizing and rebalance plan: paste a public wallet, then **Preview unsigned swap** | The plan sizes a position from the wallet's SOL and USDC balances. The preview shows the Jupiter route and a Solana RPC simulation. Nothing is signed or sent. |
| 2:35–3:00 | **Export risk memo** | The memo records the assumptions and sources. Range Almanac is read-only and creates no transaction. |

## Do not say on camera

- That the estimates are a return forecast or financial advice.
- "Survivorship-free". Only the first three CoinGecko result pages are counted.
- That the SPY basis comes from a live NYSE Arca quote. It uses a price the user enters.
- That the rebalance preview opens a position. The liquidity-deposit step is not built.
