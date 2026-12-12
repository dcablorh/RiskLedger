
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {number, positive, nonnegative} from './public/math.mjs';
import {compareSpyBasis, syntheticSpyPair, liveSpyUnavailable} from './public/spy-basis.mjs';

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
  '/spy-basis.mjs':['spy-basis.mjs','text/javascript; charset=utf-8']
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
export async function live(days, env=process.env, fetcher=fetch, now=Date.now()) {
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
   const row={id,name:'SOL / USDC',venue:(Object.hasOwn(venueMap,dex)?venueMap[dex]:dex)||'Unknown venue',tvl:nonnegative(a.reserve_in_usd),volume24:nonnegative(a.volume_usd?.h24),feeBps:null,candles:[],historical:false,sources:[list.source]};
   try {
     const {json,source}=await cg(charts);
     const payload=json?.data?.attributes?.ohlcv_list;
     if(!Array.isArray(payload))return {...row,note:'CoinGecko returned invalid candle history.',sources:[list.source,source]};
     return {...row,candles:parseCandles(payload,complete-days*day,complete),sources:[list.source,source]};
   } catch(e){return {...row,note:e.message};}
 }));
 return {mode:'live',pair:'SOL / USDC',days,windowEnd:complete,pools,rwa:liveSpyUnavailable(),searchSource:list.source};
}

export function makeServer({env=process.env,fetcher=fetch}={}){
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
  if(url.pathname==='/api/coingecko/terminal'){
   const mode=url.searchParams.get('mode')??'demo', days=Number(url.searchParams.get('days')??'30');
   if(!['demo','live'].includes(mode)||![7,30,90].includes(days))return json(400,{error:'Select Demo or Live and a 7, 30 or 90 day window.'});
   try{return json(200,mode==='demo'?fixture(days):await live(days,env,fetcher));}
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
  makeServer().listen(port,'127.0.0.1',()=>console.log('Risk Ledger ready at http://127.0.0.1:'+port));
}
