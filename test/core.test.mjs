// Run: node --test
// Loads the pure logic between "// <core>" and "// </core>" in index.html.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const src=html.match(/\/\/ <core>([\s\S]*?)\/\/ <\/core>/)?.[1];
assert.ok(src,'index.html must contain a // <core> … // </core> block');
const C=new Function(src+';return {pct,WINDOW,fmt,fmtUp,money,keyOf,keccak,kwords,kstr,sel,posKey,storeKey,CHAIN,chainCalls,readChain,fmtAge,metrics,phaseOf,pickHero,classifyEvents,clockOffset,validAddress,buildQuery};')();

// Real position from Base Sepolia: NEAR long, $100 at 50x, opened 1796380140, liquidated 1796381044 (904s later).
const NEAR={marketIndex:'12',isLong:true,sizeInUsd:'100000000000000000000000000000000',sizeInTokens:'30268568292830000000',
  collateralAmount:'1999975',collateralTokenPriceMin:'1000000000000000000000000',leverage:'500172',openedAt:1786000000,updatedAt:1796380140};
const px=p=>({min:String(p),max:String(p)});
const CFG={mcf:0.01,fee:0.00075};   // NEAR market config read from FX100's DataStore: 1% min collateral for liquidation, 0.075% close fee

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
  const m=C.metrics(NEAR,px('3271820588098'),CFG);           // price the liquidation executed at
  assert.ok(Math.abs(m.pnl-(-0.9667))<0.001,'pnl '+m.pnl); // subgraph basePnlUsd = -0.96668
  assert.ok(Math.abs(m.size-100)<1e-9);assert.ok(Math.abs(m.coll-1.999975)<1e-9);
  assert.ok(Math.abs(m.entry-3.303757)<0.0001,'entry '+m.entry);
  assert.ok(Math.abs(m.mark-3.271821)<0.0001);
});
test('metrics: short PnL is mirrored and uses max price',()=>{
  const m=C.metrics({...NEAR,isLong:false},{min:'1',max:'3271820588098'},CFG);
  assert.ok(Math.abs(m.pnl-0.9667)<0.001);
});
test('metrics: FX100 liquidation rule = collateral + pnl - close fee < minCollateralFactorForLiquidation * size',()=>{
  const at=C.metrics(NEAR,px('3303757185766'),CFG);
  assert.equal(at.under,false);
  assert.ok(Math.abs(at.liq-at.entry*(100-1.999975+0.075+1)/100)<1e-9,'liq '+at.liq);   // long: price where remaining == 1% of size
  const real=C.metrics(NEAR,px('3271820588098'),CFG);                                      // FX100 really liquidated here, 904s after open
  assert.ok(Math.abs(real.remaining-(1.999975-0.96668-0.075))<0.001,'remaining '+real.remaining);
  assert.equal(real.under,true);
  const just=C.metrics(NEAR,px(Math.round(at.liq*1.0005*1e12)),CFG);assert.equal(just.under,false);
  const short=C.metrics({...NEAR,isLong:false},px('3303757185766'),CFG);assert.ok(short.liq>short.entry);
  const noCfg=C.metrics(NEAR,px('3271820588098'),undefined);                               // config not read yet: PnL only, never guess liquidation
  assert.equal(noCfg.under,false);assert.equal(noCfg.liq,null);assert.ok(Math.abs(noCfg.pnl+0.9667)<0.001);
});
test('metrics returns null without a price or with a zero-size position',()=>{
  assert.equal(C.metrics(NEAR,undefined,CFG),null);
  assert.equal(C.metrics({...NEAR,sizeInUsd:'0',sizeInTokens:'0'},px('3271820588098'),CFG),null);
});
test('keccak256 and FX100 storage keys match values verified on-chain',()=>{
  assert.equal(C.keccak(new Uint8Array()),'0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
  assert.equal(C.sel('transfer(address,uint256)'),'0xa9059cbb');
  assert.equal(C.sel('getUint(bytes32)'),'0xbd02d0f5');assert.equal(C.sel('latestRecordedPrices(address)'),'0xb7b7ab24');
  const pk=C.posKey('0x5ef354bbad743aefa1c4c82e34b9d49047d3eb72','1',true);
  assert.equal(pk,'0x84427feb93e4a9166036b8251858b17e83aa5a6b384938cf0bb8ef39d60b8559');
  assert.equal(C.storeKey(pk,'GRACE_END'),'0xcdbfb60253268fea614c2a976dc3a7a6e38a29007ba296e03d5538b5a21029fc');
  assert.equal(C.storeKey(pk,'GRACE_START'),'0xe39e6c86609a08cc0f0fffe241b9694ee7e504532f26d6ceb6a87bd08eac1406');
  assert.equal(C.kwords(C.kstr('MIN_COLLATERAL_FACTOR_FOR_LIQUIDATION'),12),'0x9d0085d4e84f23c86df235b375867dd8fb9fd728111f3282296f3c5e4deb5b39');
  assert.equal(C.kwords(C.kstr('POSITION_FEE_FACTOR'),12,false),'0x2cc0cd68f3e9ace47140f17dba4b00dcae483aef36d4021238b0108179c2774e');
});
test('chainCalls + readChain: grace window, market config and oracle print per open position',()=>{
  const A='0x5ef354bbad743aefa1c4c82e34b9d49047d3eb72',open=[{marketIndex:'1',isLong:true}],tokenOf={'1':'0x0555e30da8f98308edb960aa94c0db47230d2b9c'};
  const calls=C.chainCalls(A,open,{},tokenOf,C.CHAIN.sepolia);
  assert.deepEqual(calls.map(c=>c.tag),['gs:1:L','ge:1:L','mcf:1','fee:1','px:1']);
  assert.equal(calls[1].to,C.CHAIN.sepolia.store);
  assert.equal(calls[1].data,'0xbd02d0f5cdbfb60253268fea614c2a976dc3a7a6e38a29007ba296e03d5538b5a21029fc');
  assert.equal(calls[4].to,C.CHAIN.sepolia.oracle);
  assert.deepEqual(C.chainCalls(A,open,{'1':{mcf:.005,fee:.0005}},tokenOf,C.CHAIN.sepolia).map(c=>c.tag),['gs:1:L','ge:1:L','px:1']);   // config is cached
  const w=v=>BigInt(v).toString(16).padStart(64,'0');
  const out=C.readChain(calls,['0x'+w(1796298460),'0x'+w(1796299360),'0x'+w(5n*10n**27n),'0x'+w(5n*10n**26n),'0x'+w(1796384454)+w(51086500000000000n)+w(51086500000000000n)]);
  assert.deepEqual(out.grace,{'1:L':{start:1796298460,end:1796299360}});
  assert.deepEqual(out.cfg,{'1':{mcf:0.005,fee:0.0005}});
  assert.deepEqual(out.px,{'1':{min:'51086500000000000',max:'51086500000000000',ts:1796384454}});
  assert.deepEqual(C.readChain(calls,[null,null,null,null,null]),{grace:{},cfg:{},px:{}});   // failed calls are skipped, not zeroed
});
test('fmtAge',()=>{assert.equal(C.fmtAge(42),'42s');assert.equal(C.fmtAge(250),'4m');assert.equal(C.fmtAge(7300),'2h');});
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
  const a={marketIndex:'1',isLong:true,updatedAt:5000,graceEnd:5900},b={marketIndex:'2',isLong:false,updatedAt:4000,graceEnd:4900},c={marketIndex:'5',isLong:true,updatedAt:3000,graceEnd:910};   // c was topped up at 3000 but its window ended at 910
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
