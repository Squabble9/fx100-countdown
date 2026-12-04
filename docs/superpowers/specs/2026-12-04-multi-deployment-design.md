# FX100 countdown: work on any FX100 deployment

## Intent
The streamer must not have to know which contracts their position lives on. Today "beta" (beta.fx100.club) and "testnet"
(testnet.fx100.club) are two separate deployments on Base Sepolia; beta may be promoted to the testnet URL before the
overlay is used. The overlay must show the wallet's positions wherever they are.

## Goals / non-goals
- Goal: zero configuration beyond `?address=`; positions from every known FX100 site are shown together.
- Goal: no hard-coded contract addresses, market numbers or subgraph.
- Non-goal: mainnet (chainId 8453 has no markets yet); other chains.
- Anti-goal: any data that is not FX100's own (see the Hyperliquid revert).

## Approaches
1. **Discover each deployment from its FX100 site and read the chain (chosen).** `GET <site>/api/markets` gives market
   numbers, symbols, tokens and the vault; `vault.dataStore()`, `vault.oracle()`, `oracle.eventEmitter()` give the rest.
   Verified on both deployments. Sites resolving to the same data store are merged.
2. Keep the subgraph and add a table of deployments. Needs a beta subgraph URL nobody has, and breaks at promotion.
3. A `?app=beta` switch. Rejected by the user: they do not want to choose.

## Design
- Sites: `testnet.fx100.club`, `beta.fx100.club` (override: `?apps=a,b`). A site that fails discovery is skipped and retried.
- Per deployment, one JSON-RPC batch per poll: latest block (clock), the account's position keys
  (`ACCOUNT_POSITION_LIST`), each position's fields incl. `GRACE_START/GRACE_END`, market liquidation config, last
  oracle print, and EventEmitter logs for the account since the last poll.
- Prices and candles: that deployment's own `/api/prices/*`.
- Closes / liquidations: `PositionDecrease` logs (order type 5 = liquidation, remaining size 0 = full close).
- The subgraph is no longer used.

## Left to the builder
Batch sizes, retry timing, how the event payload is decoded.
