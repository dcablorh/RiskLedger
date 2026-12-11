const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu;
export function number(x) {
  const numeric=typeof x==='number'||(typeof x==='string'&&decimal.test(x.trim()));
  return numeric&&Number.isFinite(Number(x))?Number(x):null;
}
export const positive=x=>number(x)!==null&&Number(x)>0?Number(x):null;
export const nonnegative=x=>number(x)!==null&&Number(x)>=0?Number(x):null;
export function positionUSD(x) {
  const n=number(x);
  return n!==null&&n>=1&&n<=1e9?n:null;
}
export function validFeeBps(x) {
  const n=nonnegative(x);
  return n!==null&&n<=1000?n:null;
}

export function windowMetrics(candles,days,tvl,feeBps,windowEnd=candles.at(-1)?.time) {
  const first=candles[0],last=candles.at(-1);
  const day=86400;
  const sampleDays=(last?.time-first?.time)/day;
  const coverage=Number.isSafeInteger(windowEnd)&&Number.isInteger(days)&&days>0&&first?.time===windowEnd-days*day&&last?.time===windowEnd;
  const contiguous=candles.length>1&&candles.every((c,i)=>!i||c.time-candles[i-1].time===day);
  const start=positive(first?.close),end=positive(last?.close);
  const ratio=coverage&&start&&end?positive(end/start):null;
  const root=ratio===null?null:Math.sqrt(ratio);
  const il=root===null?null:2/(root+1/root)-1;
  const volumes=candles.slice(1).map(c=>nonnegative(c.volume));
  const rawFee=validFeeBps(feeBps),liquidity=positive(tvl);
  const total=coverage&&contiguous&&volumes.every(v=>v!==null)?nonnegative(volumes.reduce((sum,v)=>sum+v,0)):null;
  const feeWindow=rawFee!==null&&total!==null&&liquidity!==null?nonnegative(total*(rawFee/10000)/liquidity):null;
  const annualized=feeWindow===null?null:nonnegative(feeWindow*(365/days));
  return {il,feeWindow,annualized,coverage,contiguous,ratio,sampleDays};
}
export function scenario(m,initialUSD) {
  const size=positionUSD(initialUSD);
  const empty={hodl:null,ilUSD:null,fees:null,net:null};
  if(size===null)return empty;
  const feeWindow=nonnegative(m.feeWindow);
  const fees=feeWindow===null?null:nonnegative(size*feeWindow);
  const ratio=positive(m.ratio),il=number(m.il);
  if(ratio===null||il===null)return {...empty,fees};
  const hodl=nonnegative(size*(0.5+ratio/2));
  const ilUSD=hodl===null?null:number(hodl*il);
  return {hodl,ilUSD,fees,net:fees===null||ilUSD===null?null:number(ilUSD+fees)};
}
export function basisBps(mark,reference) {
  return positive(mark)&&positive(reference)?number((Number(mark)/Number(reference)-1)*10000):null;
}

