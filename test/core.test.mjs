// Run: node --test
// Loads the pure logic between "// <core>" and "// </core>" in index.html.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const src=html.match(/\/\/ <core>([\s\S]*?)\/\/ <\/core>/)?.[1];
assert.ok(src,'index.html must contain a // <core> … // </core> block');
const C=new Function(src+';return {DEFAULT_RATIO,extPrice,calibrate,liveMark,wasRescued,pct,WINDOW,fmt,fmtUp,money,keyOf,maintRate,metrics,phaseOf,pickHero,classifyEvents,clockOffset,validAddress,buildQuery};')();

// Real position from Base Sepolia: NEAR long, $100 at 50x, opened 1796380140, liquidated 1796381044 (904s later).
const NEAR={marketIndex:'12',isLong:true,sizeInUsd:'100000000000000000000000000000000',sizeInTokens:'30268568292830000000',
  collateralAmount:'1999975',collateralTokenPriceMin:'1000000000000000000000000',leverage:'500172',openedAt:1786000000,updatedAt:1796380140};
const px=p=>({min:String(p),max:String(p)});

test('fmt: mm:ss, rounds up, never negative',()=>{
  assert.equal(C.fmt(900),'15:00');assert.equal(C.fmt(59.2),'01:00');assert.equal(C.fmt(0.4),'00:01');assert.equal(C.fmt(-5),'00:00');
});
test('fmtUp: elapsed time grows past an hour',()=>{
  assert.equal(C.fmtUp(192),'+03:12');assert.equal(C.fmtUp(3725),'+1:02:05');
});
test('validAddress rejects anything that is not a 20-byte hex address',()=>{
  assert.equal(C.validAddress('0xf06e1f66aadae1d82d7b0c6243b1db26f45722a7'),true);
  assert.equal(C.validAddress('0x123'),false);assert.equal(C.validAddress('0xf06e"}){id}#'),false);assert.equal(C.validAddress(''),false);
});
test('metrics reproduces the on-chain PnL of a real liquidation',()=>{
  const m=C.metrics(NEAR,px('3271820588098'));           // price the liquidation executed at
  assert.ok(Math.abs(m.pnl-(-0.9667))<0.001,'pnl '+m.pnl); // subgraph basePnlUsd = -0.96668
  assert.ok(Math.abs(m.size-100)<1e-9);assert.ok(Math.abs(m.coll-1.999975)<1e-9);
  assert.ok(Math.abs(m.entry-3.303757)<0.0001,'entry '+m.entry);
  assert.ok(Math.abs(m.mark-3.271821)<0.0001);
});
test('metrics: short PnL is mirrored and uses max price',()=>{
  const m=C.metrics({...NEAR,isLong:false},{min:'1',max:'3271820588098'});
  assert.ok(Math.abs(m.pnl-0.9667)<0.001);
});
test('metrics: healthy at entry, under water past the estimated liquidation price',()=>{
  const at=C.metrics(NEAR,px('3303757185766'));
  assert.equal(at.under,false);assert.ok(at.distPct>0.5&&at.distPct<1.5,'dist '+at.distPct);
  assert.ok(at.liq<at.entry&&at.liq>at.entry*0.98,'liq '+at.liq);
  const below=C.metrics(NEAR,px(Math.round(at.liq*0.999*1e12)));
  assert.equal(below.under,true);assert.ok(below.distPct<0);
  const short=C.metrics({...NEAR,isLong:false},px('3303757185766'));
  assert.ok(short.liq>short.entry);
});
test('metrics returns null without a price or with a zero-size position',()=>{
  assert.equal(C.metrics(NEAR,undefined),null);
  assert.equal(C.metrics({...NEAR,sizeInUsd:'0',sizeInTokens:'0'},px('3271820588098')),null);
});
test('maintRate: majors 0.5%, long-tail 1.05%, override wins',()=>{
  assert.equal(C.maintRate('1'),0.005);assert.equal(C.maintRate('12'),0.0105);assert.equal(C.maintRate('12',0.02),0.02);
});
test('phaseOf covers every situation',()=>{
  const ok={under:false,pnl:-1},bad={under:true,pnl:-5},green={under:false,pnl:3};
  assert.equal(C.phaseOf(600,ok,false),'protected');
  assert.equal(C.phaseOf(600,null,false),'protected');            // no price yet
  assert.equal(C.phaseOf(600,bad,false),'rescue');
  assert.equal(C.phaseOf(600,ok,true),'rescued');
  assert.equal(C.phaseOf(600,green,true),'profit');
  assert.equal(C.phaseOf(600,green,false),'protected');           // green without a rescue is just protected
  assert.equal(C.phaseOf(0,ok,false),'standard');
  assert.equal(C.phaseOf(-30,ok,true),'standard');
  assert.equal(C.phaseOf(-1,bad,true),'imminent');
});
test('pickHero: latest = most recently updated, not first-ever opened',()=>{
  const reopened={marketIndex:'1',isLong:true,openedAt:100,updatedAt:5000};  // key reused: openedAt is stale
  const older={marketIndex:'2',isLong:true,openedAt:4000,updatedAt:4000};
  assert.equal(C.pickHero([older,reopened],'latest'),reopened);
  assert.equal(C.pickHero([],'latest'),null);
});
test('pickHero: soonest expiry, pin by index, pin by market',()=>{
  const a={marketIndex:'1',isLong:true,updatedAt:5000},b={marketIndex:'2',isLong:false,updatedAt:4000},c={marketIndex:'5',isLong:true,updatedAt:10};
  assert.equal(C.pickHero([a,b,c],'soonest',null,4100),b);          // c already expired, b expires first
  assert.equal(C.pickHero([a,b,c],'pin2'),b);
  assert.equal(C.pickHero([a,b,c],'pin9'),null);
  assert.equal(C.pickHero([a,b,c],'latest','ETH'),b);
  assert.equal(C.pickHero([a,b,c],'latest','ZZZ'),null);
});
test('classifyEvents: liquidation, full close, partial close; nothing shown twice',()=>{
  const ev=[{id:'c',orderType:'5',marketIndex:'12',isLong:true,pnlUsd:'-1044843367460708439495073885604',timestamp:1000},
            {id:'b',orderType:'2',marketIndex:'1',isLong:true,pnlUsd:'5000000000000000000000000000000',timestamp:999},
            {id:'a',orderType:'4',marketIndex:'2',isLong:false,pnlUsd:'-1000000000000000000000000000000',timestamp:998}];
  const seen=new Set();
  const out=C.classifyEvents(ev,new Set(['1:L']),seen,1001,false);
  assert.deepEqual(out.map(e=>e.kind),['liquidated','partial','closed']);
  assert.ok(Math.abs(out[0].pnl+1.0448)<0.001);assert.equal(out[0].key,'12:L');assert.equal(out[2].key,'2:S');
  assert.deepEqual(C.classifyEvents(ev,new Set(),seen,1002,false),[]);
});
test('classifyEvents: close result as % of margin, from remembered margin or the closing order',()=>{
  const ev=[{id:'x',orderType:'2',marketIndex:'1',isLong:true,pnlUsd:'5'+'0'.repeat(30),timestamp:10},
            {id:'y',orderType:'5',marketIndex:'12',isLong:true,pnlUsd:'-1044843367460708439495073885604',initialCollateralDeltaAmount:'1999975',timestamp:10},
            {id:'z',orderType:'2',marketIndex:'2',isLong:true,pnlUsd:'5'+'0'.repeat(30),timestamp:10}];
  const out=C.classifyEvents(ev,new Set(),new Set(),11,false,{'1:L':20});
  assert.equal(out[0].pct,25);assert.ok(Math.abs(out[1].pct+52.24)<0.01);assert.equal(out[2].pct,null);
  assert.equal(C.pct(25),'+25.0%');assert.equal(C.pct(-52.24),'\u221252.2%');assert.equal(C.pct(1284),'+1284%');
});
test('classifyEvents: on first load old history is silent, a just-happened event still shows',()=>{
  const ev=[{id:'n',orderType:'5',marketIndex:'12',isLong:true,pnlUsd:'-1',timestamp:995},{id:'o',orderType:'2',marketIndex:'1',isLong:true,pnlUsd:'1',timestamp:100}];
  const seen=new Set();const out=C.classifyEvents(ev,new Set(),seen,1000,true);
  assert.deepEqual(out.map(e=>e.id),['n']);assert.ok(seen.has('o'));
});
test('extPrice: plain names and 1000x "k" listings',()=>{
  assert.equal(C.extPrice({NEAR:3.26,kPEPE:0.012},'NEAR'),3.26);
  assert.equal(C.extPrice({kBONK:0.02},'BONK'),0.00002);
  assert.equal(C.extPrice({NEAR:3.26},'ZZZ'),null);assert.equal(C.extPrice(null,'NEAR'),null);
});
test('calibrate: learns the FX100/external ratio from a fresh FX100 print, ignores nonsense',()=>{
  assert.ok(Math.abs(C.DEFAULT_RATIO-0.9982)<1e-9);
  assert.ok(Math.abs(C.calibrate(undefined,3.2541,3.26)-3.2541/3.26)<1e-12);    // first observation is taken as is
  const r=C.calibrate(0.9982,3.2541,3.26);assert.ok(r>0.9981&&r<0.9983);          // later ones are smoothed
  assert.equal(C.calibrate(0.9982,1.70,3.26),0.9982);                            // stale print, 48% off: rejected
  assert.equal(C.calibrate(0.9982,3.25,0),0.9982);
});
test('liveMark: external price scaled to FX100 level, as raw oracle units',()=>{
  assert.deepEqual(C.liveMark(3.26,0.9982),{min:'3254132000000',max:'3254132000000'});
  assert.deepEqual(C.liveMark(3.26,undefined),C.liveMark(3.26,C.DEFAULT_RATIO));
  assert.equal(C.liveMark(null,1),null);
});
test('live price turns a stale "protected" into "rescue" (the NEAR bug)',()=>{
  const stale=C.metrics(NEAR,px('3303757185766'));                       // subgraph: last trade = own entry
  assert.equal(C.phaseOf(600,stale,false),'protected');
  const live=C.metrics(NEAR,C.liveMark(3.2700,0.9982));                  // market really is 1.2% lower
  assert.equal(live.under,true);assert.equal(C.phaseOf(600,live,false),'rescue');
});
test('wasRescued: price history since the window started crossed the liquidation price',()=>{
  const t=1796380140000,c=(i,l,h)=>({t:t+i*60000,l:String(l),h:String(h)});
  const liq=3.2724; // long
  assert.equal(C.wasRescued(true,liq,[c(0,3.30,3.31),c(1,3.275,3.30),c(2,3.29,3.31)],0.9982,t),true);   // 3.275*0.9982 = 3.2691
  assert.equal(C.wasRescued(true,liq,[c(0,3.30,3.31),c(1,3.285,3.30)],0.9982,t),false);
  assert.equal(C.wasRescued(true,liq,[c(-1,3.10,3.31),c(0,3.30,3.31)],0.9982,t),false);                  // dip before the window does not count
  assert.equal(C.wasRescued(false,3.34,[c(0,3.30,3.35)],0.9982,t),true);                                // short: high crosses
  assert.equal(C.wasRescued(false,3.34,[c(0,3.30,3.34)],0.9982,t),false);
  assert.equal(C.wasRescued(true,liq,[],0.9982,t),false);
});
test('clockOffset: trusts the local clock unless it is clearly wrong',()=>{
  assert.equal(C.clockOffset(-3),0);        // normal indexing lag
  assert.equal(C.clockOffset(40),40);       // local clock 40s slow: chain is provably ahead
  assert.equal(C.clockOffset(-120),-118);   // local clock ~2min fast
  assert.equal(C.clockOffset(null),0);
});
test('buildQuery is valid for the subgraph: quoted strings, open positions only',()=>{
  const q=C.buildQuery('0xf06e1f66aadae1d82d7b0c6243b1db26f45722a7',true);
  assert.match(q,/sizeInUsd_gt:"0"/);assert.match(q,/orderBy:updatedAt/);
  assert.match(q,/eventName:"OrderExecuted"/);assert.match(q,/orderType_in:\["2","3","4","5"\]/);
  assert.match(q,/marketInfos/);assert.doesNotMatch(C.buildQuery('0xf06e1f66aadae1d82d7b0c6243b1db26f45722a7',false),/marketInfos/);
});
