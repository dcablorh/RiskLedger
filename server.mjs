
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {number, positive, nonnegative} from './public/math.mjs';
import {compareSpyBasis, syntheticSpyPair, liveSpyUnavailable, SPY} from './public/spy-basis.mjs';

export const SOL='So11111111111111111111111111111111111111112';
export const USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const PREFIX='/onchain/networks/solana';
const DEFAULT_BASE='https://pro-api.coingecko.com/api/v3';
const ALLOWED_BASES=new Set([
  'https://pro-api.coingecko.com/api/v3',
  'https://api.coingecko.com/api/v3',
]);
const day=86400;
const address=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/u;
const registry=new Map();
const staticFiles = {
  '/':['index.html','text/html; charset=utf-8'], '/styles.css':['styles.css','text/css; charset=utf-8'],
  '/ui.mjs':['ui.mjs','text/javascript; charset=utf-8'], '/math.mjs':['math.mjs','text/javascript; charset=utf-8'],
  '/spy-basis.mjs':['spy-basis.mjs','text/javascript; charset=utf-8'], '/clmm.mjs':['clmm.mjs','text/javascript; charset=utf-8'],
  '/brand/mark.svg':['brand/mark.svg','image/svg+xml'], '/brand/wordmark.svg':['brand/wordmark.svg','image/svg+xml'],
  '/brand/favicon.svg':['brand/favicon.svg','image/svg+xml'],
  '/brand/wash.webp':['brand/wash.webp','image/webp'], '/brand/wash-mobile.webp':['brand/wash-mobile.webp','image/webp']
};
const fixtureAt='2026-12-09T00:00:00.000Z';
function fixture(days) {
 const t=Date.parse(fixtureAt)/1000;
 const pools=[
  ['Example A','Constant-product scenario',9800000,1450000,25],
  ['Example B','Concentrated-liquidity scenario',6300000,1170000,30],
  ['Example C','Historical scenario',null,null,null],
 ].map(([name,venue,tvl,volume24,feeBps],j) => ({
   id:['fixture-a','fixture-b','fixture-c'][j],name,venue,tvl,volume24,feeBps,historical:j===2,
   model:j===1?'concentrated':'constant-product',lpShare:1,activeLiquidity:null,spot:null,
   feeSource:feeBps==null?null:{label:'Synthetic fee tier',detail:feeBps+' bps (example only)',at:fixtureAt},
   candles:Array.from({length:days+1},(_,i)=>{
     // Same synthetic day has the same values across 7/30/90 day requests.
     const sampleDay=90-days+i;
     return {time:t-(days-i)*day,close:130+sampleDay*.42+Math.sin(sampleDay*.58+j)*3,volume:400000+((sampleDay*42137+j*65000)%360000)};
   }),
   sources:[{path:'Synthetic local scenario',at:fixtureAt}]
 }));
 return {mode:'demo',pair:'SOL / USDC',days,windowEnd:t,pools,rwa:compareSpyBasis(syntheticSpyPair())};
}
class UpstreamError extends Error { constructor(status,message) {super(message);this.status=status;} }

/** Resolve and allowlist CoinGecko API root. Never invent a host. */
export function resolveCoinGeckoBase(env=process.env) {
  const configured=typeof env.COINGECKO_BASE_URL==='string'?env.COINGECKO_BASE_URL.trim():'';
  const raw=(configured||DEFAULT_BASE).replace(/\/+$/u,'');
  if (!ALLOWED_BASES.has(raw)) {
    throw new UpstreamError(500,'COINGECKO_BASE_URL must be an allowlisted CoinGecko API root.');
  }
  return raw;
}

export function hasCoinGeckoKey(env=process.env) {
  return Boolean(env.COINGECKO_API_KEY?.trim());
}

export function liveStatus(env=process.env) {
  let baseUrl=DEFAULT_BASE;
  let baseOk=true;
  try { baseUrl=resolveCoinGeckoBase(env); }
  catch { baseOk=false; }
  return {
    hasCoinGeckoKey:hasCoinGeckoKey(env),
    baseUrl,
    baseOk,
    pair:{base:SOL,quote:USDC,label:'SOL / USDC'},
    network:'solana',
    // Never include the key. Live numbers are only available after a live fetch.
    note:hasCoinGeckoKey(env)
      ?'Server key present. Use Live CoinGecko mode or smoke:live for pool numbers.'
      :'Live access needs a server-side CoinGecko Pro key. Demo data is available separately.',
  };
}

export function parseCandles(rows, min, max, invert=false) {
  if (!Array.isArray(rows)) return [];
  const unique=new Map(),conflicts=new Set();
  for (const r of rows) {
    if (!Array.isArray(r)) continue;
    const time=number(r[0]), close=positive(r[4]), volume=nonnegative(r[5]);
    if (!Number.isInteger(time) || time<min || time>max || !close) continue;
    const value=positive(invert?1/close:close);
    if(value===null||conflicts.has(time))continue;
    const prior=unique.get(time);
    if(prior&&(prior.close!==value||prior.volume!==volume)){
      unique.delete(time);conflicts.add(time);continue;
    }
    unique.set(time,{time,close:value,volume});
  }
  return [...unique.values()].sort((a,b)=>a.time-b.time);
}
const relationship = (x,k) => String(x?.relationships?.[k]?.data?.id ?? '');
const token = (x,k) => relationship(x,k).replace(/^solana_/u,'');
const venueMap={'raydium':'Raydium','raydium-clmm':'Raydium CLMM','raydium-cpmm':'Raydium CPMM','orca':'Orca','orca-whirlpool':'Orca Whirlpool','meteora':'Meteora','meteora-dlmm':'Meteora DLMM'};
function poolAddress(p) {
 const id = p?.attributes?.address;
 return typeof id==='string' && address.test(id) ? id : null;
}
function apiKeyHeader(base, key) {
  // Pro host uses Pro header; demo/public host uses demo header. Never send both.
  return base.includes('pro-api.coingecko.com')
    ? {'x-cg-pro-api-key':key}
    : {'x-cg-demo-api-key':key};
}
// Public venue APIs used only to read the published fee tier and active liquidity. Fixed hosts, no caller input.
export const VENUE_API={
  orca:'https://api.orca.so/v2/solana/pools/',
  raydium:'https://api-v3.raydium.io/pools/info/ids?ids=',
  meteora:'https://dlmm.datapi.meteora.ag/pools/',
};
const DEFAULT_RPCS=['https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com'];
export function rpcEndpoints(env=process.env){
  const custom=typeof env.SOLANA_RPC_URL==='string'?env.SOLANA_RPC_URL.trim():'';
  return custom.startsWith('https://')?[custom,...DEFAULT_RPCS]:DEFAULT_RPCS;
}
async function getJSON(url,fetcher,init={}){
  const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(7000),...init,headers:{accept:'application/json',...(init.headers||{})}});
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}
export async function rpc(body,env,fetcher){
  let last;
  for(const url of rpcEndpoints(env)){
    try{
      const j=await getJSON(url,fetcher,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      const items=Array.isArray(j)?j:[j];
      if(items.some(x=>x?.error))throw new Error('RPC error');
      return {json:j,host:new URL(url).host};
    }catch(e){last=e;}
  }
  throw last??new Error('RPC unavailable');
}
const u128=(bytes,o)=>{let v=0n;for(let i=15;i>=0;i--)v=(v<<8n)+BigInt(bytes[o+i]);return v;};
const SOL_USDC_LIQ_SCALE=10**7.5; // L_raw / 10^((9 + 6) / 2) gives liquidity in SOL/USDC human units
/** Read the live fee tier, LP fee share and active liquidity for one pool from its venue. Never guessed. */
export async function venueFee(dex,id,{env=process.env,fetcher=fetch,now=Date.now()}={}){
  const at=new Date(now).toISOString();
  try{
    if(dex==='orca'||dex==='orca-whirlpool'){
      const url=VENUE_API.orca+id, d=(await getJSON(url,fetcher))?.data;
      const rate=nonnegative(d?.feeRate);
      if(rate===null)throw new Error('no feeRate');
      const mints=[d.tokenMintA,d.tokenMintB].sort().join();
      const L=mints===[SOL,USDC].sort().join()&&typeof d.liquidity==='string'&&/^\d+$/u.test(d.liquidity)?Number(BigInt(d.liquidity))/SOL_USDC_LIQ_SCALE:null;
      const protocol=nonnegative(d.protocolFeeRate);
      return {feeBps:rate/100,lpShare:protocol===null?1:1-protocol/10000,model:'concentrated',activeLiquidity:L,
        feeSource:{label:'Orca Whirlpool API',url,at,detail:'feeRate '+rate+' (hundredths of a bp) = '+(rate/100)+' bps; protocolFeeRate '+protocol+' (1/10,000 of fees); active-tick liquidity '+d.liquidity}};
    }
    if(dex==='raydium-clmm'||dex==='raydium'||dex==='raydium-cpmm'){
      const url=VENUE_API.raydium+id, d=(await getJSON(url,fetcher))?.data?.[0];
      const rate=nonnegative(d?.feeRate);
      if(rate===null)throw new Error('no feeRate');
      const feeBps=Math.round(rate*1e6)/100;
      if(d.type==='Concentrated'){
        const c=d.config??{}, cut=(nonnegative(c.protocolFeeRate)??0)+(nonnegative(c.fundFeeRate)??0);
        let L=null,detail='';
        try{
          const {json}=await rpc({jsonrpc:'2.0',id:1,method:'getAccountInfo',params:[id,{encoding:'base64',dataSlice:{offset:233,length:40}}]},env,fetcher);
          const b=Uint8Array.from(atob(json.result.value.data[0]),ch=>ch.charCodeAt(0));
          if(b[0]+b[1]===15){L=Number(u128(b,4))/SOL_USDC_LIQ_SCALE;detail='; active-tick liquidity '+u128(b,4)+' (Solana RPC PoolState)';}
        }catch{}
        return {feeBps,lpShare:1-cut/1e6,model:'concentrated',activeLiquidity:L,
          feeSource:{label:'Raydium API v3',url,at,detail:'CLMM feeRate '+rate+' = '+feeBps+' bps; protocol '+(c.protocolFeeRate??'?')+' + fund '+(c.fundFeeRate??'?')+' per 1,000,000 of fees'+detail}};
      }
      return {feeBps,lpShare:1,model:'constant-product',activeLiquidity:null,
        feeSource:{label:'Raydium API v3',url,at,detail:d.type+' AMM feeRate '+rate+' = '+feeBps+' bps (gross trade fee; LP/protocol split not published by this endpoint)'}};
    }
    if(dex==='meteora'||dex==='meteora-dlmm'){
      const url=VENUE_API.meteora+id, d=await getJSON(url,fetcher);
      const pct=nonnegative(d?.pool_config?.base_fee_pct), protocol=nonnegative(d?.pool_config?.protocol_fee_pct);
      if(pct===null)throw new Error('no base fee');
      return {feeBps:pct*100,lpShare:protocol===null?1:1-protocol/100,model:'dlmm',activeLiquidity:null,
        feeSource:{label:'Meteora DLMM API',url,at,detail:'base_fee_pct '+pct+'% = '+(pct*100)+' bps (bin step '+(d.pool_config.bin_step??'?')+'); protocol_fee_pct '+protocol+'%; dynamic/volatility fee excluded (current '+(d.dynamic_fee_pct??'?')+'%)'}};
    }
  }catch{
    return {feeBps:null,feeNote:'The venue fee tier could not be read just now. Enter a verified fee tier to estimate fees.'};
  }
  return {feeBps:null,feeNote:'No public fee-tier source is wired for this venue. Enter a verified fee tier to estimate fees.'};
}

/** Other issuers' tokenized SPY on CoinGecko: an automatic cross-issuer check, never presented as the NYSE Arca share price. */
export const PEERS=Object.freeze([
  {id:'spdr-s-p-500-etf-ondo-tokenized-etf',label:'Ondo SPYON'},
  {id:'spdr-s-p-500-etf-trust-robinhood-tokenized-stock',label:'Robinhood SPY token'},
]);
/** Live SPYx (xStocks S&P 500 tracker) data from CoinGecko. Reference SPY share price is never invented. */
export async function rwaLive(cg){
  const tokenPath=PREFIX+'/tokens/'+SPY.mint;
  const poolsPath=PREFIX+'/tokens/'+SPY.mint+'/pools?page=1&include=dex';
  const simplePath='/simple/token_price/solana?contract_addresses='+SPY.mint+'&vs_currencies=usd&include_24hr_vol=true&include_market_cap=true&include_last_updated_at=true';
  const peerPath='/simple/price?ids='+PEERS.map(p=>p.id).join(',')+'&vs_currencies=usd&include_last_updated_at=true';
  const [tok,pools,simple,peerRes]=await Promise.allSettled([cg(tokenPath),cg(poolsPath),cg(simplePath),cg(peerPath)]);
  if(tok.status!=='fulfilled')return liveSpyUnavailable();
  const a=tok.value.json?.data?.attributes;
  if(a?.address!==SPY.mint)return liveSpyUnavailable();
  const agg=simple.status==='fulfilled'?simple.value.json?.[SPY.mint]:null;
  const top=pools.status==='fulfilled'&&Array.isArray(pools.value.json?.data)?pools.value.json.data.filter(p=>poolAddress(p)).slice(0,3).map(p=>({
    address:poolAddress(p),name:String(p.attributes.name??''),dex:relationship(p,'dex'),
    reserveUSD:nonnegative(p.attributes.reserve_in_usd),volume24:nonnegative(p.attributes.volume_usd?.h24),
    priceUSD:token(p,'base_token')===SPY.mint?positive(p.attributes.base_token_price_usd):positive(p.attributes.quote_token_price_usd),
  })):[];
  return {
    state:'live-mark',bps:null,
    token:{symbol:String(a.symbol??'SPYx'),name:String(a.name??''),mint:SPY.mint,coingeckoId:String(a.coingecko_coin_id??''),
      priceUSD:positive(a.price_usd),volume24:nonnegative(a.volume_usd?.h24),reserveUSD:nonnegative(a.total_reserve_in_usd),marketCapUSD:nonnegative(a.market_cap_usd),
      observedAt:tok.value.source.at},
    aggregate:agg?{priceUSD:positive(agg.usd),volume24:nonnegative(agg.usd_24h_vol),marketCapUSD:nonnegative(agg.usd_market_cap),
      lastUpdatedAt:Number.isSafeInteger(agg.last_updated_at)?new Date(agg.last_updated_at*1000).toISOString():null}:null,
    pools:top,
    peers:peerRes.status==='fulfilled'?PEERS.map(p=>{const v=peerRes.value.json?.[p.id];const price=positive(v?.usd);const mark=positive(a.price_usd);
      return price&&mark?{id:p.id,label:p.label,priceUSD:price,lastUpdatedAt:Number.isSafeInteger(v?.last_updated_at)?new Date(v.last_updated_at*1000).toISOString():null,
        bps:Math.round(10_000*(mark/price-1))}:null;}).filter(Boolean):[],
    peerSource:peerRes.status==='fulfilled'?peerRes.value.source:null,
    reason:'Live SPYx mark from CoinGecko. No independent NYSE Arca SPY feed is connected, so basis is computed only from a reference price you enter.',
    sources:[tok.value.source,...(pools.status==='fulfilled'?[pools.value.source]:[]),...(simple.status==='fulfilled'?[simple.value.source]:[]),...liveSpyUnavailable().sources],
  };
}

const JUP_QUOTE='https://lite-api.jup.ag/swap/v1/quote', JUP_SWAP='https://lite-api.jup.ag/swap/v1/swap';
function compactU16(b,o){let v=0,s=0,i=0;for(;i<3;i++){const x=b[o+i];v|=(x&0x7f)<<s;s+=7;if(!(x&0x80))break;}return [v,o+i+1];}
/** Inspect a serialized transaction: signature slots, whether every slot is still empty, and the message version. */
export function inspectUnsigned(bytes){
  const [n,off]=compactU16(bytes,0);
  if(!(n>=1&&n<=8)||bytes.length<off+64*n+4)return null;
  let empty=true;for(let i=off;i<off+64*n;i++)if(bytes[i]!==0){empty=false;break;}
  const m=bytes[off+64*n];
  return {signatureSlots:n,unsigned:empty,version:(m&0x80)?'v'+(m&0x7f):'legacy',bytes:bytes.length};
}
/**
 * Unsigned rebalance-swap preview: Jupiter builds the swap for this wallet, Solana RPC simulates it with
 * signature verification off. Range Almanac never holds a key, never signs and never sends.
 */
export async function rebalancePreview({wallet,from,amount},{env=process.env,fetcher=fetch,now=Date.now()}={}){
  if(typeof wallet!=='string'||!address.test(wallet))throw new UpstreamError(400,'Enter a valid Solana wallet address.');
  if(from!=='SOL'&&from!=='USDC')throw new UpstreamError(400,'The swap must be from SOL or USDC.');
  const amt=positive(amount);
  if(amt===null||amt>(from==='SOL'?100000:10000000))throw new UpstreamError(400,'Enter a positive swap amount.');
  const inputMint=from==='SOL'?SOL:USDC, outputMint=from==='SOL'?USDC:SOL;
  const raw=BigInt(Math.floor(amt*(from==='SOL'?1e9:1e6)));
  if(raw<=0n)throw new UpstreamError(400,'The swap amount rounds to zero.');
  let quote,built;
  try{
    quote=await getJSON(JUP_QUOTE+'?inputMint='+inputMint+'&outputMint='+outputMint+'&amount='+raw+'&slippageBps=50&restrictIntermediateTokens=true',fetcher);
    if(!quote?.outAmount)throw new Error('no route');
    built=await getJSON(JUP_SWAP,fetcher,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({quoteResponse:quote,userPublicKey:wallet,wrapAndUnwrapSol:true,dynamicComputeUnitLimit:true})});
    if(typeof built?.swapTransaction!=='string')throw new Error('no transaction');
  }catch{throw new UpstreamError(502,'Jupiter did not return a route and swap transaction for this amount. Nothing was built.');}
  const bytes=Uint8Array.from(Buffer.from(built.swapTransaction,'base64'));
  const shape=inspectUnsigned(bytes);
  if(!shape||!shape.unsigned)throw new UpstreamError(502,'The returned transaction was not an unsigned transaction, so it is not shown.');
  let simulation;
  try{
    const {json,host}=await rpc({jsonrpc:'2.0',id:1,method:'simulateTransaction',params:[built.swapTransaction,{encoding:'base64',sigVerify:false,replaceRecentBlockhash:true,commitment:'confirmed'}]},env,fetcher);
    const v=json?.result?.value;
    const logs=Array.isArray(v?.logs)?v.logs:[];
    const programs=[...new Set(logs.map(l=>/^Program (\w{32,44}) invoke \[1\]$/.exec(l)?.[1]).filter(Boolean))];
    simulation={ran:true,ok:v?.err==null,error:v?.err==null?null:JSON.stringify(v.err).slice(0,200),unitsConsumed:nonnegative(v?.unitsConsumed),programs,host,slot:json?.result?.context?.slot??null};
  }catch{simulation={ran:false,ok:false,error:'Solana RPC could not simulate the transaction.',programs:[]};}
  const dec=from==='SOL'?[9,6]:[6,9];
  return {wallet,from,to:from==='SOL'?'USDC':'SOL',
    quote:{inAmount:Number(quote.inAmount)/10**dec[0],outAmount:Number(quote.outAmount)/10**dec[1],minOut:Number(quote.otherAmountThreshold)/10**dec[1],slippageBps:quote.slippageBps,priceImpactPct:number(Number(quote.priceImpactPct)*100),route:(quote.routePlan||[]).map(r=>r?.swapInfo?.label).filter(Boolean)},
    transaction:{...shape,base64:built.swapTransaction,lastValidBlockHeight:built.lastValidBlockHeight??null},
    simulation,
    sources:[{label:'Jupiter quote + swap (lite-api.jup.ag/swap/v1)',at:new Date(now).toISOString()},{label:'Solana RPC simulateTransaction (sigVerify off, recent blockhash replaced)',host:simulation.host??null}],
    note:'Unsigned preview. Range Almanac holds no key, requested no signature and sent nothing. The swap only happens if you sign it in your own wallet.'};
}

export async function walletBalances(addr,{env=process.env,fetcher=fetch,now=Date.now()}={}){
  if(typeof addr!=='string'||!address.test(addr))throw new UpstreamError(400,'Enter a valid Solana wallet address.');
  let out;
  try{
    out=await rpc([
      {jsonrpc:'2.0',id:1,method:'getBalance',params:[addr,{commitment:'confirmed'}]},
      {jsonrpc:'2.0',id:2,method:'getTokenAccountsByOwner',params:[addr,{mint:USDC},{encoding:'jsonParsed',commitment:'confirmed'}]},
    ],env,fetcher);
  }catch{throw new UpstreamError(502,'Solana RPC could not be reached. No balances were assumed.');}
  const list=Array.isArray(out.json)?out.json:[];
  const bal=list.find(x=>x.id===1)?.result, toks=list.find(x=>x.id===2)?.result;
  const lamports=nonnegative(bal?.value);
  if(lamports===null||!Array.isArray(toks?.value))throw new UpstreamError(502,'Solana RPC returned an unexpected balance response.');
  let usdc=0;
  for(const t of toks.value){const amt=t?.account?.data?.parsed?.info?.tokenAmount;const v=nonnegative(amt?.uiAmountString);if(v!==null)usdc+=v;}
  return {address:addr,sol:lamports/1e9,usdc,usdcAccounts:toks.value.length,slot:bal?.context?.slot??null,
    source:{label:'Solana RPC getBalance + getTokenAccountsByOwner (USDC mint)',host:out.host,at:new Date(now).toISOString()}};
}

export async function live(days, env=process.env, fetcher=fetch, now=Date.now(), venueFetcher=fetcher) {
 const key=env.COINGECKO_API_KEY?.trim();
 if (!key) throw new UpstreamError(503,'Live access needs a server-side CoinGecko Pro key. Demo data is available separately.');
  let BASE;
  try { BASE=resolveCoinGeckoBase(env); }
  catch (e) {
    if (e instanceof UpstreamError) throw e;
    throw new UpstreamError(500,'COINGECKO_BASE_URL must be an allowlisted CoinGecko API root.');
  }
 // Allowlisted request paths only; no caller-supplied endpoint or host.
 async function cg(path){
   const cacheKey=BASE+path;
   const cached=registry.get(cacheKey);
   if (env===process.env && fetcher===fetch && cached?.until>now) return cached.value;
   let response;
   try {response=await fetcher(BASE+path,{headers:apiKeyHeader(BASE,key),signal:AbortSignal.timeout(8000),redirect:'error'});}
   catch {throw new UpstreamError(502,'CoinGecko could not be reached. No fixture data was substituted.');}
   if (!response.ok) throw new UpstreamError(response.status===429?429:502,response.status===429?'CoinGecko quota reached. Try again shortly.':'CoinGecko rejected the live request. Verify the key and plan on the server.');
   let json;
   try {json=await response.json();} catch {throw new UpstreamError(502,'CoinGecko did not return usable data.');}
   const value={json,source:{path,at:new Date(now).toISOString()}};
   if (env===process.env && fetcher===fetch) registry.set(cacheKey,{until:now+45000,value});
   return value;
 }
 const list=await cg(PREFIX+'/tokens/'+SOL+'/pools?include=dex&page=1');
 if(!Array.isArray(list.json?.data))throw new UpstreamError(502,'CoinGecko pool search returned an invalid response. No fixture data was substituted.');
 const seen=new Set();
 const candidates=[];
 for (const p of list.json.data) {
   const id=poolAddress(p);
   const base=token(p,'base_token'),quote=token(p,'quote_token');
   if (!id || seen.has(id) || !((base===SOL && quote===USDC) || (base===USDC && quote===SOL))) continue;
   seen.add(id);
   candidates.push(p);
 }
 // Prefer distinct venues while keeping the request budget bounded.
 const venues=new Set(), short=[];
 for (const p of candidates) {
   const id=relationship(p,'dex');
   if (!venues.has(id)){short.push(p);venues.add(id);}
   if (short.length===4) break;
 }
 for(const p of candidates){if(short.length===4)break;if(!short.includes(p))short.push(p);}
 const complete=Math.floor(now/1000/day)*day-day;
 const pools=await Promise.all(short.map(async p=>{
   const a=p.attributes, id=poolAddress(p), dex=relationship(p,'dex');
   const charts=PREFIX+'/pools/'+id+'/ohlcv/day?aggregate=1&limit='+(days+1)+'&before_timestamp='+complete+'&currency=usd&token='+SOL;
   const spot=token(p,'base_token')===SOL?positive(a.base_token_price_quote_token):positive(a.quote_token_price_base_token);
   const fee=await venueFee(dex,id,{env,fetcher:venueFetcher,now});
   const row={id,name:'SOL / USDC',venue:(Object.hasOwn(venueMap,dex)?venueMap[dex]:dex)||'Unknown venue',dex,tvl:nonnegative(a.reserve_in_usd),volume24:nonnegative(a.volume_usd?.h24),spot,
     feeBps:fee.feeBps,lpShare:fee.lpShare??null,model:fee.model??(/clmm|whirlpool|dlmm/u.test(dex)?'concentrated':'unknown'),activeLiquidity:fee.activeLiquidity??null,feeSource:fee.feeSource??null,feeNote:fee.feeNote??null,
     candles:[],historical:false,sources:[list.source]};
   try {
     const {json,source}=await cg(charts);
     const payload=json?.data?.attributes?.ohlcv_list;
     if(!Array.isArray(payload))return {...row,note:'CoinGecko returned invalid candle history.',sources:[list.source,source]};
     return {...row,candles:parseCandles(payload,complete-days*day,complete),sources:[list.source,source]};
   } catch(e){return {...row,note:e.message};}
 }));
 let rwa;
 try{rwa=await rwaLive(cg);}catch{rwa=liveSpyUnavailable();}
 // Survivorship check: every SOL/USDC pool CoinGecko lists on pages 1-3, not only the four analysed.
 const more=await Promise.allSettled([2,3].map(n=>cg(PREFIX+'/tokens/'+SOL+'/pools?include=dex&page='+n)));
 const all=[...candidates];
 for(const r of more)if(r.status==='fulfilled'&&Array.isArray(r.value.json?.data))for(const p of r.value.json.data){
   const id=poolAddress(p),b=token(p,'base_token'),q=token(p,'quote_token');
   if(id&&!seen.has(id)&&((b===SOL&&q===USDC)||(b===USDC&&q===SOL))){seen.add(id);all.push(p);}
 }
 const thin=all.filter(p=>(nonnegative(p.attributes?.volume_usd?.h24)??0)<1000);
 const survivorship={listed:all.length,analysed:short.length,thin:thin.length,pagesRead:1+more.filter(r=>r.status==='fulfilled').length,
   examples:thin.slice(0,3).map(p=>({name:String(p.attributes?.name??''),venue:relationship(p,'dex'),tvl:nonnegative(p.attributes?.reserve_in_usd),volume24:nonnegative(p.attributes?.volume_usd?.h24)}))};
 return {mode:'live',pair:'SOL / USDC',days,windowEnd:complete,pools,rwa,survivorship,searchSource:list.source};
}

export function makeServer({env=process.env,fetcher=fetch,venueFetcher=fetcher,allowFixtures=false}={}){
 return createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const json=(status,value)=>{
   res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   res.end(JSON.stringify(value));
  };
  if(req.method!=='GET')return json(405,{error:'Only GET is supported.'});
  if(url.pathname==='/api/live/status'){
   return json(200,liveStatus(env));
  }
  if(url.pathname==='/api/wallet/balances'){
   try{return json(200,await walletBalances(url.searchParams.get('address')??'',{env,fetcher:venueFetcher}));}
   catch(e){return json(e instanceof UpstreamError?e.status:500,{error:e instanceof UpstreamError?e.message:'Balances are unavailable.'});}
  }
  if(url.pathname==='/api/rebalance/preview'){
   try{return json(200,await rebalancePreview({wallet:url.searchParams.get('wallet')??'',from:url.searchParams.get('from')??'',amount:url.searchParams.get('amount')??''},{env,fetcher:venueFetcher}));}
   catch(e){return json(e instanceof UpstreamError?e.status:500,{error:e instanceof UpstreamError?e.message:'The preview is unavailable. Nothing was built or signed.'});}
  }
  if(url.pathname==='/api/coingecko/terminal'){
   const mode=url.searchParams.get('mode')??'live', days=Number(url.searchParams.get('days')??'30');
   if(![7,30,90].includes(days)||(mode!=='live'&&!(allowFixtures&&mode==='demo')))return json(400,{error:'Select a 7, 30 or 90 day window for a live CoinGecko snapshot.'});
   try{return json(200,mode==='demo'?fixture(days):await live(days,env,fetcher,Date.now(),venueFetcher));}
   catch(e){return json(e instanceof UpstreamError?e.status:500,{error:e instanceof UpstreamError?e.message:'Live data is unavailable. No fixture data was substituted.'});}
  }
  const entry=staticFiles[url.pathname];
  if(!Array.isArray(entry))return json(404,{error:'Not found.'});
  try {
    const data=await readFile(new URL('./public/'+entry[0],import.meta.url));
    res.writeHead(200,{'Content-Type':entry[1],'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'});
    res.end(data);
  } catch {json(500,{error:'Application assets unavailable.'});}
 });
}
if(import.meta.url.endsWith('/server.mjs') && process.argv[1] && new URL('file://'+process.argv[1]).href===import.meta.url){
  const port=Number(process.env.PORT??'3811');
  makeServer().listen(port,'127.0.0.1',()=>console.log('Range Almanac ready at http://127.0.0.1:'+port));
}
