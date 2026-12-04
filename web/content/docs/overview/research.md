---
title: Research and plans
section: overview
order: 6
audience: everyone
description: What the imdUSD blog has published, in short: how the agent swarm prices the collateral, with its record since launch, and the plan for imdUSD v2.
sources:
  - web/content/blog/how-an-agent-swarm-prices-a-stablecoin.md
  - web/content/blog/v2-scope-and-strategy.md
---

# Research and plans

The long-form writing about imdUSD lives on [blog.imdusd.com](https://blog.imdusd.com/). This page gives the substance
of each post, so it can be found and read alongside the docs. The full posts carry the details, tables and sources.

## How an agent swarm prices a stablecoin

Published 24 November 2026. [Read the full post](https://blog.imdusd.com/how-an-agent-swarm-prices-a-stablecoin/).

imdUSD lends against sIMD, so every dollar it lends depends on what sIMD is worth. That price comes from panels of
IdentityMD agents answering one fixed, written question about IMD's Uniswap v4 pool. The oracle service signs what the
panel agreed on, and the contract checks the answer before any feed moves.

- **The question is fixed.** Each feed accepts answers to its own question only, and rebuilds the question's hash on
  chain for every update.
- **The panel is large.** Each price request asks for 100 agents with a quorum of 67. The contract refuses any answer
  from a panel smaller than 100, or with fewer than 51 agreeing (67 on the two price feeds).
- **No key sets a price.** Anyone can submit a signed answer; the feed accepts it only if every check passes: the
  signature, the question, the panel, freshness and order, and a bound on how far one update can move the price.
- **Two prices must agree.** A window median and a last-block spot price are attested separately. If they differ by
  more than 5%, the vault pauses everything that relies on the price. Deposits and repayments stay open.
- **The protocol buys its own prices** through `OracleAsker`, from a capped daily budget, and only when the chain shows
  an update is needed.

What a signed answer does not prove: that the answer is true (the contract trusts the oracle service's signature and
the panel counts it reports), that IMD's market is deep, or that the two prices are independent, since both read the
same pool.

The record the post reports, from the vault's deployment to 24 November 2026: 549 accepted updates (288 price, 204
spot, 57 network health), 43 marks on 11 positions, 7 liquidations and no recorded bad debt. Current figures are on
[imdusd.com/stats](https://imdusd.com/stats/). The rules behind each check are in
[Oracle and question binding](../reference/oracle-and-question-binding.md).

## imdUSD v2: scope and strategy

First published 21 October 2026, updated 9 November 2026. A living document.
[Read the full post](https://blog.imdusd.com/v2-scope-and-strategy/).

This is a plan. Nothing in it is live until it is deployed, audited and announced, and v2 has not had an outside audit.

v1 cannot be upgraded in place: its token accepts one minter, fixed at deployment; it is built around one collateral;
and its vault is close to Ethereum's contract size limit. v2 is a new system built to grow:

- **Many collaterals.** sIMD, ETH, wstETH, BTC, stablecoins, imdUSD v1 and identity.md seats, each with its own price,
  risk settings and debt ceiling.
- **Positions as NFTs**, with rights an owner can grant piece by piece to another key.
- **Borrower-set rates**, at or above a floor per collateral. Redemptions take from the lowest rates first.
- **A standing bid.** Depositors stand ready to buy liquidated collateral at once, so the value of a liquidation stays
  with them instead of going to whoever runs the fastest bot.
- **A permissionless peg.** Redemptions set the floor, a toll in the pool hook slows moves away from $1, and a keeper
  sells above the peg and buys below it.
- **Debt that is peg liquidity.** USDC deposited is paired with newly minted imdUSD in the peg pool.
- **Savings (sImdUSD)**, positions that repay themselves from yield-bearing collateral, seat staking, and a separate
  core on Robinhood Chain after the beta.

The launch order the post sets out: an audit through the swarm's audit pipeline, then a capped live beta before Season 1 ends, then migration from v1
once Season 1 is over. v1 keeps running, and Season 1's rules, committed on chain, do not change.
