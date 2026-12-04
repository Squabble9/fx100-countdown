# Multi-deployment FX100 countdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The overlay shows a wallet's FX100 positions from every FX100 deployment (testnet and beta today) with no configuration.

**Architecture:** Each FX100 site is discovered at runtime (`/api/markets` → vault → data store, oracle → event emitter). All position data, windows, config and close events are read from the chain per deployment; prices from that site's API. The subgraph is removed.

**Tech Stack:** single `index.html` (vanilla JS, pure logic between `// <core>` markers), `node --test` in `test/core.test.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-04-multi-deployment-design.md`

## Global Constraints
- FX100 data only: FX100 site API + Base Sepolia RPC (`https://sepolia.base.org`, chainId 84532). No third-party prices.
- No hard-coded contract addresses, market numbers or subgraph URL.
- `eth_getLogs` range ≤ 200 blocks; one JSON-RPC batch per deployment per poll.
- Default sites: `https://testnet.fx100.club/api`, `https://beta.fx100.club/api`; override `?apps=host1,host2`.

## Review Focus
1. One site down or failing discovery → the other deployment still shows; the failed one is retried.
2. Both sites resolve to the same data store (after promotion) → one deployment, no duplicate positions.
3. Same market + side open on both deployments → two distinct positions (keys include the deployment).
4. RPC batch partially fails (rate limit) → missing answers are skipped, never read as zero / "no positions".
5. Overlay opened long after a close → old events are not announced; an event from the last ~15 s is.

---

### Task 1: Core — discovery, on-chain position reads, event decoding
**Files:** Modify `index.html` (core block); Test `test/core.test.mjs`, fixtures `test/fixtures.json` (real logs).

**Interfaces (produces):**
- `readMarkets(json) -> {chainId, vault, markets:{[marketIndex]:{sym, token}}}` or `null`
- `discoveryCalls(vault)`, `emitterCall(oracle)` → `{to,data}`; `readAddress(hex) -> '0x…'|null`
- `listCall(store, account) -> {to,data}`; `readKeys(hex) -> string[]`
- `positionCalls(store, oracle, keys, cfgHave, markets) -> [{tag,to,data}]`; `readPositions(calls, results, markets) -> {positions, cfg, px}` where a position is `{key, marketIndex, isLong, sizeInUsd, sizeInTokens, collateralAmount, graceStart, graceEnd, updatedAt, leverage}` and incomplete reads are dropped
- `decodeEventData(hex) -> {name, items:{[key]: bigint|boolean|string}}`
- `classifyLogs(logs, openKeys, seen, collOf) -> [{id, kind:'liquidated'|'closed'|'partial', key, marketIndex, isLong, basePnl, tx}]`
- `netPnl(decreaseItems, feeItems) -> number` (base − position fee − funding fee, in USD)
- removed: `buildQuery`, `chainCalls`, `readChain`, hard-coded `MARKETS`, `CHAIN.*.store/oracle`

- [ ] Tests (fail first): `readMarkets` on a real `/api/markets` sample; `listCall` data equals the value verified on-chain; `readPositions` round-trip incl. a dropped partial read (Review Focus 4); `decodeEventData` on the real beta close and real testnet liquidation logs (orderType 5, basePnl −1.9511, account topic); `netPnl` = −2.0668 for the liquidation fixture; `classifyLogs` kinds + dedupe.
- [ ] Implement; `node --test` passes.

### Task 2: Runtime — poll every deployment, merge, render
**Files:** Modify `index.html` (runtime).
- [ ] `state.deps[]`, one per site; `discover(dep)` with retry; merge by store address (Review Focus 1, 2).
- [ ] `pollDep(dep)`: batch = latest block + key list + position fields + logs since `dep.lastBlock` (first poll: head−8); tickers from `dep.api`.
- [ ] Position keys become `dep.id + ':' + market + ':' + L|S` everywhere (rescued memory, flash, strip) (Review Focus 3); symbols come from the deployment's markets.
- [ ] Close events: on a `PositionDecrease` log fetch the receipt once for `PositionFeesCollected`, flash with net % of margin.
- [ ] Clock offset from block timestamps; LIVE pill reflects the freshest successful poll.
- [ ] Demo mode keeps working.

### Task 3: Verify
- [ ] Browser e2e on a live testnet account and a live beta account; scripted: one site down; both sites same store; close + liquidation logs (Review Focus 1, 2, 5).
- [ ] Commit, merge, push, confirm the live page.
