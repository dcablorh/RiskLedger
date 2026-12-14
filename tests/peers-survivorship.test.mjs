import {test} from 'node:test';
import assert from 'node:assert/strict';
import {live,PEERS} from '../server.mjs';
const SOL='So11111111111111111111111111111111111111112';
const USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SPYX='XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W';
const mkPool=(address,vol,dex='orca')=>({attributes:{address,name:'SOL / USDC',reserve_in_usd:'5000',volume_usd:{h24:String(vol)}},relationships:{dex:{data:{id:dex}},base_token:{data:{id:'solana_'+SOL}},quote_token:{data:{id:'solana_'+USDC}}}});

test('cross-issuer SPY peers and the survivorship count come only from CoinGecko responses',async()=>{
 const fetcher=async(url)=>{
  if(url.includes('/simple/price?ids='))return Response.json({[PEERS[0].id]:{usd:700,last_updated_at:1765000000},[PEERS[1].id]:{usd:714}});
  if(url.includes('/tokens/'+SPYX+'/pools'))return Response.json({data:[]});
  if(url.includes('/simple/token_price/'))return Response.json({});
  if(url.includes('/tokens/'+SPYX))return Response.json({data:{attributes:{address:SPYX,symbol:'SPYx',price_usd:'707'}}});
  if(url.includes('/ohlcv/'))return Response.json({data:{attributes:{ohlcv_list:[]}}});
  if(url.includes('page=1'))return Response.json({data:[mkPool('2'.repeat(32),900000,'raydium'),mkPool('3'.repeat(32),50)]});
  if(url.includes('page=2'))return Response.json({data:[mkPool('4'.repeat(32),10),mkPool('2'.repeat(32),900000,'raydium')]});
  return Response.json({data:[]});
 };
 const r=await live(7,{COINGECKO_API_KEY:'test-only'},fetcher,Date.parse('2026-12-10T12:00:00Z'),async()=>new Response('x',{status:503}));
 assert.equal(r.rwa.peers.length,2);
 assert.equal(r.rwa.peers[0].bps,100);            // 707/700-1 = +1.00%
 assert.equal(r.rwa.peers[1].bps,-98);            // 707/714-1 = -0.98%
 assert.equal(r.rwa.peers[1].lastUpdatedAt,null);
 assert.equal(r.survivorship.listed,3);           // first pool de-duplicated across pages
 assert.equal(r.survivorship.analysed,2);
 assert.equal(r.survivorship.thin,2);             // two pools under $1,000 24h volume
 assert.equal(r.survivorship.pagesRead,3);
});
