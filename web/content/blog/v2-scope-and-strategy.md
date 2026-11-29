---
title: "imdUSD v2: Scope and Strategy"
date: 2026-10-21
updated: 2026-11-29
summary: "Where imdUSD goes next: a dollar backed only by blue chips, a 1:1 stable module, isolated markets for everything riskier, fixed loans with no liquidation, and one dollar across Ethereum, Robinhood Chain and Base. A living document, updated as the build moves."
description: "imdUSD v2: a blue-chip core, a 1:1 stable module, isolated spokes for sIMD, seats and stocks, fixed loans and three chains from day one."
author: imdUSD
living: true
---

*A living document. It describes where we intend to take the protocol and is updated as the work moves; the
changelog at the end lists every change. Nothing here is live until it is deployed, audited and announced.*

## The short version

imdUSD v1 proved the idea: a dollar borrowed against staked IMD and priced by the swarm, running on Ethereum
mainnet since 11 October 2026. v2 is the version built to grow, and in November we changed its shape:

- **The dollar is backed by blue chips only.** The core that issues imdUSD accepts ETH, staked ether, BTC and
  earning stablecoins, priced by Chainlink. Nothing exotic sits in the dollar's own ledger.
- **A 1:1 stable module.** Swap USDC, USDS or USDG for imdUSD at $1 and back, with a small fee each way. It is the
  first thing that holds the peg, before any other mechanism is needed.
- **Everything riskier lives in its own capped market.** sIMD and identity.md seats, stock tokens and fixed loans each
  get a spoke with its own cap. A loss in one stays there.
- **Fixed loans.** Borrow a fixed amount against sIMD for 14 days with no price feed and no liquidation.
- **Stock tokens on Robinhood Chain, priced around the clock on weekdays,** with a guard against bad overnight prints.
- **Three chains from day one.** Ethereum, Robinhood Chain and Base, one dollar moving between them over our own bridge.

The day-1 build is complete and tested on our side. It has not had an outside audit yet, and there is no launch date:
v2 opens when it is ready, with small limits that rise through a public timelock.

![The shape of v2: three minters, a blue-chip core, and spokes the hub caps one by one](figures/hub-and-spokes.svg)

## What changed in November, and why

Since the first version of this document, the v2 code has been through five public audit waves by the swarm's audit
panels, on a public snapshot of the code. They found real problems and we fixed them. They also showed a pattern:
most of the hard findings came from mechanisms that exist only to serve the riskiest collateral (the swarm-priced
sIMD stack, market depth sampling, stock market hours, the peg keeper's minting), all living inside the same ledger
that backs every dollar.

So we split the system in two:

- **A core that is only blue chips.** Chainlink prices, redemption, a standing bid for liquidations, savings. Less code,
  fewer moving parts, and it is the only thing a dollar's backing depends on.
- **Spokes for everything else,** each one minting through a governed hub under its own cap. A spoke can be paused,
  capped or wound down without touching the core.

We also stopped working to a date. v2 launches when the day-1 product is right, not on a calendar.

## Why a v2 at all

v1 cannot simply be upgraded, by design:

- **Its minter is permanent.** The v1 token accepts exactly one minter, fixed at deployment. No new contract can ever
  mint v1 imdUSD. That is a safety property, and it means growth needs a new system.
- **It is built around one collateral.** One collateral, one price feed, one liquidation penalty.
- **It is at its size limit.** The v1 vault is within a thousand bytes of Ethereum's contract size cap.

And v1 taught us where the hard parts are:

- **The peg needs buyers, not just rules.** When v1's price feeds lag the market, redeeming pays less than the pool and
  nobody redeems. v2 puts a hard 1:1 exit in front of redemption.
- **One collateral means one risk.** Every v1 loan moves with IMD.
- **Exotic collateral is where the risk concentrates.** v2 keeps it, and walls it off.

## Principles

1. **Permissionless at the edges.** Borrowing, repaying, redeeming, liquidating and using the stable module are open to
   anyone, with no keys and no operator.
2. **A fresh price or no new debt.** Borrowing and withdrawing need a fresh price, as in v1; repaying and depositing
   never wait.
3. **Isolation by default.** Anything that is not a blue chip gets its own capped market. The cap is the worst case.
4. **Everything governable, in public.** Every setting can change, through the governance Safe and a 48-hour timelock to
   loosen anything. Tightening is instant. The Safe cannot touch anyone's collateral.
5. **Borrowers set their own rates.** Governance sets only a floor per collateral.
6. **One Treasury.** Every product pays its fees into the same imdUSD Treasury. No new tokens, no emissions.
7. **Show the work.** Every contract verified, every parameter on chain, every raise behind a timelock.

## The core: blue chips only

Each collateral is its own type with its own Chainlink price, risk settings and debt ceiling, and every type on a chain
counts toward one chain-wide cap.

| Chain | Collateral in the core | Stable module |
|---|---|---|
| **Ethereum** | ETH, wstETH, cbBTC, WBTC, sUSDS, Steakhouse USDC | USDC, USDS |
| **Robinhood Chain** | ETH, staked USDG | USDG |
| **Base** | ETH, cbBTC, wstETH | USDC |

What carries over from the design you may have read here before:

- **Positions as NFTs.** A position has its own id; you can hold many, transfer them, and grant another key only the
  rights you choose.
- **Borrower-set rates.** Each borrower picks a rate at or above the floor. Redemptions take from the lowest rates first,
  so a higher rate buys protection. Every borrow pays a few days of interest up front, so nobody can sit at a low rate and
  jump only when a redemption comes.
- **A standing bid.** Depositors in the Backstop stand ready to buy liquidated blue-chip collateral at once, so the value
  of a liquidation stays with them instead of going to the fastest bot.
- **Savings: sImdUSD.** Deposit imdUSD and earn a share of what borrowers pay.
- **Positions that repay themselves.** Collateral that earns (staked ether, savings-vault stablecoins) has its yield
  credited against the debt, less a 10% protocol fee.

Gone from the core: the swarm-priced sIMD feeds, seats, stocks and every mechanism that only they needed. Those moved to
spokes, below.

## The minter hub

The token has exactly three minters, fixed when it is deployed: the core, the bridge and the **minter hub**. Every spoke
mints through the hub, and the hub holds the rules:

- **A cap per spoke** and a cap on everything exotic together. Adding a spoke or raising a cap takes 48 hours; lowering is
  instant.
- **Losses are reported, not hidden.** A spoke that realises a loss reports it to the hub in the same transaction.
- **A first-loss reserve.** Each spoke pays a share of its interest into a reserve at the hub, and that reserve covers a
  reported loss first.
- **A brake on the core.** If a loss is larger than the reserve, the rest is marked as unbacked, and new borrowing in the
  core stops once unbacked supply passes a set share. Repaying, depositing and liquidating never stop.

![Where a spoke's loss goes](figures/loss-path.svg)

## The peg: three layers

The peg is the most important part of v2. It now has three layers, each a backstop for the one before.

1. **The stable module, 1:1.** Bring USDC (USDS on Ethereum, USDG on Robinhood Chain) and receive imdUSD at $1 less at most
   0.1%. Hand in imdUSD and receive the stable back, less 0.1% to 0.5%: the exit fee rises smoothly as the reserve is used,
   so there is no cliff and no rush to be first. Minting stops if a stable's own price leaves $0.99-$1.01, so a depegged
   stable cannot be swapped in at par. Exits are never paused.
2. **The toll.** Our pool hook charges swaps that push the price away from $1: nothing extra inside $0.9975-$1.0025,
   rising to 1.5% at 1% off the peg, and 5% rising to 20% below $0.99. Swaps toward $1 pay nothing extra. The hook can
   no longer mint; it only charges.
3. **Redemption.** Anyone can hand in imdUSD and receive $1 of blue-chip collateral from the lowest-rate loans, less a
   fee from 0.5% that rises with use to at most 5%.

![The three layers, on a price scale](figures/peg-layers.svg)

The module's reserves sit in the stable itself, or in an approved savings vault for the same stable behind an idle
buffer for exits. Its caps are set from replays of v1's real depeg days: on that data, a module seeded with about $25,000
would have held a v1-sized depeg on its own.

## The spokes

### IMD house: sIMD and seats

Borrowing against sIMD, and against identity.md seats, keeps working as before: same code, same swarm-priced feeds, same
liquidation design, audited through five waves. The difference is where it lives. The IMD house is a second ledger that
mints only through the hub, under its own cap, with its own liquidation sleeve taking the first loss. It is not
redeemable: nobody can redeem imdUSD for sIMD or a seat.

A pledged seat sits in its own account and keeps earning: you keep running your worker and its rewards keep coming to
you.

### Stock tokens on Robinhood Chain

Stock tokens (index funds, large stocks, a T-bill fund) are lent against through Morpho markets on Robinhood Chain,
funded by the hub and open to outside lenders, with our own price oracle. A loss in one market stays in that market.

Stock prices need care outside market hours. Chainlink's feeds print around the clock on weekdays, but some overnight
prints are wrong for a few minutes. Our oracle:

- **In the regular session,** uses the feed.
- **Other weekday hours,** uses the lower of the last hour's highest answer and the last regular close. A real overnight
  fall is followed after an hour; a brief false dip is ignored; an overnight rise never adds borrowing power.
- **Weekends and holidays,** gives no price: no new borrowing and no liquidation until the market is back.
- **Never returns zero.** On any doubt it refuses to answer, rather than letting anyone take collateral for nothing.

Some tickers start on regular-session hours only. Weekend prices come only for tickers with a feed we can trust over a
weekend, and none qualifies yet.

![When a stock token has a price (New York time)](figures/stock-week.svg)

### Fixed loans

A loan with no price feed and no liquidation, for people who want to know exactly what happens:

- **Borrow a fixed amount per sIMD for 14 days.** The amount is set by governance, far below the market price.
- **Nothing can happen to your sIMD during the term.** No price move, no governance act and no other loan can touch it.
- **Repay any time** and take all of it back. Extend in the last three days before the end, for a new fee, at the
  price then in force.
- **If you do not repay** by the end and a day of grace, your sIMD is sold at a price that starts high and falls. It sells
  only until your debt is paid; the rest of your sIMD comes back to you, and you owe nothing more.
- **One fee, up front.** No interest that grows.

You get less than a normal sIMD loan, in exchange for certainty. The product is small by design: a daily limit, a limit
between two weekly reviews of the price, and a cap.

![A fixed loan, end to end](figures/fixed-loans.svg)

### Morpho markets for blue chips

The same Morpho lender code can supply imdUSD to blue-chip markets, to put the dollar where borrowers already are. On
Base it deploys with no markets, each one added later through the timelock; Ethereum follows after launch.

## Three chains, one dollar

imdUSD moves between chains over LayerZero through our own bridge: burned on one side, minted on the other. Every chain
connects to Ethereum only: each route we open is one more path a forged message could mint through, so we keep them few.
Between Base and Robinhood Chain the site routes through Across instead: imdUSD to USDC through Base's stable module,
Across to USDG, and USDG to imdUSD through Robinhood Chain's module.

![Three chains, one dollar](figures/three-chains.svg)

- **No owner and no guardian.** Routes, limits and security settings change only through the 48-hour timelock. The Safe
  can pause a route, hold a suspicious message or void a forged one at once, and cannot reopen anything without the
  timelock.
- **Three verifiers on every message.** LayerZero Labs, Twinstake and P2P must all sign.
- **A delay on large amounts.** On each route up to 2,500 imdUSD a day arrives at once; anything more is queued for 12 hours,
  claimable by anyone after that, so the Safe has time to stop a forged message.
- **Finality first.** A transfer from Base or Robinhood Chain to Ethereum waits until its batch is final on Ethereum,
  about 30 minutes. Transfers out of Ethereum take about 3 minutes.

Adding a chain later needs no change to any deployed contract: a new deployment there and one new route on Ethereum,
proposed through the timelock.

## What we removed, and why

| Removed | Why |
|---|---|
| Peg positions and the peg liquidity vault | The stable module gives hard depth at $1 directly |
| The peg keeper's mint right | Same; the hook now only charges |
| The Allocator | No protocol-run trading left to bound |
| The live-pool leg in redemption | The core is Chainlink-priced; the module now leads at $1 |
| The loop vault and the earning-token pool | They existed for sIMD; parked until there is demand |
| A second edge sleeve in the core | Its job moved into the IMD house |

## How it has been checked

- **Five public audit waves** by the swarm's audit panels, on a public snapshot of the code. Every finding was reproduced,
  turned into a property test and fixed, or recorded as an accepted known issue.
- **The day-1 pieces** (hub, stable module, IMD house, Morpho lender, stock oracle, fixed loans, three-chain tooling) were
  each built against a written list of properties and threats first, with property and invariant tests, mutation testing
  and forks of the live chains.
- **Over 1,500 contract tests,** plus about 280 for the keeper.
- **An internal audit pass** on the integrated day-1 code is running now.

Still to come: framed swarm audit panels on every new piece, and an outside audit of the core trust path is under
consideration. v2 opens only after that.

**What we accept.** sIMD in the IMD house is still priced by swarm-attested legs, so a wrong pair or a stolen attester key
can still move its price within the feed's caps. The difference from before: that risk is now bounded by the house's cap
and reserve, and it cannot reach the core.

## What we are exploring

None of these has a date.

- **Private balances.** imdUSD, sImdUSD and their shares are made to fit existing shielded pools (Railgun first). It needs
  a legal read first.
- **Liquid seats.** Deposit a seat with an operator who runs the worker, and hold a claim on its rewards.
- **Weekend stock prices,** once a weekend feed has a long enough record to trust.
- **Solana,** as a dollar you can hold and send there.

## One terminal

imdusd.com stays a single desk, rebuilt for v2: borrow in any market, use the stable module, bridge between chains, and
**move a v1 loan to v2 in one wallet batch** (repay v1, take out your sIMD, deposit it in v2 and borrow the same amount).
A second route for moving stablecoins between chains through Across is planned. The INFER Box will accept USDC as well
as imdUSD.

## How v2 launches

1. **Audit.** Swarm panels on every new piece, on top of our own review.
2. **Deploy on all three chains with every limit at zero.** Nothing can be borrowed yet.
3. **Seed the stable modules,** then open borrowing with small limits, and the bridge routes after them.
4. **Raise limits through the timelock** as reserves and depth grow.
5. **Open moving from v1.** We will announce when. Season 1 continues on v1 exactly under its published rules.

## Roadmap

| Area | Status |
|---|---|
| Blue-chip core on Ethereum, Robinhood Chain and Base | Built, tested; audited in five waves before the split |
| Minter hub | Built, tested |
| Stable module and fee-only toll | Built, tested |
| IMD house (sIMD and seats) | Built, from audited code |
| Morpho lender and stock oracle | Built, tested against live Morpho on Robinhood Chain |
| Fixed loans | Built, tested |
| Bridge, three chains | Built; audited in earlier waves, multi-route changes not yet |
| Deployment tooling for three chains | Built |
| Keepers | Built and unit-tested; not yet run against a live chain |
| Internal audit of the day-1 build | Running |
| Swarm audit panels on the new pieces | Next |
| Site, Move to v2 and Box with USDC | After the contracts |
| Launch | When ready; no date |
| Private balances, liquid seats, Solana | Exploring |

## Ideas we have parked

- **Isolated lending markets for launch tokens.** Parked until launch pools hold real depth.
- **Fee notes.** Fixed-term notes to buy peg liquidity at a fixed cost, repaid from revenue. Built and dormant until v2
  revenue exists to back one.
- **Oracle subscriptions.** Selling our price feeds as a shared service, later.
- **The loop vault and the earning-token pool.** Built for sIMD, parked with it outside the core.

And two things we have decided not to build: a custom stableswap curve (the stable module and a concentrated position at
$1 already do the job) and vote-escrow gauges (they need token emissions, and there are none).

## What does not change

- **v1 keeps running.** Your v1 position, your v1 imdUSD and the v1 terminal keep working.
- **Season 1 rules are fixed.** They were committed on chain when the season opened and cannot be changed by anyone.
- **Nothing here is a promise of price or yield.** imdUSD is a dollar, not an investment. Everything in this document is a
  plan and may change; the changelog below records when it does.

## Changelog

- **2026-11-29** The architecture changed: a blue-chip-only core, a minter hub with capped spokes, a 1:1 stable module,
  the IMD house for sIMD and seats, stock tokens on Morpho with our own oracle, fixed loans, and Base as a third chain
  from day one. Removed peg positions, the peg vault, the keeper's mint, the Allocator and the live redemption leg. No
  launch date. Added diagrams.
- **2026-11-09** Published the rebuilt core described under 2026-11-06, with the 2026-11-07 corrections. Added the
  November review to *How it has been checked*.
- **2026-11-07** Corrections (also made to the version then published): a pledged seat's rewards are paid to its
  holder and do not repay the loan; the governance Safe can mint in one way, by naming the bridge minter once through
  the timelock; lowering a limit is instant. Also: the standing bid takes a whole liquidation or none of it, the
  penalty split, full closes at launch, and the redemption fee floor per type.
- **2026-11-06** The core was redesigned and rebuilt, so most of this document changed. Added position NFTs, the standing
  bid, peg positions, measured depth, the Allocator, *How it has been checked* and private balances. Corrected the peg:
  no separate below-peg reserve, a toll instead, and redemption fees go to the Treasury, not to the borrowers redeemed.
  Seats moved from designed to built and in the beta. Loop vault, Robinhood Chain and stocks moved to built, after the
  beta. Stated the sIMD risk we accepted. Grouped price attestations shipped.
- **2026-10-22** Robinhood Chain section updated to the built core, stocks after legal review; added *What we are
  exploring* (grouped price attestations, a pool of earning tokens, Solana); the terminal gets a new layout; v2's
  components no longer have a heading each.
- **2026-10-21** First version.
