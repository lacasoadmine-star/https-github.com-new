# Provider-compatible math review

This is a private operator tool, outside the production settlement/import graph. It calculates deterministic expectations and reads official history. It does not implement an outcome engine, generate win/loss sequences, change a provider profile, write a wallet or attach a public dashboard widget.

## Three distinct mechanisms

1. **Official provider math variant.** An officially supported game/profile could have a documented distribution corresponding to a 4% winning probability and a 24x gross payout. Such a profile must be identified and selected through the provider's real supported configuration; its published rules must apply uniformly. The currently documented CSA v1 session request has no odds/profile/payout selector. No unsupported field or guessed setter is sent by this implementation. A 96% RTP alone does not establish 4% winning probability or a fixed 24x return.
2. **Local read-only measurement and financial analysis.** Implemented here. Exact monetary expectations use integer/rational arithmetic; finite-sample probabilities are labeled approximations. Actual history is grouped by game and stake, with open/reversed rounds excluded and free-spin/bonus returns separated. Observations never feed back into outcome selection or payouts. Reports do not identify Players.
3. **A separately declared own game.** Mathematically possible as a separate product with its own published payoff rules and independently reviewed game math. That is a different game, not an adapter for a provider game. It was not implemented because the established production requirement expressly forbids custom outcome engines. Replacing native provider wins with locally generated outcomes is not a compatible integration method.

Fixed independent probabilities cannot promise an identical number of wins to each Player. Forced per-Player quotas, compensation after a winning streak, dropping credits, re-drawing results and modifying an existing signed payout are excluded. Equal published rules concern how outcomes are generated, not a guarantee of equal realized results.

## Run locally

Node 22+, no additional packages:

```bash
cd provider-csa/analysis
node --test *.test.mjs
node cli.mjs model model-example.json
```

The example is hypothetical and is **not live game configuration**. `400` basis points = 4%. A 24x **gross** return includes the original stake. Thus at a 1 ETB stake: a winning payout is 24 ETB, its net profit is 23 ETB, and a zero-payout loss loses 1 ETB. Expected gross RTP is `0.04 × 24 = 0.96`; expected house GGR is 4% of turnover before fees, tax, bonuses and operating costs. If “24x” instead means net profit plus returned stake, gross payout is 25x and the same model has 100% RTP.

For 100 independent 1 ETB bets, expected total payout is 96 ETB and expected house GGR is 4 ETB. These are expectations, not a schedule of four guaranteed wins. The exact binomial model gives approximately a **37.1136% chance that the house loses money over that 100-bet sample**, despite its positive long-run expected margin. This is not a forecast for any provider game. The model assumes fixed equal stakes, zero payout on loss and no bonus/jackpot mechanisms.

## Official round-history analysis

Create a private JSON configuration with your existing provider-scoped Player ID and a completed UTC reporting window:

```json
{
  "playerId": "YOUR_EXISTING_PROVIDER_PLAYER_ID",
  "from": "2026-12-04 00:00:00",
  "to": "2026-12-05 00:00:00",
  "maxPages": 10
}
```

Use server credentials `CSA_KEY_ID`/`CSA_SECRET` in the environment, then:

```bash
node --env-file=../server/.env export-cli.mjs private-config.json provider-rounds.private.json
node cli.mjs rounds provider-rounds.private.json
```

The exporter uses only signed `GET /v1/players/{player_id}/rounds`; it opens no game session. It validates the returned Player identity, time window, response totals and page bounds. It refuses to overwrite an existing output and creates it with mode 0600. A bounded partial export reports `paginationComplete:false`; fetching every page still does not certify a transactionally consistent provider snapshot. Concurrently changing totals fail the export. It never prints API keys, signatures or round records to stdout.

The analyzer accepts this export or an array of raw official page envelopes. The input file's authenticity and reporting completeness are not independently attested. Duplicate overlapping rows count once; conflicting versions fail rather than silently overwriting a newer state. The report distinguishes:

- profit win: gross payout greater than stake;
- break-even: payout equal to stake;
- loss: payout below stake, including partial returns;
- payout hit: any positive payout, even when the Player made a net loss.

Zero-stake rounds are reported separately. `paidRoundRtpPercent` measures paid-round payouts only; `allPayoutsOverPaidStakePercent` also includes zero-stake awards. The appropriate contractual RTP denominator depends on the provider's game/bonus rules and reporting window. All monetary totals are exact strings in ETB minor units; percentages are exact numerator/denominator pairs. No provider target, next result or RNG fault is inferred from a small or mixed sample. Grouping does not resolve undisclosed math-version changes within the same game ID.

## Atomic settlement remains separate

The existing live backend already makes each signed provider debit/credit/rollback an atomic PostgreSQL operation using row locks, a canonical balanced transfer, an immutable journal and idempotency. A late retry does not create a second win. Atomicity does not prescribe the frequency of wins, and the math-review files are not imported by that transaction path.

## Research evidence — 5 December 2026

An actual authenticated `GET /v1/games` returned HTTP 200 and 8,669 enabled games. None exposed a field for RTP, hit frequency, probability, paytable, multiplier or math profile. See `evidence/provider-capabilities.json`. This establishes what the current response exposes; it does not establish that every provider has no separately administered profile options.

Sources consulted:

- [CSA v1 official API](https://casinosoftwareaggregator.com/docs/): supported session/history fields and seamless-wallet protocol. No probability or multiplier control is documented.
- [UKGC return-to-player explanation](https://www.gamblingcommission.gov.uk/public-and-players/guide/return-to-player-how-much-gaming-machines-payout): RTP describes a long-run average, not a Player session guarantee.
- [UKGC RTS 7](https://www.gamblingcommission.gov.uk/standards/remote-gambling-and-software-technical-standards/rts-7-generation-of-random-outcomes): engineering reference for predictable rules and non-adaptive random outcomes. Cited as a technical benchmark, not a determination of the operator's jurisdiction.
- [UKGC performance monitoring](https://www.gamblingcommission.gov.uk/licensees-and-businesses/guide/live-return-to-player-performance-monitoring-of-games-of-chance): compare actual turnover/payouts with game-specific designed math and volatility, including stake-level analysis.
- [PostgreSQL atomic transactions](https://www.postgresql.org/docs/16/tutorial-transactions.html): all-or-nothing updates; this is independent of outcome probability.

Production outcome configuration was not changed. No production bet, payout, profile update, financial callback or owner allocation was performed by this review. The implementation is ready to analyze a legitimately obtained official history export; no actual Player win-rate claim is made without that dataset.
