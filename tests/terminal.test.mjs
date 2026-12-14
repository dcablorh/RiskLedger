
import {test} from 'node:test';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {windowMetrics,scenario,basisBps,number,positionUSD,validFeeBps} from '../public/math.mjs';
import {makeServer,live,parseCandles} from '../server.mjs';
const SOL='So11111111111111111111111111111111111111112';
const USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const pool='11111111111111111111111111111111';
const day=86400;
const candles=Array.from({length:8},(_,i)=>({time:day*i,close:i===7?4:1,volume:1e6}));
test('50/50 IL, period fees, and net share a dollar denominator',()=>{
 const m=windowMetrics(candles,7,5e6,25);
 assert.equal(m.il,2*Math.sqrt(4)/5-1);
 assert.equal(m.feeWindow,0.0035);
 const s=scenario(m,1000);assert.equal(s.hodl,2500);assert.equal(s.fees,3.5);
 assert.ok(Math.abs(s.ilUSD+500)<1e-6);assert.ok(Math.abs(s.net+496.5)<1e-6);
});
test('missing fee, incomplete price window, missing candles and blank values do not become zero',()=>{
 assert.equal(windowMetrics(candles,7,5e6,'').feeWindow,null);
 assert.equal(windowMetrics(candles.slice(0,4),7,5e6,25).il,null);
 const gapped=windowMetrics(candles.filter((_,i)=>i!==2),7,5e6,25);
 assert.equal(gapped.feeWindow,null);assert.equal(gapped.contiguous,false);
 assert.equal(number(null),null);assert.equal(number('  '),null);assert.equal(number('0'),0);
 assert.equal(basisBps(100,0),null);assert.ok(Math.abs(basisBps(102,100)-200)<1e-7);
});
test('candle adapter sorts, bounds, and omits conflicting duplicates',()=>{
 const rows=[[4,2,2,2,0,1],[3,2,2,2,2,20],[3,2,2,2,2,20],[2,2,2,2,3,10],[2,2,2,2,4,11],[1,2,2,2,1,4],[null,2,2,2,1,4]];
 assert.deepEqual(parseCandles(rows,2,5),[{time:3,close:2,volume:20}]);
});
test('live adapter selects correct mints and records endpoint provenance without exposing the key',async()=>{
 const at=Date.parse('2026-12-10T12:00:00Z');
 const base={attributes:{address:pool,reserve_in_usd:'920000',volume_usd:{h24:'75000'}},relationships:{dex:{data:{id:'raydium-cpmm'}},base_token:{data:{id:'solana_'+USDC}},quote_token:{data:{id:'solana_'+SOL}}}};
 const calls=[];
 const venueFetcher=async()=>new Response('unavailable',{status:503});
 const fetcher=async (url,opts)=>{
   calls.push(url);assert.match(url,/^https:\/\/pro-api\.coingecko\.com\//u);
   assert.equal(opts.headers['x-cg-pro-api-key'],'example-test-secret');
   if(url.includes('/ohlcv/')){
    assert.match(url,new RegExp('token='+SOL));assert.match(url,/currency=usd/);
    const day0=Math.floor(at/1000/day)*day;
    return Response.json({data:{attributes:{ohlcv_list:[[day0-2*day,1,1,1,100,527],[day0-day,1,1,1,110,521],[day0,1,1,1,40,2]]}}});
   }
   if(url.includes('XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W'))return Response.json({data:null});
   return Response.json({data:[null,{attributes:{address:'not-a-pool'}},base,base]});
 };
 const result=await live(7,{COINGECKO_API_KEY:'example-test-secret'},fetcher,at,venueFetcher);
 assert.equal(result.windowEnd,Math.floor(at/1000/day)*day-day);
 assert.equal(result.mode,'live');assert.equal(result.pools.length,1);
 assert.equal(result.pools[0].venue,'Raydium CPMM');assert.equal(result.pools[0].tvl,920000);
 assert.equal(result.pools[0].candles.length,2);assert.equal(result.pools[0].candles.at(-1).close,110);
 assert.equal(result.pools[0].feeBps,null);assert.match(result.pools[0].feeNote,/verified fee tier/);assert.equal(result.pools[0].sources.length,2);
 assert.equal(result.rwa.state,'unavailable');
 assert.equal(JSON.stringify(result).includes('example-test-secret'),false);
 // pool search, pool candles, the cross-issuer SPY peer price read, and 2 survivorship pool-list pages
 assert.equal(calls.filter(u=>!u.includes('XsoCS1')).length,5);
 assert.equal(result.survivorship.analysed,1);assert.ok(result.survivorship.listed>=1);
});
test('the real browser entry point serves, demo is labeled, and failing live does not swap to fixture',async(t)=>{
 const server=makeServer({env:{},allowFixtures:true,fetcher:()=>assert.fail('No unknown external fetch')});
 server.listen(0,'127.0.0.1');
 await once(server,'listening');t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 const page=await fetch(origin);assert.equal(page.status,200);
 const markup=await page.text();
 assert.match(markup,/<title>Range Almanac · Liquidity Research Desk<\/title>/u);
 assert.match(markup,/<strong>CoinGecko<\/strong>/u);
 assert.match(markup,/No snapshot loaded/u);
 assert.doesNotMatch(markup,/id="start-demo"/u);
 for(const name of ['mark.svg','wordmark.svg','favicon.svg','wash.webp','wash-mobile.webp']){
  const asset=await fetch(origin+'/brand/'+name);
  assert.equal(asset.status,200);
  assert.equal(asset.headers.get('content-type'),name.endsWith('.svg')?'image/svg+xml':'image/webp');
 }
 assert.equal((await fetch(origin+'/ui.mjs')).status,200);
 const demo=await fetch(origin+'/api/coingecko/terminal?mode=demo&days=30');
 const json=await demo.json();
 assert.equal(json.mode,'demo');assert.match(json.pools[0].sources[0].path,/Synthetic/);
 const liveResponse=await fetch(origin+'/api/coingecko/terminal?mode=live&days=7');
 assert.equal(liveResponse.status,503);assert.match((await liveResponse.json()).error,/server-side/);
 assert.equal((await fetch(origin+'/api/coingecko/terminal?days=500')).status,400);
 assert.equal((await fetch(origin+'/api/coingecko/terminal',{method:'POST'})).status,405);
 assert.equal((await fetch(origin+'/.env')).status,404);
 const status=await(await fetch(origin+'/api/live/status')).json();
 assert.equal(status.hasCoinGeckoKey,false);
 assert.equal(status.baseOk,true);
 assert.equal(status.pair.base,SOL);
 assert.equal(JSON.stringify(status).includes('example-test-secret'),false);
});

test('live rejects disallowed CoinGecko base URLs and never fabricates pools',async()=>{
 await assert.rejects(
  ()=>live(7,{COINGECKO_API_KEY:'example-test-secret',COINGECKO_BASE_URL:'https://evil.example/api/v3'},()=>assert.fail('must not fetch')),
  /allowlisted/i,
 );
 const {resolveCoinGeckoBase}=await import('../server.mjs');
 assert.equal(resolveCoinGeckoBase({}),'https://pro-api.coingecko.com/api/v3');
 assert.equal(resolveCoinGeckoBase({COINGECKO_BASE_URL:''}),'https://pro-api.coingecko.com/api/v3');
 assert.equal(resolveCoinGeckoBase({COINGECKO_BASE_URL:'https://api.coingecko.com/api/v3'}),'https://api.coingecko.com/api/v3');
});


test('analysis requires both requested UTC window endpoints and never emits non-finite results',()=>{
 const anchor=7*day;
 for(const samples of [candles.slice(1),candles.slice(0,-1),candles.map(c=>({...c,time:c.time-day}))]){
  const m=windowMetrics(samples,7,5e6,25,anchor);
  assert.equal(m.coverage,false);
  assert.equal(m.il,null);assert.equal(m.feeWindow,null);
 }
 const m=windowMetrics(candles.map((c,i)=>({...c,close:i===7?1e308:1e-308,volume:1e308})),7,1e-308,25,anchor);
 assert.equal(m.il,null);assert.equal(m.feeWindow,null);assert.equal(m.annualized,null);
 assert.deepEqual(scenario(m,1000),{hodl:null,ilUSD:null,fees:null,net:null});
 assert.equal(basisBps(1e308,1e-308),null);
});
test('validated position and fee inputs use UI bounds and blanks stay unavailable',()=>{
 const m=windowMetrics(candles,7,5e6,25);
 for(const value of ['','0.50','1000000001','0x100']){
  assert.equal(positionUSD(value),null);
  assert.equal(scenario(m,value).fees,null);
 }
 for(const value of ['','-1','1000.01','0x100'])assert.equal(validFeeBps(value),null);
 assert.equal(validFeeBps('0'),0);
 assert.equal(windowMetrics(candles,7,5e6,0).feeWindow,0);
});
test('demo windows share candle values on overlapping dates; invalid upstream discovery is not an empty result',async(t)=>{
 const server=makeServer({env:{COINGECKO_API_KEY:'test-only'},allowFixtures:true,fetcher:()=>Response.json({data:null})}).listen(0,'127.0.0.1');
 await once(server,'listening');t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port+'/api/coingecko/terminal';
 const week=await(await fetch(origin+'?mode=demo&days=7')).json();
 const month=await(await fetch(origin+'?mode=demo&days=30')).json();
 assert.equal(week.windowEnd,month.windowEnd);
 for(let i=0;i<week.pools.length;i++)assert.deepEqual(week.pools[i].candles,month.pools[i].candles.slice(-8));
 const invalid=await fetch(origin+'?mode=live&days=7');
 assert.equal(invalid.status,502);assert.match((await invalid.json()).error,/invalid response/);
});
