
import {windowMetrics,scenario,positionUSD,validFeeBps} from './math.mjs';
import {basisMemo} from './spy-basis.mjs';
const $=id=>document.getElementById(id);
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
const money=n=>Number.isFinite(n)?usd.format(n):'Unavailable';
const pct=n=>Number.isFinite(n)?(n*100).toFixed(2)+'%':'Unavailable';
let current=null,selected=null,sequence=0,wallet=null,walletBusy=false,controller=null;
function status(text,error=false){$('status').textContent=text;$('status').dataset.error=String(error);}
function node(tag,text){const e=document.createElement(tag);e.textContent=text;return e;}
function setPhase(phase,text){
 const loading=phase==='loading';
 $('terminal').dataset.phase=phase;
 $('terminal').setAttribute('aria-busy',String(loading));
 $('terminal').hidden=phase!=='ready';
 $('loading').hidden=!loading;
 $('load-error').hidden=phase!=='error';
 $('load-text').textContent=loading?'Loading…':'Load pools';
 status(text,phase==='error');
}
function setMetric(id,value,type=money){
 const target=$(id);
 target.textContent=type(value);
 target.dataset.value=Number.isFinite(value)?'estimated':'unavailable';
}
function announceExport(text,error=false){
 const target=$('export-status');
 target.textContent=text;
 target.dataset.error=String(error);
}

function renderSources(el,sources){
 el.replaceChildren(...sources.map(x=>{
  const li=node('li','');
  if (typeof x.url==='string' && x.url.startsWith('https://')) {
    const a=node('a',x.label);a.href=x.url;li.append(a);
  } else if (x.path) li.textContent=x.path+' · retrieved '+x.at;
  else li.textContent=x.label+' · '+x.source+' · observed '+x.at+' · retrieved '+x.retrievedAt;
  return li;
 }));
}
function setFormText(pool){
 announceExport('');
 $('analysis-title').textContent=pool.venue+' / Position scenario';
 $('fee').value=pool.feeBps==null?'':String(pool.feeBps);
 renderSources($('sources'),pool.sources);
}
function renderPools(){
 if(!current)return;
 const demo=current.mode==='demo';
 $('historical').parentElement.hidden=!demo;
 $('coverage').textContent=demo?'Synthetic examples only. The historical row is fictional; missing candles are not proof that a pool died.':'Top active pools only. No retained inactive pools have been verified. Missing candles are not proof of failure or delisting, and this snapshot is not survivorship-free.';
 const wanted=current.pools.filter(p=>!p.historical||$('historical').checked);
 if(!wanted.includes(selected)){selected=wanted[0]??null;if(selected)setFormText(selected);}
 $('pools').replaceChildren(...wanted.map(pool=>{
   const tr=node('tr','');
   const button=node('button',pool.name+' · '+pool.venue);
   button.type='button';button.setAttribute('aria-pressed',String(selected===pool));
   button.addEventListener('click',()=>{selected=pool;setFormText(pool);renderPools();$('pools').querySelector('button[aria-pressed=true]')?.focus()});
   const td=node('td','');td.append(button);
   tr.append(td,node('td',money(pool.tvl)),node('td',money(pool.volume24)),node('td',pct(windowMetrics(pool.candles,current.days,pool.tvl,pool.feeBps,current.windowEnd).il)));
   return tr;
 }));
 $('empty-state').hidden=wanted.length>0;
 $('pool-table').hidden=wanted.length===0;
 $('analysis').hidden=!selected;
 if(selected)calculate();
 const rwa=current.rwa;
 const hasBasis=Number.isFinite(rwa?.bps);
 $('basis-metrics').hidden=!hasBasis;
 $('basis-note').textContent=hasBasis
  ? rwa.label+(rwa.state==='synthetic'?'. Both figures are synthetic, not prices reported by the linked sources.':'')+' Not an executable quote.'
  : rwa?.reason??'A comparable basis snapshot is not available.';
 if(hasBasis){
  $('mark').textContent=money(rwa.mark);$('reference').textContent=money(rwa.ref);
  $('mark-when').textContent=rwa.markAt;$('reference-when').textContent=rwa.referenceAt;
  const b=rwa.bps, prefix=b>0?'+':'';
  $('premium').textContent=prefix+(b/100).toFixed(2)+'% ('+prefix+b.toFixed(0)+' bps)';
 }
 renderSources($('basis-sources'),rwa?.sources??[]);
}
function getScenarioInputs(){
 const size=positionUSD($('position').value),feeInput=$('fee').value.trim(),fee=validFeeBps(feeInput);
 const metrics=windowMetrics(selected.candles,current.days,selected.tvl,fee,current.windowEnd);
 return {size,fee,feeInput,metrics,estimate:scenario(metrics,size)};
}
function calculate(){
 if(!selected)return;
 const {metrics:m,estimate:s,size,fee,feeInput}=getScenarioInputs();
 const badSize=size===null,badFee=fee===null&&(feeInput!==''||$('fee').validity?.badInput);
 $('position').setAttribute('aria-invalid',String(badSize));
 $('fee').setAttribute('aria-invalid',String(Boolean(badFee)));
 $('scenario-feedback').textContent=[
  badSize?'Enter an initial size from $1 to $1 billion.':null,
  badFee?'Enter a fee assumption from 0 to 1,000 bps.':null,
 ].filter(Boolean).join(' ');
 const missing=!m.coverage?'A requested daily close is missing. Period estimates are unavailable.':
   !m.contiguous?'Daily history has a gap. Fees and net are unavailable for this window.':'';
 const partial=$('partial-state');partial.hidden=!missing;partial.textContent=missing;
 setMetric('fees',s.fees);setMetric('il',s.ilUSD);setMetric('net',s.net);setMetric('apr',m.annualized,pct);
 $('method').textContent=[selected.note,!m.coverage?'A daily close is missing at a requested endpoint; period estimates are unavailable, not zero.':null,
 m.coverage&&!m.contiguous?'There is a gap in daily candles; the fee estimate is withheld.':null,
 current.mode==='live'&&feeInput===''?'A live fee tier is not supplied; enter a verified assumption to estimate fees.':null,
 '50/50 constant-product baseline even for concentrated pools. SOL/USD is a SOL/USDC proxy (assumes stable USDC). Fees use current TVL and the entered fee tier; they omit fee splits and position range. Not an executable quote.'].filter(Boolean).join(' ');
 const chart=$('chart');chart.replaceChildren();
 if(selected.candles.length>=2){
   const fc=selected.candles.map(c=>c.close),tc=selected.candles.map(c=>c.time), min=Math.min(...fc), max=Math.max(...fc);
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 400 100');svg.setAttribute('role','img');
   svg.setAttribute('aria-label','SOL USD price series. First '+money(fc[0])+', latest '+money(fc.at(-1))+'.');
   let part=[];
   function flush(){
     if(part.length>1){const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');line.setAttribute('points',part.join(' '));svg.append(line);}
     part=[];
   }
   fc.forEach((v,i)=>{
    if(i&&tc[i]-tc[i-1]>86400)flush();
    part.push((5+390*(tc[i]-tc[0])/(tc.at(-1)-tc[0])).toFixed(1)+','+(94-(max===min?.5:(v-min)/(max-min))*87).toFixed(1));
   });flush();
   chart.append(node('b','SOL/USD daily closes · '+money(fc[0])+' → '+money(fc.at(-1))),svg);
 }else{
  chart.append(node('b','No chart yet. At least two usable daily closes are needed.'));
 }
}
async function load(e){
 e?.preventDefault();
 const version=++sequence;
 controller?.abort();controller=new AbortController();
 const mode=$('mode').value,days=$('days').value;
 current=null;selected=null;
 setPhase('loading',mode==='demo'?'Loading synthetic example…':'Waiting for CoinGecko…');
 try{
  const r=await fetch('/api/coingecko/terminal?mode='+mode+'&days='+days,{signal:controller.signal});const body=await r.json();
  if(version!==sequence)return;
  if(!r.ok)throw new Error(typeof body?.error==='string'?body.error:'Data could not be loaded.');
  if(body?.mode!==mode||body.days!==Number(days)||!Number.isSafeInteger(body.windowEnd)||
     typeof body.pair!=='string'||(mode==='live'&&body.rwa?.state==='synthetic')||!Array.isArray(body.pools)||!body.pools.every(p=>Array.isArray(p?.candles)&&Array.isArray(p?.sources)))
     throw new Error('Received an unexpected snapshot. No results were shown.');
  current=body;renderPools();
  setPhase('ready',(body.mode==='demo'?'Synthetic demo · ':'CoinGecko snapshot · ')+body.pair+' · '+body.days+' days');
 }catch(e){
  if(version!==sequence)return;
  current=null;selected=null;
  setPhase('error',e instanceof SyntaxError?'The server returned an unreadable response. Try again.':e.message||'Data could not be loaded.');
 }
}
$('filters').addEventListener('submit',load);
$('retry').addEventListener('click',()=>{
 $('load').focus?.();return load();
});
$('empty-retry').addEventListener('click',()=>{
 $('load').focus?.();return load();
});
$('use-demo').addEventListener('click',()=>{
 $('mode').value='demo';$('load').focus?.();return load();
});
$('historical').addEventListener('change',renderPools);
$('position').addEventListener('input',()=>{announceExport('');calculate();});
$('fee').addEventListener('input',()=>{announceExport('');calculate();});
$('wallet').addEventListener('click',async()=>{
 if(walletBusy)return;
 const provider=wallet??window.phantom?.solana??window.solflare;
 const action=wallet?'disconnect':'connect';
 if(typeof provider?.[action]!=='function'){
  $('wallet-state').textContent=wallet?'This wallet cannot be disconnected here. Use the wallet to disconnect.':'No supported wallet detected. Continue with manual sizing.';
  return;
 }
 walletBusy=true;
 $('wallet').setAttribute('aria-disabled','true');
 $('wallet-state').textContent=action==='disconnect'?'Waiting for the wallet to disconnect…':'Waiting for wallet authorization…';
 try{
  const result=await provider[action]();
  if(action==='disconnect'){
   wallet=null;$('wallet').textContent='Connect wallet (optional)';$('wallet-state').textContent='Disconnected. Nothing was signed.';
  }else{
   const key=(result?.publicKey??provider.publicKey)?.toString();
   if(!key)throw new Error('No account received');
   wallet=provider;
   $('wallet').textContent='Disconnect wallet';
   $('wallet-state').textContent='Connected: '+key.slice(0,4)+'…'+key.slice(-4)+'. No signature or balance request made.';
  }
 }catch{
  $('wallet-state').textContent=action==='disconnect'?'Disconnect failed. Your wallet may still be connected.':'Wallet connection not completed. Continue with manual sizing.';
 }finally{walletBusy=false;$('wallet').setAttribute('aria-disabled','false');}
});
$('export').addEventListener('click',()=>{
 if(!selected)return;
 const {metrics:m,estimate:s,size,fee,feeInput}=getScenarioInputs();
 const rwa=current.rwa;
 const memo=['# Risk Ledger scenario','Source mode: '+(current.mode==='demo'?'synthetic demonstration, not real data':'CoinGecko snapshot'),'Pair: '+current.pair,'Pool: '+selected.id+' / '+selected.venue,'Window: '+current.days+' days','Initial size: '+(size===null?'Unavailable — enter $1 to $1 billion':money(size)),'Fee assumption: '+(fee===null?(feeInput?'Unavailable — invalid input':'Not entered'):fee+' bps'),'Fee estimate: '+money(s.fees),'IL vs hold: '+money(s.ilUSD),'Net vs hold: '+money(s.net),'Annualized fee estimate: '+pct(m.annualized),...basisMemo(rwa),'', $('method').textContent,'','## Sources',...selected.sources.map(x=>'- '+x.path+' · '+x.at),...(rwa?.sources??[]).map(x=>x.url?'- '+x.label+' · '+x.url:'- '+x.label+' · '+x.source+' · observed '+x.at+' · retrieved '+x.retrievedAt),'','Data by CoinGecko API for live mode. No transaction created. Not financial advice.'].join('\n');
 let url;
 try{
  url=URL.createObjectURL(new Blob([memo],{type:'text/markdown'}));
  const a=node('a','');a.href=url;a.download='risk-ledger-memo.md';a.click();
  announceExport('Memo prepared. Check your browser downloads.');
 }catch{
  announceExport('Could not prepare the memo. Try exporting again.',true);
 }finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),1000);}
});
load();

