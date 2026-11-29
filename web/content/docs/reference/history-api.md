---
title: Public history API
section: reference
order: 7
audience: integrators
description: imdUSD's public history API: raw Ethereum event logs of its contracts since launch, as JSON. The two routes, every parameter and limit, and when to trust it.
sources:
  - web/worker/history-api.js
  - web/worker/discovery.js
  - web/public-logs.json
  - web/wrangler.jsonc
---

# Public history API

`https://imdusd.com/api/v1` serves the raw on-chain event logs of imdUSD's public contracts on Ethereum mainnet,
from block 26165887, shortly before the vault's deployment, onward, as JSON. It is read-only, needs no key and answers any origin
(CORS is open). Each log has the same shape as an `eth_getLogs` result, so you can check any of them against the chain
by its transaction hash.

It is an index, not the source of truth. The chain is. Use it to avoid scanning months of blocks yourself, and read
`through` and `unverified` on every answer before you rely on it.

The machine-readable description is at [imdusd.com/api/openapi.json](https://imdusd.com/api/openapi.json) (OpenAPI
3.1), listed in the API catalog at [imdusd.com/.well-known/api-catalog](https://imdusd.com/.well-known/api-catalog).

## GET /api/v1/meta

The index's state, the contracts it covers and its limits. It takes no parameters.

```
curl https://imdusd.com/api/v1/meta
```

| Field | Meaning |
|---|---|
| `chainId` | `1`, Ethereum mainnet |
| `launchId` | The deployment the index belongs to |
| `through` | The last block indexed. Blocks are written 12 below the chain head (`finality`) |
| `unverified` | `true` while a reconciliation has found a mismatch that is not yet cleared. Do not trust the index while it is set |
| `unverifiedWindows` | The block ranges in question, when `unverified` is set |
| `floor` | The first block the index holds |
| `updatedAt`, `verifiedAt` | When the index last advanced and when it was last checked against the chain |
| `addresses` | The indexed contracts by name: the vault, the price, spot and network-health feeds, the imdUSD token, the parameters contract, the Treasury, the work oracle, and Uniswap v4's PoolManager and PositionManager |
| `pegPool` | The imdUSD peg pool's id, first block and the event topics the index keeps for it |
| `limits` | `maxSpan` (50,000 blocks), `maxRows` (10,000 logs) and `maxAddresses` (10) |

## GET /api/v1/logs

Logs from indexed contracts in a block range, in block and log order.

```
curl "https://imdusd.com/api/v1/logs?address=0x070e0603737242b01abc1d223f7c92d63e86ec97&fromBlock=26486000&toBlock=26486500"
```

| Parameter | Required | Value |
|---|---|---|
| `address` | Yes | 1 to 10 addresses from `meta.addresses`, comma separated. Any other address is refused |
| `fromBlock`, `toBlock` | Yes | Block numbers, decimal or `0x` hex. At most 50,000 blocks inclusive |
| `topic0` | No | 1 to 4 event signatures (32-byte hex), comma separated |
| `topic1` | No | 1 to 4 values of the first indexed argument (32-byte hex), comma separated |
| `after` | No | `<block>:<logIndex>`, to continue a long answer. The `next` field gives it to you |

The answer carries `chainId`, `launchId`, `through` and `unverified` as above, plus:

- `fromBlock` and `toBlock`: the range answered. `toBlock` is cut at `through`, so a range past the indexed head
  comes back shorter than asked. Compare it with what you asked for.
- `complete`: `false` when more than 10,000 logs matched. Request `next`, a ready-made path, for the rest.
- `logs`: each with `address`, `blockNumber`, `blockHash`, `blockTimestamp`, `transactionHash`, `transactionIndex`,
  `logIndex`, `topics`, `data` and `removed` (always `false`). Numbers are `0x` hex, as in `eth_getLogs`.

## Errors and limits

| Status | When |
|---|---|
| `400` | A missing, malformed or repeated parameter, an unknown parameter, an address outside the index, or a range over 50,000 blocks. The body's `error` says which |
| `404` | Any other path under `/api/v1` |
| `429` | Too many requests from one visitor that missed the cache: retry after a minute |
| `503` | The index could not be read |

Answers are cached. A range wholly below `through`, read while the index is verified, is kept for a day; anything
reaching `through` is kept for a minute. Only requests that miss the cache count against the per-visitor rate limit.

## When to trust it

- **Check `unverified`.** It is the index's own alarm. While it is `true`, read the chain directly for the ranges in
  `unverifiedWindows`.
- **Check `through`.** The index trails the chain by at least 12 blocks and by however long its last update took.
  For anything recent, read the chain.
- **Spot-check against the chain.** Any log can be confirmed with `eth_getTransactionReceipt` on its
  `transactionHash`. The [stats page](https://imdusd.com/stats/) reads this index and falls back to the chain when it
  is unverified or failing.

For reading the contracts' current state rather than their history, see [Reading state](reading-state.md). Event
names and their arguments are in [Events and errors](events-and-errors.md).
