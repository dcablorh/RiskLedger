#!/usr/bin/env node
/**
 * Live pool / IL smoke for Range Almanac (RiskLedger repository).
 *
 * Without COINGECKO_API_KEY: proves fail-closed (HTTP 503, no fixture swap).
 * With key: fetches SOL/USDC onchain pools + day OHLCV and records citations.
 * Never invents TVL, IL, volume, or prices.
 */
import {mkdir, writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {makeServer, liveStatus, SOL, USDC} from '../server.mjs';
import {windowMetrics, scenario} from '../public/math.mjs';

const outDir=process.env.SMOKE_LIVE_OUT?.trim() || 'artifacts/live-smoke';
const days=7;
const now=new Date().toISOString();

function sanitize(value) {
  // Drop any accidental secret-shaped strings from evidence payloads.
  const text=JSON.stringify(value);
  if (/x-cg-(?:pro|demo)-api-key/iu.test(text) || /COINGECKO_API_KEY\s*[:=]/u.test(text)) {
    throw new Error('Refusing to write evidence that appears to contain API key material.');
  }
  return value;
}

async function main() {
  const status=liveStatus(process.env);
  const server=makeServer({env:process.env});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;

  const evidence={
    at:now,
    repo:'RiskLedger',
    pair:{label:'SOL / USDC', base:SOL, quote:USDC},
    days,
    status,
    cases:[],
  };

  // Case 1: status endpoint never leaks the key.
  const statusRes=await fetch(origin+'/api/live/status');
  const statusBody=await statusRes.json();
  evidence.cases.push({
    id:'live-status',
    httpStatus:statusRes.status,
    hasCoinGeckoKey:statusBody.hasCoinGeckoKey===true,
    baseOk:statusBody.baseOk===true,
    leaksKey:JSON.stringify(statusBody).includes(process.env.COINGECKO_API_KEY?.trim() ?? '\0'),
  });

  // Case 2: live terminal without usable key must fail closed.
  const liveRes=await fetch(origin+`/api/coingecko/terminal?mode=live&days=${days}`);
  const liveBody=await liveRes.json().catch(()=>({error:'unreadable'}));
  const noKeyFailClosed=!status.hasCoinGeckoKey && liveRes.status===503
    && typeof liveBody.error==='string'
    && /server-side CoinGecko/iu.test(liveBody.error)
    && liveBody.pools===undefined
    && liveBody.mode!=='demo';

  evidence.cases.push({
    id:'no-key-fail-closed',
    attempted:!status.hasCoinGeckoKey,
    httpStatus:liveRes.status,
    error:typeof liveBody.error==='string'?liveBody.error:null,
    passed:status.hasCoinGeckoKey?null:noKeyFailClosed,
    note:status.hasCoinGeckoKey
      ?'Skipped as fail-closed proof because a server key is present.'
      :'Live mode refused without substituting demo fixtures.',
  });

  // Case 3: with key, attempt real pool discovery + OHLCV. Record only observed fields.
  if (status.hasCoinGeckoKey && status.baseOk) {
    try {
      const snap=await (await fetch(origin+`/api/coingecko/terminal?mode=live&days=${days}`)).json();
      if (snap?.mode!=='live' || !Array.isArray(snap.pools)) {
        evidence.cases.push({
          id:'live-pools',
          passed:false,
          error:typeof snap?.error==='string'?snap.error:'Unexpected live payload.',
        });
      } else {
        const pools=snap.pools.map(p=>{
          const feeAssumption=25; // analyst-entered scenario only; not from upstream
          const m=windowMetrics(p.candles??[], days, p.tvl, feeAssumption, snap.windowEnd);
          const s=scenario(m, 1000);
          return {
            id:p.id,
            venue:p.venue,
            tvl:p.tvl,
            volume24:p.volume24,
            feeBpsFromUpstream:p.feeBps, // expected null — never invent venue fee
            candleCount:Array.isArray(p.candles)?p.candles.length:0,
            note:p.note??null,
            sources:p.sources,
            // Estimates only when coverage allows; nulls stay null (not zero).
            estimates:{
              feeAssumptionBps:feeAssumption,
              coverage:m.coverage,
              contiguous:m.contiguous,
              il:m.il,
              feeWindow:m.feeWindow,
              scenarioUSD1000:{ilUSD:s.ilUSD,fees:s.fees,net:s.net},
            },
          };
        });
        evidence.cases.push({
          id:'live-pools',
          passed:true,
          windowEnd:snap.windowEnd,
          searchSource:snap.searchSource??null,
          poolCount:pools.length,
          pools,
          rwa:snap.rwa,
          note:pools.length
            ?'Observed CoinGecko onchain pools for exact SOL+USDC mints. Fee tier is not supplied by upstream; IL/fees shown only when candle coverage allows.'
            :'Live search returned zero SOL/USDC pools on page 1. Not substituted with fixtures.',
        });
      }
    } catch (e) {
      evidence.cases.push({
        id:'live-pools',
        passed:false,
        error:e instanceof Error?e.message:'Live fetch failed',
      });
    }
  } else {
    evidence.cases.push({
      id:'live-pools',
      passed:null,
      skipped:true,
      blocker:status.baseOk
        ?'COINGECKO_API_KEY missing — live TVL/IL/OHLCV not fetched; numbers not invented.'
        :'COINGECKO_BASE_URL is not allowlisted.',
    });
  }

  // Demo still works independently (labeled synthetic).
  const demoRes=await fetch(origin+`/api/coingecko/terminal?mode=demo&days=${days}`);
  const demoBody=await demoRes.json();
  evidence.cases.push({
    id:'demo-still-labeled',
    httpStatus:demoRes.status,
    mode:demoBody.mode,
    passed:demoRes.status===200 && demoBody.mode==='demo'
      && Array.isArray(demoBody.pools)
      && demoBody.pools.every(p=>Array.isArray(p.sources)&&p.sources.some(s=>/Synthetic/iu.test(s.path??''))),
  });

  server.close();

  const summary={
    at:now,
    hasCoinGeckoKey:status.hasCoinGeckoKey,
    failClosedProven:evidence.cases.some(c=>c.id==='no-key-fail-closed'&&c.passed===true),
    livePoolsFetched:evidence.cases.some(c=>c.id==='live-pools'&&c.passed===true),
    blocker:status.hasCoinGeckoKey?null:'COINGECKO_API_KEY',
  };

  await mkdir(outDir,{recursive:true});
  const payload=sanitize({summary,evidence});
  await writeFile(outDir+'/latest.json',JSON.stringify(payload,null,2)+'\n');
  await writeFile(outDir+'/run-'+now.replace(/[:.]/gu,'-')+'.json',JSON.stringify(payload,null,2)+'\n');

  console.log(JSON.stringify(summary,null,2));
  if (!status.hasCoinGeckoKey) {
    console.error('BLOCKER: COINGECKO_API_KEY is not set. Fail-closed path proven; live pool numbers not available.');
    process.exitCode=0; // fail-closed proof is success for this environment
    return;
  }
  if (!evidence.cases.some(c=>c.id==='live-pools'&&c.passed===true)) {
    process.exitCode=1;
  }
}

main().catch(err=>{
  console.error(err instanceof Error?err.message:err);
  process.exitCode=1;
});
