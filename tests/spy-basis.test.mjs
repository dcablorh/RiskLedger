import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {SPY, compareSpyBasis, syntheticSpyPair, basisMemo} from '../public/spy-basis.mjs';
import {makeServer,live} from '../server.mjs';
const get=()=>syntheticSpyPair();
const coingecko='https://docs.coingecko.com/reference/top-pools-contract-address';
const ssga='https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy';
const actual=()=>{
 const p=get();
 p.mode='historical';
 p.mark.source={kind:'solana-spyx-observation',url:coingecko,path:'/onchain/networks/solana/tokens/'+SPY.mint+'/pools?page=1'};
 p.reference.source={kind:'state-street-official-close',url:ssga};
 // Structurally attested test inputs; these values are still synthetic in real life.
 return p;
};
test('SPYx synthetic pair gives +1.00%, with price evidence distinct from supporting docs',()=>{
 const r=compareSpyBasis(get());
 assert.equal(r.state,'synthetic');assert.equal(r.bps,100);
 assert.equal(r.mark,707);assert.equal(r.ref,700);
 assert.equal(r.sources.filter(x=>x.label.startsWith('Synthetic')).length,2);
 assert.equal(r.sources.filter(x=>x.url).length,5);
 assert.match(basisMemo(r).join('\n'),/Synthetic matched-close example.*\n.*USD 707\.00 per scaled token.*\n.*USD 700\.00 per share.*\n.*\+1\.00% \(\+100 bps\)/u);
});
test('raw-decimal price is divided by an effective multiplier, only once',()=>{
 const p=get();
 Object.assign(p.mark,{price:1414,unit:'usd-per-raw-decimal-token',adjustment:'requires-scaling'});
 p.mark.multiplier={value:2,mint:SPY.mint,network:SPY.network,effectiveFrom:'2026-12-09T00:00:00Z',effectiveUntil:'2026-12-10T00:00:00Z',source:{kind:'synthetic',id:'risk-ledger-spyx-multiplier-v1'}};
 const r=compareSpyBasis(p);
 assert.equal(r.bps,100);assert.equal(r.multiplier,2);
 const wrong=structuredClone(p);wrong.mark.multiplier.effectiveUntil=wrong.mark.observedAt;
 assert.equal(compareSpyBasis(wrong).bps,null);
 wrong.mark={...p.mark,unit:'usd-per-raw-base-unit'};
 assert.equal(compareSpyBasis(wrong).bps,null);
 wrong.mark={...p.mark,unit:'usd-per-scaled-token',adjustment:'already-scaled'};
 assert.equal(compareSpyBasis(wrong).bps,null);
 const noProof=structuredClone(p);delete noProof.mark.multiplier;
 assert.equal(compareSpyBasis(noProof).bps,null);
});
test('wrong listings, currency, unit or unsupported observations are refused',()=>{
 for(const [side,key,value] of [
   ['mark','mint','Xwrong'],['mark','network','ethereum'],['mark','currency','USDC'],
   ['reference','exchange','NYSE'],['reference','isin','CH1436219716'],['reference','kind','nav'],
   ['reference','unit','usd-per-index-point'],['reference','price',0],
   ['reference','source',{kind:'coingecko-rwas-id',url:'https://docs.coingecko.com/reference/rwas-id'}],
   ['mark','observedAt',null],['mark','observedAt','2026-02-31T21:00:00Z'],
   ['mark','observedAt','2026-12-09T21:30:00Z'],['reference','retrievedAt','2026-12-10T21:00:00Z']]){
   const p=get();p[side][key]=value;
   assert.equal(compareSpyBasis(p).state,'unavailable',key);
 }
 const p=actual();p.mark.source.path=p.mark.source.path.replace(SPY.mint,'not-the-mint');
 assert.equal(compareSpyBasis(p).state,'unavailable');
});
test('fixture provenance cannot be relabeled as historical, prior-close or live',()=>{
 for(const mode of ['historical','prior-close','live']){
  const p=get();p.mode=mode;assert.equal(compareSpyBasis(p).bps,null);
 }
});
test('historical and prior-close semantics cannot pass as live basis or reuse a stale mark',()=>{
 const p=actual();
 assert.equal(compareSpyBasis(p).state,'historical');
 p.mark.observedAt='2026-12-10T15:30:00Z';
 p.mark.retrievedAt='2026-12-10T15:31:00Z';
 p.asOf='2026-12-10T15:31:00Z';
 assert.equal(compareSpyBasis(p).state,'unavailable');
 p.mode='prior-close';
 assert.equal(compareSpyBasis(p).state,'prior-close');
 assert.match(compareSpyBasis(p).label,/not live basis/u);
 p.asOf='2026-12-10T16:00:00Z';
 assert.equal(compareSpyBasis(p).state,'unavailable');
});
test('served demo shows an explicit fixture and old RWA environment inputs cannot manufacture live basis',async(t)=>{
 const server=makeServer({env:{},allowFixtures:true}).listen(0,'127.0.0.1');
 await once(server,'listening');t.after(()=>server.close());
 const root='http://127.0.0.1:'+server.address().port;
 assert.match(await (await fetch(root)).text(),/SPYx \/ NYSE Arca SPY/u);
 assert.match((await fetch(root+'/spy-basis.mjs')).headers.get('content-type'),/javascript/u);
 const {rwa}=await(await fetch(root+'/api/coingecko/terminal?mode=demo')).json();
 assert.equal(rwa.state,'synthetic');assert.equal(rwa.bps,100);
 let calls=0;
 const online=await live(7,{COINGECKO_API_KEY:'test-only',RWA_LABEL:'SPYx',RWA_MINT:SPY.mint,RWA_REFERENCE_CG_ID:'sp500-xstock'},()=>{
  calls++;return Response.json({data:[]});
 });
 // 1 pool search + 3 SPYx reads (token, pools, simple price) + 1 cross-issuer peer price read + 2 survivorship pool-list pages; env RWA_* inputs are ignored.
 assert.equal(calls,7);
 assert.equal(online.rwa.state,'unavailable');assert.equal(online.rwa.bps,null);
});


test('the live UI exports a user-entered basis and rejects a synthetic snapshot',async(t)=>{
 const mock=makeServer({env:{},allowFixtures:true}).listen(0,'127.0.0.1');
 await once(mock,'listening');t.after(()=>mock.close());
 const origin='http://127.0.0.1:'+mock.address().port;
 const realFetch=globalThis.fetch;
 let injectFixture=false;
 const html=await(await realFetch(origin)).text();
 const elements=new Map(),downloads=[];
 class Element {
   constructor(){this.value='';this.textContent='';this.dataset={};this.listeners={};this.children=[];this.hidden=false;}
   get parentElement(){return this.parent??=new Element();}
   addEventListener(k,fn){this.listeners[k]=fn;}
   append(...children){this.children.push(...children);}
   replaceChildren(...children){this.children=children;}
   setAttribute(){}
   click(){if(this.download)downloads.push(this);this.listeners.click?.();}
 }
 for(const [,id] of html.matchAll(/id="([^"]+)"/gu))elements.set(id,new Element());
 const el=id=>elements.get(id);
 el('days').value='30';el('position').value='1000';el('spy-ref').value='700';
 globalThis.document={getElementById:el,createElement:()=>new Element(),createElementNS:()=>new Element()};
 let callsToSnapshot=0;
 globalThis.fetch=async(path,options)=>{
   if(path.startsWith('/api/wallet/balances?')){
     assert.match(path,/address=9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM/u);
     return {ok:true,async json(){return {address:'9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',sol:2.05,usdc:50,slot:5,source:{host:'rpc.test',at:'2026-12-12T00:00:00.000Z'}};}};
   }
   assert.match(path,/^\/api\/coingecko\/terminal\?/u);
   callsToSnapshot++;
   const response=await realFetch(origin+path+'&mode=demo',options);
   return {ok:response.ok,async json(){
    const data=await response.json();
    return {...data,mode:'live',rwa:injectFixture?data.rwa:{
     state:'live-mark',token:{mint:SPY.mint,priceUSD:707,observedAt:'2026-12-12T00:00:00Z'},sources:[]
    }};
   }};
 };
 try{
  await import('../public/ui.mjs');
  assert.equal(callsToSnapshot,0);
  assert.equal(el('terminal').hidden,true);
  assert.equal(el('snapshot-idle').hidden,false);
  await el('filters').listeners.submit({preventDefault(){}});
  assert.match(el('basis-calc-out').textContent,/\+1\.00% \(\+100 bps\)/u);
  assert.match(el('coverage').textContent,/missing candles are not proof/u);
  el('export').click();
  assert.equal(downloads[0].download,'range-almanac-risk-memo.md');
  const {resolveObjectURL}=await import('node:buffer');
  const text=await resolveObjectURL(downloads[0].href).text();
  assert.match(text,/^# Range Almanac scenario/u);
  assert.match(text,/SPYx \(CoinGecko onchain/u);
  assert.match(text,/\$707\.00/u);
  assert.match(text,/\$700\.00/u);
  assert.match(text,/\+100 bps/u);
  assert.match(text,/No transaction created/u);
  el('position').value='';
  el('position').listeners.input();
  assert.match(el('scenario-feedback').textContent,/initial size from/);
  assert.equal(el('fees').textContent,'Unavailable');
  el('export').click();
  const invalid=await resolveObjectURL(downloads[1].href).text();
  assert.match(invalid,/Initial size: Unavailable/u);
  assert.equal(invalid.includes('Initial size: $0.00'),false);
  el('days').listeners.change();
  assert.equal(el('terminal').hidden,true);
  assert.match(el('status').textContent,/No snapshot loaded/u);
  injectFixture=true;
  await el('filters').listeners.submit({preventDefault(){}});
  assert.equal(el('terminal').hidden,true);
  assert.match(el('status').textContent,/unexpected snapshot/u);
  el('export').click();
  assert.equal(downloads.length,2);
  let calls=0,connect;
  globalThis.window={phantom:{solana:{
    connect(){calls++;return new Promise(resolve=>{connect=resolve;});},
    disconnect(){throw new Error('Fixture refuses disconnect.');},
  }}};
  const request=el('wallet').listeners.click();
  await el('wallet').listeners.click();
  assert.equal(calls,1);
  connect({publicKey:'9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'});
  await request;
  assert.match(el('wallet-state').textContent,/Balances for 9WzD…AWWM at slot 5/u);
  assert.equal(el('bal-sol').textContent,'2.05 SOL');
  await el('wallet').listeners.click();
  assert.equal(el('wallet').textContent,'Disconnect wallet');
  assert.match(el('wallet-state').textContent,/may still be connected/u);

 }finally{
   globalThis.fetch=realFetch;
   delete globalThis.document;
   delete globalThis.window;
 }
});

