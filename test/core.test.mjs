// Run: node --test
// Loads the pure logic between "// <core>" and "// </core>" in index.html.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const src=html.match(/\/\/ <core>([\s\S]*?)\/\/ <\/core>/)?.[1];
assert.ok(src,'index.html must contain a // <core> … // </core> block');
const C=new Function(src+';return {WINDOW,CHAIN_ID,fmt,fmtUp,fmtAge,pct,money,validAddress,keccak,kwords,kstr,sel,word,posKey,storeKey,readMarkets,discoveryCalls,emitterCall,readAddress,listCall,readKeys,FIELDS,positionCalls,readPositions,MULTICALL,mcEncode,mcDecode,decodeEventData,classifyLogs,netPnl,readTickers,candlesUrl,wasRescued,metrics,phaseOf,flashKind,pickHero,clockOffset};')();
const FX=JSON.parse(readFileSync(new URL('./fixtures.json',import.meta.url),'utf8'));   // real logs from Base Sepolia
const w=v=>BigInt(v).toString(16).padStart(64,'0');

// Real position from Base Sepolia: NEAR long, $100 at 50x, liquidated by FX100 904s after open at 3.27182.
const NEAR={marketIndex:'12',isLong:true,sizeInUsd:'100000000000000000000000000000000',sizeInTokens:'30268568292830000000',collateralAmount:'1999975'};
const px=p=>({min:String(p),max:String(p)});
const CFG={mcf:0.01,fee:0.00075};   // NEAR market config read from FX100's DataStore

test('formatting',()=>{
  assert.equal(C.fmt(900),'15:00');assert.equal(C.fmt(59.2),'01:00');assert.equal(C.fmt(-5),'00:00');
  assert.equal(C.fmtUp(192),'+03:12');assert.equal(C.fmtUp(3725),'+1:02:05');
  assert.equal(C.fmtAge(42),'42s');assert.equal(C.fmtAge(250),'4m');assert.equal(C.fmtAge(7300),'2h');
  assert.equal(C.pct(25),'+25.0%');assert.equal(C.pct(-52.24),'−52.2%');assert.equal(C.pct(1284),'+1284%');
});
test('validAddress rejects anything that is not a 20-byte hex address',()=>{
  assert.equal(C.validAddress('0xf06e1f66aadae1d82d7b0c6243b1db26f45722a7'),true);
  assert.equal(C.validAddress('0x123'),false);assert.equal(C.validAddress('0xf06e"}){id}#'),false);assert.equal(C.validAddress(''),false);
});
test('keccak256 and FX100 storage keys match values verified on-chain',()=>{
  assert.equal(C.keccak(new Uint8Array()),'0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
  assert.equal(C.sel('transfer(address,uint256)'),'0xa9059cbb');assert.equal(C.sel('getUint(bytes32)'),'0xbd02d0f5');
  const pk=C.posKey('0x5ef354bbad743aefa1c4c82e34b9d49047d3eb72','1',true);
  assert.equal(pk,'0x84427feb93e4a9166036b8251858b17e83aa5a6b384938cf0bb8ef39d60b8559');
  assert.equal(C.storeKey(pk,'GRACE_END'),'0xcdbfb60253268fea614c2a976dc3a7a6e38a29007ba296e03d5538b5a21029fc');
  assert.equal(C.kwords(C.kstr('MIN_COLLATERAL_FACTOR_FOR_LIQUIDATION'),12),'0x9d0085d4e84f23c86df235b375867dd8fb9fd728111f3282296f3c5e4deb5b39');
});
test('readMarkets: an FX100 site lists its own markets and vault (beta numbers AAVE as 12, testnet as 21)',()=>{
  const beta={chainId:84532,markets:[{marketIndex:'12',vault:'0x127096Fe415aDd5c3e93db79B931fe8DC15934E1',indexTokenSymbol:'AAVE',indexToken:'0x0C5FC381BEF1d70707d271de4fF1a6613EAbf458'},{marketIndex:'2',vault:'0x127096Fe415aDd5c3e93db79B931fe8DC15934E1',indexTokenSymbol:'ETH',indexToken:'0x4200000000000000000000000000000000000006'}]};
  const m=C.readMarkets(beta);
  assert.equal(m.vault,'0x127096fe415add5c3e93db79b931fe8dc15934e1');
  assert.deepEqual(m.markets['12'],{sym:'AAVE',token:'0x0c5fc381bef1d70707d271de4ff1a6613eabf458'});
  assert.equal(C.readMarkets({chainId:8453,markets:[]}),null);assert.equal(C.readMarkets(null),null);assert.equal(C.readMarkets({error:'x'}),null);
});
test('discovery calls and address decoding',()=>{
  const d=C.discoveryCalls('0x127096fe415add5c3e93db79b931fe8dc15934e1');
  assert.deepEqual(d.map(c=>c.data),[C.sel('dataStore()'),C.sel('oracle()')]);
  assert.equal(C.emitterCall('0x5b2fcc3ddb6762472dc3360c37b14905eadd455b').data,C.sel('eventEmitter()'));
  assert.equal(C.readAddress('0x0000000000000000000000003c7ba9f3c8c4181b9672559f4f66ec45845be63c'),'0x3c7ba9f3c8c4181b9672559f4f66ec45845be63c');
  assert.equal(C.readAddress('0x'+'0'.repeat(64)),null);assert.equal(C.readAddress(undefined),null);assert.equal(C.readAddress('0x'),null);
});
test('listCall / readKeys: the account position list; a failed read is "unknown", never "no positions"',()=>{
  const A='0x27facba9b912f4886734ccb4a6baf61caa612165',S='0x3c7ba9f3c8c4181b9672559f4f66ec45845be63c';
  const c=C.listCall(S,A);
  assert.equal(c.to,S);assert.equal(c.data,C.sel('getBytes32ValuesAt(bytes32,uint256,uint256)')+C.kwords(C.kstr('ACCOUNT_POSITION_LIST'),A).slice(2)+w(0)+w(50));
  const k1='ef'.repeat(32),k2='ab'.repeat(32);
  assert.deepEqual(C.readKeys('0x'+w(32)+w(2)+k1+k2),['0x'+k1,'0x'+k2]);
  assert.deepEqual(C.readKeys('0x'+w(32)+w(0)),[]);
  assert.equal(C.readKeys(undefined),null);assert.equal(C.readKeys('0x'),null);assert.equal(C.readKeys('0x'+w(32)+w(2)+k1),null);
});
test('positionCalls / readPositions: fields, grace window, config, last oracle print; partial reads are not trusted',()=>{
  const S='0x3c7ba9f3c8c4181b9672559f4f66ec45845be63c',O='0x5b2fcc3ddb6762472dc3360c37b14905eadd455b';
  const k1='0x'+'ef'.repeat(32),k2='0x'+'ab'.repeat(32),k3='0x'+'cd'.repeat(32);
  const markets={'2':{sym:'ETH',token:'0x4200000000000000000000000000000000000006'}};
  const calls=C.positionCalls(S,O,[k1,k2,k3],{[k1]:'2'},{},markets);
  assert.equal(calls.length,3*9+3);
  assert.deepEqual(calls.slice(27).map(c=>c.tag),['mcf:2','fee:2','px:2']);
  assert.equal(calls[27].to,S);assert.equal(calls[29].to,O);
  assert.equal(calls.find(c=>c.tag==='u:0:GRACE_END').data,C.sel('getUint(bytes32)')+C.storeKey(k1,'GRACE_END').slice(2));
  assert.equal(C.positionCalls(S,O,[k1],{[k1]:'2'},{'2':CFG},markets).length,9+1);            // config cached, price still read
  const val={MARKET_INDEX:2,SIZE_IN_USD:10n**33n,SIZE_IN_TOKENS:6n*10n**17n,COLLATERAL_AMOUNT:133511348,INCREASED_AT_TIME:1796355394,DECREASED_AT_TIME:1796355999,GRACE_START:1796355394,GRACE_END:1796356294};
  const res=calls.map(c=>{const [kind,i,f]=c.tag.split(':');
    if(kind==='u')return i==='1'&&f==='GRACE_END'?undefined:'0x'+w(i==='2'&&f==='SIZE_IN_USD'?0:val[f]);   // k2: one field rate-limited, k3: closed (size 0)
    if(kind==='b')return '0x'+w(1);
    if(kind==='mcf')return '0x'+w(5n*10n**27n);if(kind==='fee')return '0x'+w(5n*10n**26n);
    return '0x'+w(1796385471)+w(1566480000000000n)+w(1566490000000000n);});
  const out=C.readPositions([k1,k2,k3],calls,res);
  assert.deepEqual(out.positions,[{pkey:k1,marketIndex:'2',isLong:true,sizeInUsd:String(10n**33n),sizeInTokens:String(6n*10n**17n),collateralAmount:'133511348',graceStart:1796355394,graceEnd:1796356294,updatedAt:1796355999}]);
  assert.deepEqual(out.missing,[k2]);
  assert.deepEqual(out.cfg,{'2':{mcf:0.005,fee:0.0005}});
  assert.deepEqual(out.px,{'2':{min:'1566480000000000',max:'1566490000000000',ts:1796385471}});
  const none=C.readPositions([k1],calls.slice(0,9),Array(9).fill(undefined));
  assert.deepEqual(none.positions,[]);assert.deepEqual(none.missing,[k1]);
});
test('multicall: every read of a poll rides in ONE eth_call (the public RPC allows 25 calls/s)',()=>{
  const m=FX.multicall;                                                    // recorded from Base Sepolia: list read, a reverting call, a uint read
  assert.equal(C.MULTICALL,'0xca11bde05977b3631167028862be2a173976ca11');
  assert.equal(C.mcEncode(m.calls),m.encoded);assert.ok(m.encoded.startsWith('0x82ad56cb'));
  const out=C.mcDecode(m.response,3);
  assert.equal(out[1],undefined);                                           // a reverted sub-call is 'no answer', not a value
  assert.equal(out[0],m.decoded[0]);assert.equal(out[2],'0x'+'0'.repeat(64));
  assert.equal(C.readKeys(out[0]).length,3);
  assert.equal(C.mcDecode(m.response,4),null);assert.equal(C.mcDecode(undefined,3),null);assert.equal(C.mcDecode('0x',3),null);
});
test('decodeEventData reads real FX100 logs from both deployments',()=>{
  const d=C.decodeEventData(FX.testnetLiq.find(l=>l.name==='PositionDecrease').data);
  assert.equal(d.name,'PositionDecrease');
  assert.equal(d.items.account,'0x3a608dc6bc12a1176f0039fdb3ae993505ca4d5d');
  assert.equal(d.items.marketIndex,9n);assert.equal(d.items.isLong,false);assert.equal(d.items.orderType,5n);assert.equal(d.items.sizeInUsd,0n);
  assert.equal(d.items.basePnlUsd,-1951094855841894676849879189795n);
  const b=C.decodeEventData(FX.betaClose.find(l=>l.name==='PositionDecrease').data);
  assert.equal(b.items.account,'0x27facba9b912f4886734ccb4a6baf61caa612165');assert.equal(b.items.marketIndex,8n);assert.equal(b.items.collateralDeltaAmount,5999996n);
  assert.throws(()=>C.decodeEventData('0x1234'));
});
test('classifyLogs + netPnl: a real liquidation, matching what FX100 reported (-2.0668 net)',()=>{
  const logs=FX.testnetLiq,seen=new Set();
  const ev=C.classifyLogs(logs,seen);
  assert.equal(ev.length,1);
  assert.equal(ev[0].kind,'liquidated');assert.equal(ev[0].marketIndex,'9');assert.equal(ev[0].isLong,false);
  assert.ok(Math.abs(ev[0].basePnl+1.951095)<1e-5);assert.ok(Math.abs(ev[0].collateral-3.03026)<1e-9);
  const fee=C.decodeEventData(logs.find(l=>l.name==='PositionFeesCollected').data).items;
  assert.equal(fee.orderKey,ev[0].orderKey);
  const exp=Number(BigInt(FX.testnetLiqExpected.pnlUsd)/10n**18n)/1e12;
  assert.ok(Math.abs(C.netPnl(ev[0].basePnl,fee)-exp)<0.001,C.netPnl(ev[0].basePnl,fee)+' vs '+exp);
  assert.equal(C.netPnl(-1.5,null),-1.5);
  assert.deepEqual(C.classifyLogs(logs,seen),[]);                                             // never announced twice
  assert.deepEqual(C.classifyLogs([{transactionHash:'0x1',logIndex:'0x0',data:'0xdead'}],new Set()),[]);   // junk is ignored
  assert.deepEqual(C.classifyLogs(undefined,new Set()),[]);
});
test('readTickers: FX100 price API -> raw oracle units per symbol, with the time of the price',()=>{
  const T='0x0AE32036a370256477ca2D8cD7546299194e5555';
  const m=C.readTickers([{tokenAddress:T,tokenSymbol:'NEAR',minPrice:'3.270040454097843',maxPrice:'3.27156192007483',updatedAt:1796386369000},{tokenAddress:T,tokenSymbol:'BAD',minPrice:'0',maxPrice:'x',updatedAt:1},{tokenSymbol:'NOADDR',minPrice:'1',maxPrice:'1',updatedAt:1}]);
  assert.deepEqual(m,{[T.toLowerCase()]:{min:'3270040454098',max:'3271561920075',ts:1796386369,sym:'NEAR'}});   // keyed by token: markets say WBTC, tickers say BTC
  assert.deepEqual(C.readTickers({error:'x'}),{});
});
test('candlesUrl + wasRescued: FX100 candles since the window started crossed the liquidation price',()=>{
  assert.equal(C.candlesUrl('https://beta.fx100.club/api','NEAR',1796380140,1796381040),'https://beta.fx100.club/api/prices/candles?chainId=84532&tokenSymbol=NEAR&period=1m&limit=5&from=1796380140&to=1796381040');
  const t=1796380140,c=(i,h,l)=>[t+i*60,3.30,h,l,3.30],liq=3.2732;
  assert.equal(C.wasRescued(true,liq,[c(2,3.31,3.29),c(1,3.30,3.271),c(0,3.31,3.30)],t,t+900),true);
  assert.equal(C.wasRescued(true,liq,[c(1,3.30,3.275),c(0,3.31,3.30)],t,t+900),false);
  assert.equal(C.wasRescued(true,liq,[c(0,3.31,3.30),c(-1,3.31,3.10)],t,t+900),false);
  assert.equal(C.wasRescued(true,liq,[c(16,3.31,3.10)],t,t+900),false);
  assert.equal(C.wasRescued(false,3.34,[c(0,3.345,3.30)],t,t+900),true);
  assert.equal(C.wasRescued(true,null,[c(0,3.31,3.0)],t,t+900),false);assert.equal(C.wasRescued(true,liq,undefined,t,t+900),false);
});
test('metrics reproduces the on-chain PnL of a real liquidation and FX100\'s liquidation rule',()=>{
  const real=C.metrics(NEAR,px('3271820588098'),CFG);
  assert.ok(Math.abs(real.pnl+0.9667)<0.001);assert.ok(Math.abs(real.entry-3.303757)<0.0001);
  assert.ok(Math.abs(real.remaining-(1.999975-0.96668-0.075))<0.001);assert.equal(real.under,true);
  const at=C.metrics(NEAR,px('3303757185766'),CFG);
  assert.equal(at.under,false);assert.ok(Math.abs(at.liq-at.entry*(100-1.999975+0.075+1)/100)<1e-9);
  assert.equal(C.metrics(NEAR,px(Math.round(at.liq*1.0005*1e12)),CFG).under,false);
  const short=C.metrics({...NEAR,isLong:false},{min:'1',max:'3271820588098'},CFG);
  assert.ok(Math.abs(short.pnl-0.9667)<0.001);assert.ok(short.liq>short.entry);
  const noCfg=C.metrics(NEAR,px('3271820588098'),undefined);
  assert.equal(noCfg.under,false);assert.equal(noCfg.liq,null);
  assert.equal(C.metrics(NEAR,undefined,CFG),null);assert.equal(C.metrics({...NEAR,sizeInUsd:'0',sizeInTokens:'0'},px('1'),CFG),null);
});
test('live FX100 price turns a stale "protected" into "rescue" (the NEAR bug)',()=>{
  assert.equal(C.phaseOf(600,C.metrics(NEAR,px('3303757185766'),CFG),false),'protected');
  const live=C.metrics(NEAR,C.readTickers([{tokenAddress:'0x0ae32036a370256477ca2d8cd7546299194e5555',tokenSymbol:'NEAR',minPrice:'3.2640',maxPrice:'3.2655',updatedAt:1e12}])['0x0ae32036a370256477ca2d8cd7546299194e5555'],CFG);
  assert.equal(C.phaseOf(600,live,false),'rescue');
});
test('phaseOf covers every situation',()=>{
  const ok={under:false,pnl:-1},bad={under:true,pnl:-5},green={under:false,pnl:3};
  assert.equal(C.phaseOf(600,ok,false),'protected');assert.equal(C.phaseOf(600,null,false),'protected');
  assert.equal(C.phaseOf(600,bad,false),'rescue');assert.equal(C.phaseOf(600,ok,true),'rescued');
  assert.equal(C.phaseOf(600,green,true),'profit');assert.equal(C.phaseOf(600,green,false),'protected');
  assert.equal(C.phaseOf(0,ok,false),'standard');assert.equal(C.phaseOf(-30,ok,true),'standard');assert.equal(C.phaseOf(-1,bad,true),'imminent');
});
test('pickHero: latest, soonest expiry (real on-chain window), pin, market — across deployments',()=>{
  const a={key:'t:1:L',sym:'BTC',updatedAt:5000,graceEnd:5900},b={key:'b:2:S',sym:'ETH',updatedAt:4000,graceEnd:4900},c={key:'b:1:L',sym:'BTC',updatedAt:3000,graceEnd:910};
  assert.equal(C.pickHero([b,a,c],'latest'),a);assert.equal(C.pickHero([],'latest'),null);
  assert.equal(C.pickHero([a,b,c],'soonest',null,4100),b);
  assert.equal(C.pickHero([a,b,c],'pin2'),b);assert.equal(C.pickHero([a,b,c],'pin9'),null);
  assert.equal(C.pickHero([a,b,c],'latest','eth'),b);assert.equal(C.pickHero([a,b,c],'latest','ZZZ'),null);
  assert.equal(C.pickHero([c,a],'latest','BTC'),a);                                            // same market on two deployments stays two positions
});
test('clockOffset: trusts the local clock unless it is clearly wrong',()=>{
  assert.equal(C.clockOffset(-3),0);assert.equal(C.clockOffset(40),40);assert.equal(C.clockOffset(-120),-118);assert.equal(C.clockOffset(null),0);
});

test('flashKind: a close after a rescue is celebrated, in profit most of all',()=>{
  assert.equal(C.flashKind('liquidated',-50,true),'liquidated');
  assert.equal(C.flashKind('closed',12,true),'comeback');
  assert.equal(C.flashKind('closed',-0.5,true),'survived');assert.equal(C.flashKind('closed',0,true),'survived');
  assert.equal(C.flashKind('closed',12,false),'win');assert.equal(C.flashKind('closed',-3,false),'closed');
});
