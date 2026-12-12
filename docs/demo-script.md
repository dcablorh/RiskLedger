# ≤3 min demo script — Range Almanac (fail-closed)

In the redesign, open the research desk, choose **Live CoinGecko** or explicitly open synthetic examples, and load the snapshot. Record with the footer **Data by CoinGecko API** visible. Prefer **Synthetic demo** for numbers; show Live only to prove honesty if the Analyst key is not bound.

| Time (UTC clock ok) | On camera |
|---------------------|-----------|
| **0:00–0:20** | Problem: marketing fee APR hides path-dependent IL; survivor dashboards drop dead pools. Name the product **Range Almanac**. |
| **0:20–1:10** | Source = **Synthetic demo**, window 30d → **Load pools** → pick a pool → set position USD + fee bps → point at fee estimate, IL vs hold, net. Say aloud: “These figures are synthetic fixtures, not live CoinGecko.” |
| **1:10–1:35** | Check **Include historical example**. State clearly: fictional row, **not** proof a real pool failed or that CoinGecko retained dead-pool history. |
| **1:35–2:05** | SPYx / NYSE Arca SPY card. Say: “**+1.00% uses two made-up prices.** Citations verify product identity and method only — not a live basis quote.” |
| **2:05–2:35** | Switch Source to **Live CoinGecko** → Load. **If no key:** show the fail-closed error (“server-side CoinGecko Pro key…”) and that demo was **not** substituted. **If key bound:** show real SOL/USDC pools + citations; verify any sourced venue fee tier or enter a documented fee tier when unavailable. |
| **2:35–3:00** | **Export risk memo** → open Markdown → attribution line + “No transaction created.” Close: CoinGecko (when keyed) cites the path; Solana mint identity is explicit; this build does not sign or settle. |

## Do not say on camera

- That synthetic APR/IL is live market data  
- “Survivorship-free” without a retained dead/delisted series proof  
- That SPYx/SPY prices are live  
- That wallet connect moved funds or built a rebalance tx  

## After recording

Paste the unlisted video URL into the README **Demo video link** line and the Earn Trading form.
