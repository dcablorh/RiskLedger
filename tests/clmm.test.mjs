import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rangeBounds,amountsPerL,valuePerL,capitalEfficiency,baseShare,rangeIL,rangeScenario,rebalancePlan,referenceBasis,constantProductLiquidity} from '../public/clmm.mjs';
import {venueFee,walletBalances,rwaLive} from '../server.mjs';
const close=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),a+' ≉ '+b);
const day=86400;

test('full range reduces exactly to xy=k IL',()=>{
 for(const k of [0.25,0.8,1,1.3,4]) close(rangeIL(100,100*k,null),2*Math.sqrt(k)/(1+k)-1);
});
test('capital efficiency matches the closed form for symmetric ranges',()=>{
 for(const w of [0.1,0.25]){
  const b=rangeBounds(100,w);
  close(capitalEfficiency(100,b.pa,b.pb),1/(1-Math.sqrt(1/(1+w))/2-Math.sqrt(1-w)/2));
 }
 const full=rangeBounds(100,null);close(capitalEfficiency(100,full.pa,full.pb),1);
 const t=rangeBounds(100,.1);assert.ok(capitalEfficiency(100,t.pa,t.pb)>20&&capitalEfficiency(100,t.pa,t.pb)<21);
});
test('in-range CLMM IL is the full-range IL amplified by roughly the efficiency multiplier',()=>{
 const b=rangeBounds(100,.25),eff=capitalEfficiency(100,b.pa,b.pb);
 const small=rangeIL(100,101,.25),fullSmall=rangeIL(100,101,null);
 assert.ok(small<0);close(small/fullSmall,eff,0.05);
});
test('out-of-range exposure: below the band the position is all SOL, above it all USDC',()=>{
 const b=rangeBounds(100,.1);
 assert.equal(amountsPerL(80,b.pa,b.pb).y,0);
 assert.equal(amountsPerL(130,b.pa,b.pb).x,0);
 // Above range: value is frozen at the upper-bound USDC amount, so IL vs hold keeps growing.
 const at120=rangeIL(100,120,.1),at150=rangeIL(100,150,.1);
 assert.ok(at150<at120&&at120<rangeIL(100,109,.1));
 // Below range the LP holds only SOL, so IL vs hold (which keeps USDC) worsens as price falls.
 assert.ok(rangeIL(100,60,.1)<rangeIL(100,85,.1));
 close(baseShare(100,0,Infinity),.5);
});
test('range scenario: fees accrue only on in-range days with an active-liquidity share',()=>{
 const candles=[100,100,105,125,100].map((c,i)=>({time:i*day,close:c,volume:1e6}));
 const tight=rangeScenario({candles,days:4,windowEnd:4*day,tvl:5e6,feeBps:4,lpShare:.87,activeLiquidity:1e6,width:.1,size:1000});
 assert.equal(tight.daysInRange,3);assert.equal(tight.daysTotal,4);
 const b=rangeBounds(100,.1),L=1000/valuePerL(100,b.pa,b.pb);
 close(tight.fees,3*1e6*4/1e4*.87*L/(1e6+L));
 close(tight.il,0,1e-12);close(tight.ilUSD,0,1e-9);close(tight.net,tight.fees);
 const full=rangeScenario({candles,days:4,windowEnd:4*day,tvl:5e6,feeBps:4,lpShare:.87,activeLiquidity:1e6,width:null,size:1000});
 assert.equal(full.daysInRange,4);
 assert.ok(tight.fees/3>full.fees/4*15,'tight range earns ~efficiency× more per in-range day');
 const avg=rangeScenario({candles,days:4,windowEnd:4*day,tvl:5e6,feeBps:4,lpShare:1,activeLiquidity:null,width:.25,size:1000});
 assert.equal(avg.shareModel,'pool-average');close(avg.fees,4*1e6*4/1e4*1000/5e6);
});
test('constant-product liquidity reproduces the classic fee ÷ TVL estimate',()=>{
 const candles=Array.from({length:8},(_,i)=>({time:i*day,close:100,volume:1e6}));
 const L=constantProductLiquidity(5e6,100);
 const m=rangeScenario({candles,days:7,windowEnd:7*day,tvl:5e6,feeBps:25,lpShare:1,activeLiquidity:L,width:null,size:1000});
 close(m.fees,7*1e6*25/1e4*1000/(5e6+1000),1e-9);
});
test('missing fee or gaps stay unavailable, never zero',()=>{
 const candles=[100,101,102].map((c,i)=>({time:i*day,close:c,volume:1e6}));
 assert.equal(rangeScenario({candles,days:2,windowEnd:2*day,tvl:1e6,feeBps:'',size:1000,width:.1}).fees,null);
 assert.equal(rangeScenario({candles:[candles[0],candles[2]],days:2,windowEnd:2*day,tvl:1e6,feeBps:4,size:1000,width:.1}).fees,null);
 assert.equal(rangeScenario({candles,days:3,windowEnd:2*day,tvl:1e6,feeBps:4,size:1000}).il,null);
});
test('rebalance plan targets the range token split and keeps a SOL reserve',()=>{
 const p=rebalancePlan({sol:10.05,usdc:0,price:100,width:null});
 close(p.deployUSD,1000);close(p.targetSol,5);close(p.targetUsdc,500);
 assert.equal(p.swap.from,'SOL');close(p.swap.amountIn,5);close(p.reserveSol,.05);
 const q=rebalancePlan({sol:0.05,usdc:1000,price:100,width:.1});
 assert.equal(q.swap.from,'USDC');close(q.targetSol*100+q.targetUsdc,1000);
 assert.equal(rebalancePlan({sol:1,usdc:1,price:0}),null);
 const capped=rebalancePlan({sol:1.05,usdc:0,price:100,size:5000});assert.equal(capped.capped,true);close(capped.deployUSD,100);
});
test('basis needs an entered reference and honours the multiplier',()=>{
 assert.equal(referenceBasis(711.78,''),null);
 close(referenceBasis(707,700),100,1e-9);close(referenceBasis(707*1.01,700,1.01),100,1e-9);
});
test('venue fee tiers are read from venue APIs and converted to bps',async()=>{
 const SOL='So11111111111111111111111111111111111111112',USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
 const fetcher=async(url,opts)=>{
  if(url.startsWith('https://api.orca.so/'))return Response.json({data:{feeRate:400,protocolFeeRate:1300,liquidity:'324274783100176',tokenMintA:SOL,tokenMintB:USDC}});
  if(url.startsWith('https://api-v3.raydium.io/')&&url.includes('clmm'))return Response.json({data:[{type:'Concentrated',feeRate:0.0004,config:{protocolFeeRate:120000,fundFeeRate:40000}}]});
  if(url.startsWith('https://api-v3.raydium.io/'))return Response.json({data:[{type:'Standard',feeRate:0.0025}]});
  if(url.startsWith('https://dlmm.datapi.meteora.ag/'))return Response.json({pool_config:{base_fee_pct:0.04,protocol_fee_pct:5,bin_step:4},dynamic_fee_pct:0.001});
  if(opts?.method==='POST'){const b=new Uint8Array(40);b[0]=9;b[1]=6;b.set([0xd7,0x8e,0x0c,0x3a,0xf3,0x37],4);
   return Response.json({jsonrpc:'2.0',id:1,result:{value:{data:[btoa(String.fromCharCode(...b)),'base64']}}});}
  return new Response('nope',{status:404});
 };
 const orca=await venueFee('orca','orca-pool',{fetcher});
 assert.equal(orca.feeBps,4);close(orca.lpShare,.87);assert.equal(orca.model,'concentrated');close(orca.activeLiquidity,324274783100176/10**7.5);
 const clmm=await venueFee('raydium-clmm','clmm',{fetcher,env:{}});
 assert.equal(clmm.feeBps,4);close(clmm.lpShare,.84);assert.ok(clmm.activeLiquidity>0);
 const std=await venueFee('raydium','std',{fetcher});assert.equal(std.feeBps,25);assert.equal(std.model,'constant-product');
 const met=await venueFee('meteora','dlmm',{fetcher});assert.equal(met.feeBps,4);close(met.lpShare,.95);assert.equal(met.model,'dlmm');
 const down=await venueFee('orca','x',{fetcher:async()=>new Response('',{status:500})});assert.equal(down.feeBps,null);assert.match(down.feeNote,/Enter a verified fee tier/);
 const unknown=await venueFee('lifinity','x',{fetcher});assert.equal(unknown.feeBps,null);
});
test('wallet balances come from RPC and invalid addresses are rejected',async()=>{
 await assert.rejects(()=>walletBalances('not-an-address',{fetcher:()=>assert.fail()}),/valid Solana/);
 const fetcher=async()=>Response.json([{jsonrpc:'2.0',id:1,result:{context:{slot:7},value:2_500_000_000}},{jsonrpc:'2.0',id:2,result:{value:[{account:{data:{parsed:{info:{tokenAmount:{uiAmountString:'12.5'}}}}}}]}}]);
 const b=await walletBalances('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',{fetcher,env:{}});
 assert.equal(b.sol,2.5);assert.equal(b.usdc,12.5);assert.equal(b.slot,7);
 await assert.rejects(()=>walletBalances('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',{fetcher:async()=>new Response('',{status:429}),env:{}}),/could not be reached/);
});
test('live SPYx panel uses CoinGecko values and never invents a SPY reference',async()=>{
 const mint='XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W';
 const cg=async path=>{
  const source={path,at:'2026-12-12T00:00:00.000Z'};
  if(path.startsWith('/simple/'))return {json:{[mint]:{usd:708.51,usd_24h_vol:3.8e6,last_updated_at:1797043325}},source};
  if(path.includes('/pools'))return {json:{data:[{attributes:{address:'4pCZCVEiYyT4efNdXUdL2tJF8VGMgiMXrZWq6FiNXhRw',name:'SPYx / USDC',reserve_in_usd:'289689',volume_usd:{h24:'2108460'},base_token_price_usd:'711.78'},relationships:{dex:{data:{id:'raydium-clmm'}},base_token:{data:{id:'solana_'+mint}}}}]},source};
  return {json:{data:{attributes:{address:mint,symbol:'SPYx',price_usd:'711.78',volume_usd:{h24:'3551176'},total_reserve_in_usd:'2609867'}}},source};
 };
 const r=await rwaLive(cg);
 assert.equal(r.state,'live-mark');assert.equal(r.bps,null);assert.equal(r.token.priceUSD,711.78);assert.equal(r.aggregate.priceUSD,708.51);
 assert.equal(r.pools[0].priceUSD,711.78);assert.ok(r.sources.some(s=>s.path?.includes('/tokens/'+mint)));
 assert.equal(JSON.stringify(r).includes('"ref"'),false);
 const down=await rwaLive(async()=>{throw new Error('x');});assert.equal(down.state,'unavailable');
});
