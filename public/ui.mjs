
import {windowMetrics,positionUSD,validFeeBps} from './math.mjs';
import {RANGES,rangeKey,rangeScenario,rangeIL,constantProductLiquidity,rebalancePlan,referenceBasis} from './clmm.mjs';
import {basisMemo} from './spy-basis.mjs';
const $=id=>document.getElementById(id);
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
const money=n=>Number.isFinite(n)?usd.format(n):'Unavailable';
const pct=n=>Number.isFinite(n)?(n*100).toFixed(2)+'%':'Unavailable';
const num=(n,d=4)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'Unavailable';
const compact=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2});
const short=n=>Number.isFinite(n)?compact.format(n):'Unavailable';
let pref='wide',current=null,selected=null,sequence=0,wallet=null,walletBusy=false,controller=null,balances=null,balanceSeq=0;
const RESERVE_SOL=0.05;
function status(text,error=false){$('status').textContent=text;$('status').dataset.error=String(error);}
function node(tag,text){const e=document.createElement(tag);e.textContent=text;return e;}
function setPhase(phase,text){
 const loading=phase==='loading';
 $('terminal').dataset.phase=phase;
 $('terminal').setAttribute('aria-busy',String(loading));
 $('terminal').hidden=phase!=='ready';
 $('snapshot-idle').hidden=phase!=='idle';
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
function announceExport(text,error=false){const t=$('export-status');t.textContent=text;t.dataset.error=String(error);}
const modelLabel=m=>m==='concentrated'?'CLMM':m==='dlmm'?'DLMM (bins)':m==='constant-product'?'xy=k':'Unknown';
const spotOf=p=>Number.isFinite(p?.spot)?p.spot:p?.candles?.at(-1)?.close;
const poolLiquidity=p=>p.model==='constant-product'?constantProductLiquidity(p.tvl,spotOf(p)):(Number.isFinite(p.activeLiquidity)?p.activeLiquidity:null);
const sourceText=x=>x.path?x.path+' · retrieved '+x.at:x.label+' · '+x.source+' · observed '+x.at+' · retrieved '+x.retrievedAt;
function renderSources(el,sources,extra=[]){
 el.replaceChildren(...extra,...sources.map(x=>{
  const li=node('li','');
  if (typeof x.url==='string' && x.url.startsWith('https://')) {const a=node('a',x.label);a.href=x.url;li.append(a);}
  else li.textContent=sourceText(x);
  return li;
 }));
}
function feeSourceItem(pool){
 if(!pool.feeSource)return [];
 const li=node('li','Fee tier: ');
 if(pool.feeSource.url){const a=node('a',pool.feeSource.label);a.href=pool.feeSource.url;li.append(a);}else li.append(pool.feeSource.label);
 li.append(' · '+(pool.feeSource.detail??'')+' · retrieved '+pool.feeSource.at);
 return [li];
}
// xy=k pools are always full range; Meteora DLMM positions are bin-bounded, so there is no full-range option.
function effectiveRange(pool,key=rangeKey($('range').value)){
 if(pool?.model==='constant-product')return RANGES.full;
 if(pool?.model==='dlmm'&&key==='full')return RANGES.wide;
 return RANGES[key];
}
function currentRange(){
 const model=selected?.model;
 $('range').disabled=model==='constant-product';
 for(const o of $('range').options??[])o.disabled=(model==='dlmm'&&o.value==='full')||(model==='constant-product'&&o.value!=='full');
 const r=effectiveRange(selected);
 $('range').value=r.key;
 return r;
}
function setFormText(pool){
 announceExport('');
 $('range').value=pref;
 $('active-pool').textContent=pool.name+' · '+pool.venue;
 $('fee').value=pool.feeBps==null?'':String(pool.feeBps);
 const fs=$('fee-source');
 if(pool.feeSource) fs.textContent='Fee tier auto-filled from '+pool.feeSource.label+' ('+pool.feeBps+' bps'+(Number.isFinite(pool.lpShare)&&pool.lpShare<1?'; LPs keep '+(pool.lpShare*100).toFixed(1)+'% after protocol cut':'')+'). Edit to override.';
 else fs.textContent=pool.feeNote??'No fee tier published for this pool. Enter a verified tier.';
 renderSources($('sources'),pool.sources,feeSourceItem(pool));
}
function poolRow(pool){
 const tr=node('tr','');
 const button=node('button',pool.name+' · '+pool.venue);
 button.type='button';button.setAttribute('aria-pressed',String(selected===pool));
 button.addEventListener('click',()=>{selected=pool;setFormText(pool);renderPools();$('pools').querySelector('button[aria-pressed=true]')?.focus()});
 const td=node('td','');td.append(button);
 const m=windowMetrics(pool.candles,current.days,pool.tvl,pool.feeBps,current.windowEnd);
 const er=effectiveRange(pool,rangeKey(pref));
 const ranged=m.coverage?rangeIL(pool.candles[0].close,pool.candles.at(-1).close,er.width):null;
 tr.append(td,node('td',modelLabel(pool.model)),node('td',Number.isFinite(pool.feeBps)?pool.feeBps+' bps':'Unavailable'),node('td',short(pool.tvl)),node('td',short(pool.volume24)),node('td',pct(m.il)),node('td',pct(ranged)+(er.key!==rangeKey(pref)?' ('+er.label.split(' ')[0]+')':'')));
 return tr;
}
function renderPools(){
 if(!current)return;
 const sv=current.survivorship;
 $('coverage').textContent='Top active pools only. Fee tiers come from each venue’s public API; missing candles are not proof of failure or delisting, and this snapshot is not survivorship-free.'+(sv?' Survivorship check: CoinGecko lists '+sv.listed+' SOL / USDC pools on the first '+sv.pagesRead+' result pages; '+sv.analysed+' are analysed here and '+sv.thin+' traded under $1,000 in the last 24h'+(sv.examples.length?' (e.g. '+sv.examples.map(e=>e.name+' on '+e.venue+', TVL '+short(e.tvl)+', 24h vol '+short(e.volume24)).join('; ')+')':'')+'. Pools outside the analysed set are not modelled.':'');
 $('range-col').textContent='IL · '+RANGES[rangeKey(pref)].label;
 const wanted=current.pools;
 if(!wanted.includes(selected)){selected=wanted[0]??null;if(selected)setFormText(selected);}
 $('pools').replaceChildren(...wanted.map(poolRow));
 $('empty-state').hidden=wanted.length>0;
 $('pool-table').hidden=wanted.length===0;
 $('analysis').hidden=!selected;
 if(selected)calculate();
 renderBasis();
}
function getScenarioInputs(){
 const size=positionUSD($('position').value),feeInput=$('fee').value.trim(),fee=validFeeBps(feeInput);
 const range=currentRange();
 const m=rangeScenario({candles:selected.candles,days:current.days,windowEnd:current.windowEnd,tvl:selected.tvl,feeBps:fee,
   lpShare:Number.isFinite(selected.lpShare)?selected.lpShare:1,activeLiquidity:poolLiquidity(selected),width:range.width,size});
 return {size,fee,feeInput,range,m};
}
function modelNote(m,range){
 const parts=[];
 if(selected.model==='constant-product')parts.push('Constant-product pool: liquidity is always full range, so xy=k IL applies exactly.');
 else parts.push(range.width==null?'Full-range position inside a concentrated pool: IL is xy=k, and fees are only your small share of the active tick.':'Range ±'+(range.width*100)+'% around the window’s opening close, with '+(Number.isFinite(m.efficiency)?m.efficiency.toFixed(1)+'×':'—')+' the liquidity per dollar of a full-range position. Below the lower bound the position is all SOL; above the upper bound it is all USDC and earns no fees.');
 if(m.shareModel==='active-liquidity')parts.push('Fee share per in-range day = your liquidity ÷ (current active liquidity + yours), net of the protocol cut. Active liquidity is today’s snapshot, assumed constant across the window.');
 if(selected.model==='dlmm')parts.push('Meteora DLMM positions are bin-bounded, so a full-range option is not offered.');
 if(m.shareModel==='pool-average')parts.push('Active-bin liquidity is not read for this venue, so in-range days earn the pool-average fee per dollar of TVL: this assumes your range is as concentrated as the average LP in the pool.');
 return parts.join(' ');
}
function calculate(){
 if(!selected)return;
 const {m,size,fee,feeInput,range}=getScenarioInputs();
 const badSize=size===null,badFee=fee===null&&(feeInput!==''||$('fee').validity?.badInput);
 $('position').setAttribute('aria-invalid',String(badSize));
 $('fee').setAttribute('aria-invalid',String(Boolean(badFee)));
 $('scenario-feedback').textContent=[badSize?'Enter an initial size from $1 to $1 billion.':null,badFee?'Enter a fee tier from 0 to 1,000 bps.':null].filter(Boolean).join(' ');
 const missing=!m.coverage?'A requested daily close is missing. Period estimates are unavailable.':!m.contiguous?'Daily history has a gap. Fees and net are unavailable for this window.':'';
 const partial=$('partial-state');partial.hidden=!missing;partial.textContent=missing;
 setMetric('fees',m.fees);setMetric('il',m.ilUSD);setMetric('net',m.net);setMetric('apr',m.annualized,pct);
 setMetric('in-range',m.daysInRange,()=>Number.isFinite(m.daysInRange)?m.daysInRange+' / '+m.daysTotal+' days':'Unavailable');
 setMetric('efficiency',m.efficiency,n=>Number.isFinite(n)?n.toFixed(1)+'×':'Unavailable');
 setMetric('il-pct',m.il,pct);
 $('bounds').textContent=m.bounds?(m.bounds.pb===Infinity?'Range: full (0 → ∞)':'Range: '+money(m.bounds.pa)+' → '+money(m.bounds.pb)+' SOL/USDC'):'';
 $('model-note').textContent=modelNote(m,range);
 const badge=$('fee-model-badge');
 badge.hidden=m.shareModel!=='pool-average';
 badge.textContent=m.shareModel==='pool-average'?'Fallback: pool-average fees. '+(selected.venue||'This venue')+' active-bin liquidity is not read, so this fee estimate assumes the average LP concentration.':'';
 $('method').textContent=[selected.note,!m.coverage?'A daily close is missing at a requested endpoint; period estimates are unavailable, not zero.':null,
  m.coverage&&!m.contiguous?'There is a gap in daily candles; the fee estimate is withheld.':null,
  current.mode==='live'&&feeInput===''?'A live fee tier is not available; enter a verified tier to estimate fees.':null,
  'IL uses Uniswap v3 / CLMM range math from the window’s opening daily close (full range reduces to 2√k/(1+k) − 1). In-range is judged on daily closes, so intraday excursions are not counted. SOL/USD proxies SOL/USDC (assumes stable USDC). Fees = Σ in-range daily pool volume × fee tier × LP share × your liquidity share. Not an executable quote.'].filter(Boolean).join(' ');
 drawChart(m);
 renderPlan();
}
function drawChart(m){
 const chart=$('chart');chart.replaceChildren();
 if(selected.candles.length<2){chart.append(node('b','No chart yet. At least two usable daily closes are needed.'));return;}
 const NS='http://www.w3.org/2000/svg';
 const fc=selected.candles.map(c=>c.close),tc=selected.candles.map(c=>c.time);
 const finite=m.bounds&&Number.isFinite(m.bounds.pb);
 const min=Math.min(...fc,...(finite?[m.bounds.pa]:[])),max=Math.max(...fc,...(finite?[m.bounds.pb]:[]));
 const y=v=>(94-(max===min?.5:(v-min)/(max-min))*87).toFixed(1);
 const svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox','0 0 400 100');svg.setAttribute('role','img');
 svg.setAttribute('aria-label','SOL USD price series. First '+money(fc[0])+', latest '+money(fc.at(-1))+'.');
 if(finite){
  const band=document.createElementNS(NS,'rect');band.setAttribute('x','5');band.setAttribute('width','390');
  band.setAttribute('y',y(m.bounds.pb));band.setAttribute('height',String(Math.max(0.5,y(m.bounds.pa)-y(m.bounds.pb))));band.setAttribute('class','band');svg.append(band);
 }
 let part=[];
 const flush=()=>{if(part.length>1){const line=document.createElementNS(NS,'polyline');line.setAttribute('points',part.join(' '));svg.append(line);}part=[];};
 fc.forEach((v,i)=>{if(i&&tc[i]-tc[i-1]>86400)flush();part.push((5+390*(tc[i]-tc[0])/(tc.at(-1)-tc[0])).toFixed(1)+','+y(v));});flush();
 chart.append(node('b','SOL/USD daily closes · '+money(fc[0])+' → '+money(fc.at(-1))+(finite?' · shaded band = position range':'')),svg);
}
function planLines(){
 if(!balances||!selected)return null;
 const range=currentRange();
 const plan=rebalancePlan({sol:balances.sol,usdc:balances.usdc,price:spotOf(selected),width:range.width,size:$('position').value,reserveSol:RESERVE_SOL});
 if(!plan)return {plan:null,lines:['Rebalance plan unavailable: a current pool price and valid size are needed.']};
 if(plan.deployUSD<=0)return {plan,lines:['This wallet holds no deployable SOL or USDC (after a '+RESERVE_SOL+' SOL fee reserve). No plan to propose.']};
 const lines=[
  'Target: '+selected.venue+' '+range.label+(plan.bounds.pb===Infinity?'':' · '+money(plan.bounds.pa)+' → '+money(plan.bounds.pb))+' around the current pool price '+money(plan.price)+'.',
  'Deploy '+money(plan.deployUSD)+(plan.capped?' (capped at wallet value)':'')+' as '+num(plan.targetSol)+' SOL + '+num(plan.targetUsdc,2)+' USDC ('+(plan.solShare*100).toFixed(1)+'% / '+((1-plan.solShare)*100).toFixed(1)+'% by value).',
  plan.swap?'Swap first: ~'+num(plan.swap.amountIn,plan.swap.from==='USDC'?2:4)+' '+plan.swap.from+' → ~'+num(plan.swap.amountOut,plan.swap.to==='USDC'?2:4)+' '+plan.swap.to+' (before swap fees and slippage).':'No swap needed: the wallet already holds enough of each token.',
  'Keep '+num(plan.reserveSol)+' SOL for network fees.',
  'Non-custodial plan: Range Almanac requests no signature. Use "Preview unsigned swap" to see the exact transaction Jupiter would build for this swap, simulated on Solana RPC without signing.',
 ];
 return {plan,lines};
}
function renderPlan(){
 const out=planLines();
 $('plan').hidden=!out;
 if(out)$('plan-list').replaceChildren(...out.lines.map(l=>node('li',l)));
 const swap=out?.plan?.swap, addr=balances?.address;
 $('preview-swap').hidden=!(swap&&addr);
 $('preview-out').replaceChildren();
}
const PROGRAM_NAMES={ComputeBudget111111111111111111111111111111:'Compute Budget',ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL:'Associated Token',['11111111111111111111111111111111']:'System',TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA:'SPL Token',JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4:'Jupiter v6'};
async function previewSwap(){
 const out=planLines(), swap=out?.plan?.swap, addr=balances?.address;
 if(!swap||!addr)return;
 const btn=$('preview-swap'), box=$('preview-out');
 btn.disabled=true;box.replaceChildren(node('li','Asking Jupiter to build the swap and Solana RPC to simulate it…'));
 try{
  const q=new URLSearchParams({wallet:addr,from:swap.from,amount:String(Number(swap.amountIn.toFixed(swap.from==='USDC'?6:9)))});
  const r=await fetch('/api/rebalance/preview?'+q);const b=await r.json();
  if(!r.ok)throw new Error(b.error||'Preview unavailable.');
  const t=b.transaction,s=b.simulation,qq=b.quote;
  box.replaceChildren(
   node('li','Route: '+num(qq.inAmount,b.from==='USDC'?2:4)+' '+b.from+' → '+num(qq.outAmount,b.to==='USDC'?2:4)+' '+b.to+' (minimum '+num(qq.minOut,b.to==='USDC'?2:4)+' after '+(qq.slippageBps/100)+'% slippage) via '+(qq.route.join(' → ')||'Jupiter')+'; price impact '+qq.priceImpactPct+'%.'),
   node('li','Transaction: '+t.version+', '+t.bytes+' bytes, '+t.signatureSlots+' signature slot'+(t.signatureSlots===1?'':'s')+', all empty (unsigned).'),
   node('li',s.ran?(s.ok?'Simulation: would succeed, '+(s.unitsConsumed??'?')+' compute units, '+s.programs.length+' top-level program'+(s.programs.length===1?'':'s')+' ('+s.programs.map(p=>PROGRAM_NAMES[p]??p.slice(0,4)+'…').join(', ')+').':'Simulation: would fail ('+s.error+'). Nothing was sent.'):'Simulation: '+s.error),
   node('li',b.note));
 }catch(e){box.replaceChildren(node('li',e.message+' Nothing was built or signed.'));}
 finally{btn.disabled=false;}
}
function renderBasis(){
 const rwa=current?.rwa;
 const live=rwa?.state==='live-mark';
 const synthetic=Number.isFinite(rwa?.bps);
 $('basis-metrics').hidden=!synthetic;
 $('rwa-live').hidden=!live;$('basis-calc').hidden=!live;
 $('basis-note').textContent=synthetic?rwa.label+(rwa.state==='synthetic'?'. Both figures are synthetic, not prices reported by the linked sources.':'')+' Not an executable quote.':rwa?.reason??'A comparable basis snapshot is not available.';
 if(synthetic){
  $('mark').textContent=money(rwa.mark);$('reference').textContent=money(rwa.ref);
  $('mark-when').textContent=rwa.markAt;$('reference-when').textContent=rwa.referenceAt;
  const b=rwa.bps,prefix=b>0?'+':'';
  $('premium').textContent=prefix+(b/100).toFixed(2)+'% ('+prefix+b.toFixed(0)+' bps)';
 }
 if(live){
  $('rwa-price').textContent=money(rwa.token.priceUSD);$('rwa-price-when').textContent='CoinGecko onchain · '+rwa.token.observedAt;
  $('rwa-agg').textContent=money(rwa.aggregate?.priceUSD);$('rwa-agg-when').textContent=rwa.aggregate?.lastUpdatedAt?'CoinGecko aggregate · updated '+rwa.aggregate.lastUpdatedAt:'Unavailable';
  $('rwa-vol').textContent=short(rwa.token.volume24);$('rwa-liq').textContent=short(rwa.token.reserveUSD);
  $('rwa-peers').replaceChildren(...((rwa.peers??[]).length?rwa.peers.map(p=>node('li','vs '+p.label+' '+money(p.priceUSD)+': SPYx '+(p.bps>=0?'+':'')+p.bps+' bps'+(p.lastUpdatedAt?' · peer updated '+p.lastUpdatedAt:''))):[node('li','Peer prices unavailable right now.')]));
  $('rwa-pools').replaceChildren(...(rwa.pools??[]).map(p=>node('li',p.name+' · '+p.dex+' · '+money(p.priceUSD)+' · liquidity '+short(p.reserveUSD)+' · 24h vol '+short(p.volume24))));
  calcBasis();
 }
 renderSources($('basis-sources'),rwa?.sources??[]);
}
function calcBasis(){
 const rwa=current?.rwa;
 if(rwa?.state!=='live-mark')return null;
 const ref=$('spy-ref').value.trim(),mult=$('spy-mult').value.trim()||'1';
 const bps=referenceBasis(rwa.token.priceUSD,ref,mult);
 const out=$('basis-calc-out');
 if(!ref){out.textContent='Enter a live SPY share price to compute basis. Nothing is assumed.';out.dataset.value='unavailable';return null;}
 if(bps===null){out.textContent='Enter a positive SPY price and multiplier.';out.dataset.value='unavailable';return null;}
 const p=bps>0?'+':'';
 const enteredAt=new Date().toISOString().slice(0,16).replace('T',' ')+' UTC';
 const seen=$('spy-ref-at').value.trim();
 out.textContent='SPYx '+(bps>=0?'premium':'discount')+' '+p+(bps/100).toFixed(2)+'% ('+p+bps.toFixed(0)+' bps): SPYx '+money(rwa.token.priceUSD)+' (CoinGecko, observed '+rwa.token.observedAt+')'+(Number(mult)!==1?' ÷ '+mult:'')+' vs SPY '+money(Number(ref))+' (user-supplied reference'+(seen?', seen '+seen:', source and time not given')+'; entered '+enteredAt+'). Not an executable quote.';
 out.dataset.value='estimated';
 return {bps,ref:Number(ref),mult:Number(mult),at:(seen?seen+'; ':'')+'user-supplied, entered '+enteredAt};
}
async function load(e){
 e?.preventDefault();
 const version=++sequence;
 controller?.abort();controller=new AbortController();
 const days=$('days').value;
 current=null;selected=null;
 setPhase('loading','Waiting for CoinGecko…');
 try{
  const r=await fetch('/api/coingecko/terminal?days='+days,{signal:controller.signal});const body=await r.json();
  if(version!==sequence)return;
  if(!r.ok)throw new Error(typeof body?.error==='string'?body.error:'Data could not be loaded.');
  if(body?.mode!=='live'||body.days!==Number(days)||!Number.isSafeInteger(body.windowEnd)||
     typeof body.pair!=='string'||body.rwa?.state==='synthetic'||!Array.isArray(body.pools)||!body.pools.every(p=>Array.isArray(p?.candles)&&Array.isArray(p?.sources)))
     throw new Error('Received an unexpected snapshot. No results were shown.');
  current=body;renderPools();
  setPhase('ready','CoinGecko snapshot · '+body.pair+' · '+body.days+' days');
 }catch(e){
  if(version!==sequence)return;
  current=null;selected=null;
  setPhase('error',e instanceof SyntaxError?'The server returned an unreadable response. Try again.':e.message||'Data could not be loaded.');
 }
}
async function readBalances(address){
 const v=++balanceSeq;
 $('wallet-state').textContent='Reading SOL and USDC balances from Solana RPC…';
 try{
  const r=await fetch('/api/wallet/balances?address='+encodeURIComponent(address));const body=await r.json();
  if(v!==balanceSeq)return;
  if(!r.ok)throw new Error(body?.error??'Balances are unavailable.');
  balances=body;
  const price=selected?spotOf(selected):null;
  const value=Number.isFinite(price)?Math.max(0,body.sol-RESERVE_SOL)*price+body.usdc:null;
  $('bal-sol').textContent=num(body.sol)+' SOL';$('bal-usdc').textContent=num(body.usdc,2)+' USDC';$('bal-value').textContent=money(value);
  $('balances').hidden=false;
  $('wallet-state').textContent='Balances for '+body.address.slice(0,4)+'…'+body.address.slice(-4)+' at slot '+body.slot+' via '+body.source.host+'. Read only; nothing signed.';
  if(Number.isFinite(value)&&value>=1){$('position').value=String(Math.floor(value*100)/100);}
  calculate();
 }catch(err){
  if(v!==balanceSeq)return;
  balances=null;$('balances').hidden=true;$('plan').hidden=true;
  $('wallet-state').textContent=err.message||'Balances are unavailable.';
 }
}
$('filters').addEventListener('submit',load);
$('retry').addEventListener('click',()=>{$('load').focus?.();return load();});
$('empty-retry').addEventListener('click',()=>{$('load').focus?.();return load();});
function clearSnapshot(){
 ++sequence;controller?.abort();current=null;selected=null;
 setPhase('idle','No snapshot loaded.');
}
$('days').addEventListener('change',clearSnapshot);
$('position').addEventListener('input',()=>{announceExport('');calculate();});
$('fee').addEventListener('input',()=>{announceExport('');calculate();});
$('range').addEventListener('change',()=>{pref=rangeKey($('range').value);announceExport('');renderPools();});
for(const id of ['spy-ref','spy-mult','spy-ref-at'])$(id).addEventListener('input',calcBasis);
$('preview-swap').addEventListener('click',()=>void previewSwap());
$('wallet-form').addEventListener('submit',e=>{e.preventDefault();const a=$('wallet-address').value.trim();if(a)readBalances(a);else $('wallet-state').textContent='Paste a Solana wallet address or connect a wallet.';});
$('wallet').addEventListener('click',async()=>{
 if(walletBusy)return;
 const provider=wallet??window.phantom?.solana??window.solflare;
 const action=wallet?'disconnect':'connect';
 if(typeof provider?.[action]!=='function'){
  $('wallet-state').textContent=wallet?'Use the wallet app to disconnect.':'No Phantom or Solflare extension detected. Paste a wallet address instead.';
  return;
 }
 walletBusy=true;$('wallet').setAttribute('aria-disabled','true');
 $('wallet-state').textContent=action==='disconnect'?'Waiting for the wallet to disconnect…':'Waiting for wallet authorization…';
 try{
  const result=await provider[action]();
  if(action==='disconnect'){wallet=null;$('wallet').textContent='Connect Phantom / Solflare';$('wallet-state').textContent='Disconnected. Nothing was signed.';}
  else{
   const key=(result?.publicKey??provider.publicKey)?.toString();
   if(!key)throw new Error('No account received');
   wallet=provider;$('wallet').textContent='Disconnect wallet';$('wallet-address').value=key;
   await readBalances(key);
  }
 }catch{
  $('wallet-state').textContent=action==='disconnect'?'Disconnect did not complete. Your wallet may still be connected.':'Wallet authorization was not completed. Paste an address instead.';
 }finally{walletBusy=false;$('wallet').setAttribute('aria-disabled','false');}
});
$('export').addEventListener('click',()=>{
 if(!selected)return;
 const {m,size,fee,feeInput,range}=getScenarioInputs();
 const rwa=current.rwa, plan=planLines(), basis=calcBasis();
 const rwaLines=rwa?.state==='live-mark'?[
  'SPYx (CoinGecko onchain, '+rwa.token.mint+'): '+money(rwa.token.priceUSD)+' · observed '+rwa.token.observedAt,
  'SPYx (CoinGecko aggregate): '+money(rwa.aggregate?.priceUSD)+' · updated '+(rwa.aggregate?.lastUpdatedAt??'unavailable'),
  'SPYx 24h volume '+money(rwa.token.volume24)+' · pool liquidity '+money(rwa.token.reserveUSD),
  basis?'Basis vs user-supplied SPY reference '+money(basis.ref)+(basis.at?' ('+basis.at+')':'')+(basis.mult!==1?' with multiplier '+basis.mult:'')+': '+(basis.bps>=0?'+':'')+basis.bps.toFixed(0)+' bps':'Basis: no SPY reference entered; not computed.',
 ]:basisMemo(rwa);
 const memo=['# Range Almanac scenario','Source: CoinGecko snapshot','Pair: '+current.pair,'Pool: '+selected.id+' / '+selected.venue+' ('+modelLabel(selected.model)+')','Window: '+current.days+' days',
  'Position range: '+range.label+(m.bounds&&m.bounds.pb!==Infinity?' · '+money(m.bounds.pa)+' → '+money(m.bounds.pb):''),
  'Capital efficiency vs full range: '+(Number.isFinite(m.efficiency)?m.efficiency.toFixed(2)+'×':'Unavailable'),
  'Days in range (daily closes): '+(Number.isFinite(m.daysInRange)?m.daysInRange+' / '+m.daysTotal:'Unavailable'),
  'Initial size: '+(size===null?'Unavailable — enter $1 to $1 billion':money(size)),
  'Fee tier: '+(fee===null?(feeInput?'Unavailable — invalid input':'Not entered'):fee+' bps')+(selected.feeSource&&fee===selected.feeBps?' (from '+selected.feeSource.label+')':' (analyst entry)'),
  'LP share of fees: '+(Number.isFinite(selected.lpShare)?(selected.lpShare*100).toFixed(1)+'%':'Not published (gross used)'),
  'Fee share model: '+(m.shareModel==='active-liquidity'?'your liquidity ÷ (active liquidity '+num(poolLiquidity(selected),0)+' + yours)':m.shareModel==='pool-average'?'pool-average fee per $ of TVL while in range':'Unavailable'),
  'Fee estimate: '+money(m.fees),'IL vs hold: '+money(m.ilUSD)+' ('+pct(m.il)+')','Net vs hold: '+money(m.net),'Annualized fee estimate: '+pct(m.annualized),
  '','## Rebalance / range adjustment plan',...(plan?plan.lines.map(l=>'- '+l):['- No wallet balances read. Paste an address or connect a wallet to generate a plan.']),
  ...(balances?['- Balances: '+num(balances.sol)+' SOL, '+num(balances.usdc,2)+' USDC for '+balances.address+' at slot '+balances.slot+' ('+balances.source.host+', '+balances.source.at+')']:[]),
  '','## Tokenized asset (SPYx)',...rwaLines,'',$('model-note').textContent,'',$('method').textContent,'','## Sources',
  ...(selected.feeSource?['- Fee tier: '+selected.feeSource.label+' · '+(selected.feeSource.url??'')+' · '+selected.feeSource.detail+' · '+selected.feeSource.at]:[]),
  ...selected.sources.map(x=>'- '+x.path+' · '+x.at),...(rwa?.sources??[]).map(x=>x.url?'- '+x.label+' · '+x.url:'- '+sourceText(x)),
  '','Data by CoinGecko API for live mode. No transaction created. Not financial advice.'].join('\n');
 let url;
 try{
  url=URL.createObjectURL(new Blob([memo],{type:'text/markdown'}));
  const a=node('a','');a.href=url;a.download='range-almanac-risk-memo.md';a.click();
  announceExport('Memo prepared. Check your browser downloads.');
 }catch{announceExport('Could not prepare the memo. Try exporting again.',true);}
 finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),1000);}
});
clearSnapshot();
