import {positive} from './math.mjs';

export const SPY = Object.freeze({
  token:'SPYx', network:'solana', mint:'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W',
  reference:'SPY', exchange:'NYSE Arca', isin:'US78462F1030', currency:'USD',
});
const backed='https://assets.backed.fi/products/sp500-xstock';
const ssga='https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy';
const multipliers='https://docs.xstocks.fi/developers/multipliers';
const rwaDocs='https://docs.coingecko.com/reference/rwas-id';
const tokenListing='https://tokens.solana.com/sp500?solana='+SPY.mint;
const coingeckoPoolDocs='https://docs.coingecko.com/reference/top-pools-contract-address';
const minute=60_000, day=86_400_000, tolerance=5*minute, freshness=15*minute;
const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/u;
const time=x=>{
 if (typeof x!=='string'||!iso.test(x)) return NaN;
 const n=Date.parse(x);
 if (!Number.isFinite(n)) return NaN;
 return new Date(n).toISOString() === x.replace(/(\d{2})Z$/u,(_,s)=>x.includes('.')?s+'Z':s+'.000Z') ? n : NaN;
};
const missing=reason=>({state:'unavailable',bps:null,reason});
const ident=[
 {label:'Backed — SPYx product and underlying ISIN',url:backed},
 {label:'Solana Token Directory — SPYx mint',url:tokenListing},
 {label:'State Street — NYSE Arca listing, market close and NAV definitions',url:ssga},
 {label:'xStocks — Scaled UI Amount Extension',url:multipliers},
 {label:'CoinGecko — tokenized aggregates are not underlying quotes',url:rwaDocs},
];
const venuePath='/onchain/networks/solana/tokens/'+SPY.mint+'/pools';
const validTokenSource=(mark,synthetic)=>synthetic
 ? mark.source?.kind==='synthetic' && mark.source.id==='risk-ledger-spyx-v1'
 : mark.source?.kind==='solana-spyx-observation' &&
   mark.source.url===coingeckoPoolDocs &&
   (mark.source.path===venuePath||mark.source.path?.startsWith(venuePath+'?'));
const validRefSource=(ref,synthetic)=>synthetic
 ? ref.source?.kind==='synthetic' && ref.source.id==='risk-ledger-spy-v1'
 : ref.source?.kind==='state-street-official-close' && ref.kind==='official-close' && ref.source.url===ssga;
const clock=o=>{
 const observed=time(o.observedAt), retrieved=time(o.retrievedAt);
 return Number.isFinite(observed)&&Number.isFinite(retrieved)&&retrieved>=observed ? {observed,retrieved} : null;
};
function normalized(mark,t,synthetic){
 const quoted=positive(mark.price);
 if (!quoted) return null;
 if (mark.unit==='usd-per-scaled-token' && mark.adjustment==='already-scaled' && !mark.multiplier) return quoted;
 if (mark.unit!=='usd-per-raw-decimal-token' || mark.adjustment!=='requires-scaling') return null;
 const m=mark.multiplier;
 if (!m || m.mint!==SPY.mint || m.network!==SPY.network || !positive(m.value) ||
     (synthetic ? m.source?.kind!=='synthetic' || m.source.id!=='risk-ledger-spyx-multiplier-v1'
                : m.source?.kind!=='xstocks-multiplier' || m.source.url!==multipliers))return null;
 const from=time(m.effectiveFrom), until=time(m.effectiveUntil);
 if (!Number.isFinite(from) || !Number.isFinite(until) || from>=until || t<from || t>=until) return null;
 return positive(quoted/Number(m.value));
}

// Internal adapter boundary: only pass independently attested observations here.
// This module does not fetch or attest to market data by itself.
export function compareSpyBasis({mark,reference,mode,asOf}={}){
 if (!mark || !reference) return missing('A matched SPYx mark and SPY share reference are both required.');
 const synthetic=mode==='synthetic';
 if (!synthetic && !['historical','prior-close'].includes(mode))return missing('No verified live SPY reference adapter is configured.');
 if (mark.symbol!==SPY.token || mark.mint!==SPY.mint || mark.network!==SPY.network ||
     reference.symbol!==SPY.reference || reference.isin!==SPY.isin || reference.exchange!==SPY.exchange ||
     mark.currency!==SPY.currency || reference.currency!==SPY.currency ||
     reference.unit!=='usd-per-share' || reference.kind!=='official-close')
   return missing('Asset, exchange, currency or share unit does not match verified SPYx / SPY identity.');
 if (!validTokenSource(mark,synthetic)||!validRefSource(reference,synthetic))
   return missing('Source is not independent and supported. NAV, index levels and tokenized-market aggregates are not SPY share prices.');
 const m=clock(mark),r=clock(reference),now=time(asOf);
 if (!m || !r || !Number.isFinite(now) || m.retrieved>now || r.retrieved>now)
   return missing('Observation timestamp, retrieval timestamp or snapshot clock is missing or invalid.');
 const scaled=normalized(mark,m.observed,synthetic),ref=positive(reference.price);
 if (!scaled || !ref) return missing('USD units or effective SPYx multiplier could not be proven.');
 const skew=Math.abs(m.observed-r.observed);
 const referenceAge=now-r.observed;
 if (mode==='prior-close') {
   if (m.observed<=r.observed || now-m.observed>freshness || referenceAge>7*day)
     return missing('The token mark is stale or does not follow a sufficiently recent official close.');
 } else if (skew>tolerance) {
   return missing('Token and reference observations are outside the five-minute alignment window.');
 }
 const bps=(scaled-ref)/ref*10000;
 if (!Number.isFinite(bps)) return missing('Price ratio is outside supported limits.');
 const state=synthetic?'synthetic':mode==='prior-close'?'prior-close':'historical';
 return {
   state,bps,mark:scaled,ref,markAt:mark.observedAt,referenceAt:reference.observedAt,
   tokenUnit:mark.unit,adjustment:mark.adjustment,
   ...(mark.multiplier?{multiplier:Number(mark.multiplier.value)}:{}),
   label:state==='synthetic'?'Synthetic matched-close example':state==='prior-close'?'Difference against prior close (not live basis)':'Historical matched close (not current)',
   sources:[
     {label:synthetic?'Synthetic SPYx price':'SPYx observation',source:mark.source.url??mark.source.id,at:mark.observedAt,retrievedAt:mark.retrievedAt},
     {label:synthetic?'Synthetic SPY market close':'SPY official NYSE Arca close',source:reference.source.url??reference.source.id,at:reference.observedAt,retrievedAt:reference.retrievedAt},
     ...ident,
   ],
 };
}

export function syntheticSpyPair(){
 const observedAt='2026-12-09T21:00:00.000Z',retrievedAt='2026-12-09T21:01:00.000Z';
 return {
  mode:'synthetic',asOf:'2026-12-09T21:02:00.000Z',
  mark:{symbol:SPY.token,network:SPY.network,mint:SPY.mint,currency:SPY.currency,
    price:707,unit:'usd-per-scaled-token',adjustment:'already-scaled',
    source:{kind:'synthetic',id:'risk-ledger-spyx-v1'},observedAt,retrievedAt},
  reference:{symbol:SPY.reference,exchange:SPY.exchange,isin:SPY.isin,currency:SPY.currency,
    price:700,unit:'usd-per-share',kind:'official-close',
    source:{kind:'synthetic',id:'risk-ledger-spy-v1'},observedAt,retrievedAt},
 };
}

export function liveSpyUnavailable(){
 return {...missing('Live SPYx / SPY basis is unavailable. No comparable timestamped, unit-verified SPYx observation and independent SPY market price are connected.'),sources:ident};
}

export function basisMemo(basis){
 if (!basis || basis.bps===null) return ['Basis: unavailable.',basis?.reason].filter(Boolean);
 const value=(basis.bps>=0?'+':'')+(basis.bps/100).toFixed(2)+'%';
 return [
  'SPYx / NYSE Arca SPY: '+basis.label,
  'SPYx: USD '+basis.mark.toFixed(2)+' per scaled token · observed '+basis.markAt,
  'SPY: USD '+basis.ref.toFixed(2)+' per share · observed '+basis.referenceAt,
  'Premium / discount: '+value+' ('+(basis.bps>=0?'+':'')+basis.bps.toFixed(0)+' bps)',
  'Input unit: '+basis.tokenUnit+' · '+basis.adjustment+(basis.multiplier?' · multiplier '+basis.multiplier:''),
 ];
}

