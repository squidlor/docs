---
title: Supported networks
description: Where Squidlor is deployed, how the API addresses the chain, and what it takes to add a new one.
---

Squidlor's oracle is live on seven mainnets, Arbitrum One, Arc, Base, Electroneum, Hemi, Robinhood Chain and Torus, and on two testnets, Arc Testnet and Torus Testnet. No contract hardcodes a chain, and every off-chain service is parameterized by chain ID and RPC URL, so each deployment below is a configuration, not a property of the code.

## Deployment

| Network | Chain ID | Status |
| --- | --- | --- |
| **[Arbitrum One](/networks/arbitrum)** | 42161 | **Live since October 2026.** Arc's seven pairs, each a median of Chainlink's Arbitrum feed and Squidlor's feed. Oracle and registry only, no prediction market. |
| **[Arc](/networks/arc)** | 5042 | **Live, and what everything serves.** Oracle with seven aggregators (BTC, ETH, SOL, NVDA, TSLA, AAPL, GOOGL against USD), registry, both relays and the prediction market. The adapter also carries the [KARMA/USD](/networks/arc#karmausd) partner feed. Addresses on [deployed addresses](/networks/addresses). |
| **[Arc Testnet](/networks/arc#building-against-testnet)** | 5042002 | **Live, for integration only.** Arc's seven pairs on the same contracts. Not served by the public API; read it over RPC and resolve addresses from the registry. |
| **[Base](/networks/base)** | 8453 | **Live.** Arc's seven pairs, each a median of Chainlink's Base feed and Squidlor's feed. |
| **[Electroneum](/networks/electroneum)** | 52014 | **Live since December 2026.** 111 pairs against USD: the top 100 crypto tokens, ETN and ten US stocks. Crypto updates on a 0.1% move or every 5 minutes. 2-of-3 signing. |
| **[Hemi](/networks/hemi)** | 43111 | **Live since October 2026.** Ten pairs: BTC, ETH, HEMI, hemiBTC, VUSD/USDC, sVUSD/USDC and four stocks. BTC, ETH and HEMI median RedStone's Hemi feed with Squidlor's. 2-of-3 signing. |
| **[Robinhood Chain](/networks/robinhood)** | 4663 | **Live since July 2026.** Seven aggregators. Squidlor pushes BTC, ETH and SOL. The four stock pairs read Chainlink's official Robinhood feeds. Since October 2026 the adapter also carries the [KARMA/USD](/networks/robinhood#karmausd) and [SHERWOOD/USD](/networks/robinhood#sherwoodusd) feeds. |
| **[Torus](/networks/torus)** | 8195 | **Live since October 2026.** BTC, ETH, gold, EUR and Brent, pushed gasless through Torus's relayer with 2-of-3 signing. Owned by a Safe, upgrades behind a 48-hour timelock. |
| **[Torus Testnet](/networks/torus#torus-testnet)** | 8196 | **Live, for integration.** Mainnet's five feeds plus 24/7 gold, EUR and Brent, pushed gasless with 2-of-3 signing. |

What each service covers:

|  | Arbitrum One (42161) | Arc (5042) | Arc Testnet (5042002) | Base (8453) | Electroneum (52014) | Hemi (43111) | Robinhood Chain (4663) | Torus (8195) | Torus Testnet (8196) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Oracle contracts and relays | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Pairs | 7 | 7, plus the KARMA feed | 7 | 7 | 111 | 10 | 7, plus the KARMA and SHERWOOD feeds | 5 | 8 |
| On-chain sources per pair | 2 (Chainlink and Squidlor) | 1 (Squidlor) | 1 (Squidlor) | 2 (Chainlink and Squidlor) | 1 (Squidlor) | BTC, ETH, HEMI: 2 (RedStone and Squidlor). Others: Squidlor. | BTC, ETH: 2. SOL, KARMA, SHERWOOD: Squidlor. Stocks: Chainlink. | 1 (Squidlor) | 1 (Squidlor) |
| On the live public API | No | Yes, slug `arc` | No | No | No | No | No | No | No |
| In `@squidlor/oracle-sdk` | By address | Yes, `getFeed('arc', 'BTC/USD')` | By address | By address | By address | By address | By address | By address | By address |
| Oracle tools in chat and MCP | No | Yes | No | No | No | No | No | No | No |
| Prediction market | No | Yes | Yes | No | No | No | No | No | No |

On every chain but Arc, read the aggregators on-chain. Each chain's page lists its addresses.

## Chain slug

The API accepts the slug `arc` or the numeric chain ID in place of `:chain`. Both mean Arc mainnet:

```bash
# Equivalent
curl https://api.squidlor.com/aggregator/v1/arc/feeds
curl https://api.squidlor.com/aggregator/v1/5042/feeds
```

An unrecognised slug returns `404`. Every other chain ID returns `chain not supported`: the API serves Arc mainnet only. Check `chainId` in the response. It should read `5042`.

## What a new chain requires

If you run a chain and are evaluating Squidlor, [bring Squidlor to your chain](/networks/for-chains) is written for you: cost model, validator-as-signer program and the 7-day benchmark. The technical checklist follows.

Nothing that touches Solidity. Every chain above went live on the same core contracts. Torus and Torus Testnet run `SquidlorAdapterV3`, which is `SquidlorAdapterV2` plus forwarder support for gasless updates.

**On-chain:**

1. Deploy `SquidlorAdapterV2` and initialize the signer set.
2. Deploy one price feed proxy per asset (`SquidPriceFeed`, or `SquidlorPriceFeed` where a chain has a long feed list).
3. Deploy a `SquidlorOracleAggregator` per pair.
4. Deploy source adapters, `SquidSource` for Squidlor's feed and `ChainlinkSource` where the chain has a Chainlink feed, and `addSource` them.
5. Deploy and populate `AggregatorRegistry`.
6. Optionally deploy the prediction market.

**Off-chain:**

1. Render the chain's environment block (chain ID, RPC URLs, explorer, native symbol, every address) from the deployment manifest. Every service reads the same block.
2. Point a `relay-pusher` process at the chain, on its own signer key, and fund it in the chain's gas token.

## What a chain needs to provide

| Requirement | Why |
| --- | --- |
| Solidity ≥ 0.8 and standard `ecrecover` | The verifier uses plain ECDSA, no precompiles. |
| Standard JSON-RPC | Every off-chain service speaks it and nothing else. |
| Permissionless deployment, or an allowlist slot | Contracts have to get on chain somehow. |
| A gas token the relayer can hold | Pushes are relayer-paid. On Arc that token is USDC. On Torus the chain's own relayer pays, through an ERC-2771 forwarder. |
| An explorer | For verification and receipts. Arc's is Blockscout. |

One thing is helpful but not required: an existing Chainlink deployment, which gives cross-oracle aggregation something to aggregate with. Without it, a chain runs on Squidlor's own source alone until a second provider is available. That is Arc's situation today. See [Arc](/networks/arc#what-squidlor-runs-on-arc). Arbitrum One and Base both have Chainlink feeds, so every pair there medians two sources. Robinhood Chain has Chainlink feeds for BTC, ETH and its stock tokens. On Hemi, RedStone's push feeds give BTC, ETH and HEMI their second source. Electroneum has no other push oracle, so its pairs run on Squidlor's source.

## Cost

The full Arc deploy, oracle plus seven aggregators plus registry plus prediction market, is about 46.8M gas. At Arc's 20 gwei floor that is about 0.94 USDC. Ongoing cost is relay gas, and one transaction updates every feed: about 0.007 USDC per push.
