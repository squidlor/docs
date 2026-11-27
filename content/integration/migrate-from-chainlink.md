---
title: Migrate from Chainlink in one line
description: Swap a Chainlink AggregatorV3Interface feed for a Squidlor aggregator by changing one address. The drop-in, the three things to check, and every aggregator address on Arc, Arbitrum One, Base, Robinhood Chain, Hemi and Torus.
---

Every Squidlor aggregator implements Chainlink's `AggregatorV3Interface` at 8 decimals. A contract that reads a Chainlink price feed reads a Squidlor one with the same code. The migration is the address:

```solidity
// Before: Chainlink BTC/USD
AggregatorV3Interface feed = AggregatorV3Interface(0x...ChainlinkBtcUsd);

// After: Squidlor BTC/USD on the same chain. Nothing else changes.
AggregatorV3Interface feed = AggregatorV3Interface(0x...SquidlorBtcUsd);
```

Your existing read keeps working as written:

```solidity
(, int256 answer, , uint256 updatedAt, ) = feed.latestRoundData();
require(answer > 0, "invalid price");
require(block.timestamp - updatedAt <= maxAge, "stale price");
```

The addresses for every chain are [below](#aggregator-addresses). Before you ship, read the three checks that follow: they are the only places a Chainlink consumer can behave differently.

## What stays the same

| Call | Squidlor aggregator |
| --- | --- |
| `decimals()` | `8` on every pair, the same as Chainlink's USD feeds |
| `description()` | Names the pair and the chain, for example `BTC/USD (Squidlor aggregated, Arbitrum)` |
| `version()` | `1` |
| `latestRoundData()` | Same five return values. `updatedAt` is the publish time of the freshest healthy source, so a standard staleness check works. |
| `getRoundData(uint80)` | Same signature. See [round IDs](#2-round-ids-come-from-poke) for which rounds exist. |

## Three checks before you switch

### 1. A stale feed reverts instead of answering

When fewer than `minHealthySources` sources are fresh, `latestRoundData()` reverts with `InsufficientHealthySources`. A Chainlink feed would return its last answer with an old `updatedAt`, and your staleness check would reject it.

The outcome is the same (no stale price gets used), but the path differs. If your contract must keep running when the price is unavailable, for example to let users withdraw, wrap the read:

```solidity
try feed.latestRoundData() returns (uint80, int256 answer, uint256, uint256 updatedAt, uint80) {
    // use answer after your usual checks
} catch {
    // price unavailable: pause the actions that need it
}
```

Keep your own `updatedAt` check too. The aggregator refuses data older than each source's staleness window; your `maxAge` can be tighter.

### 2. Round IDs come from `poke()`

A Squidlor aggregator computes its answer at read time. It stores a numbered round only when someone calls the permissionless `poke()`. So:

- `getRoundData(id)` returns committed rounds only, and reverts with `NoRound` for anything else.
- `latestRoundData()` can return a provisional round, `latestRoundId() + 1`, that `getRoundData` cannot read yet.

Code that walks history with `getRoundData(roundId - 1)` needs a change. Code that only calls `latestRoundData()`, which is most consumers, needs none. If you settle against a round and must prove which price you used, call `poke()` first and store the round ID it returns. See [committing rounds](/integration/reading-prices#committing-rounds).

### 3. `latestAnswer()` is not there

The aggregator implements `AggregatorV3Interface` only. The older `latestAnswer()`, `latestTimestamp()` and `latestRound()` calls from Chainlink's deprecated `AggregatorInterface` do not exist. Move those reads to `latestRoundData()`.

## Do more than swap the address

The drop-in gives you a price. `peek()` on the same address also tells you how many sources stood behind it:

```solidity
interface ISquidlorAggregator {
    function peek()
        external
        view
        returns (int256 answerValue, uint256 freshestUpdatedAt, uint256 healthyCount);
}

(int256 answer, uint256 updatedAt, uint256 healthyCount) =
    ISquidlorAggregator(address(feed)).peek();
require(healthyCount >= minSources, "insufficient sources");
```

Read `sourceCount()` before you choose `minSources`: some pairs run one source, and demanding two from them makes the feed unreadable. [Read prices on-chain](/integration/reading-prices) has a full consumer and how to pick `maxAge` and the source floor.

## Resolve the address instead of hardcoding it

Each chain has an `AggregatorRegistry`. Ask it for a pair by name and your contract or deploy script never carries a stale address:

```bash
cast call 0xF94e6c2A01aD9fDf449aA7809107DdE6Efa59a7E \
  "getAggregatorByName(string)(address)" "BTC/USD" \
  --rpc-url https://arb1.arbitrum.io/rpc
```

That is the Arbitrum One registry. The registry for each chain is in the tables below.

> [!WARNING]
> Several addresses repeat across chains as different contracts. Assert `eth_chainId` before you
> trust any address on this page, and confirm `description()` on-chain before you point a contract
> that moves money at it.

## Aggregator addresses

Each address is a `SquidlorOracleAggregator`: `AggregatorV3Interface`, 8 decimals, `MEDIAN` mode. Each chain's page lists its sources, cadence and staleness windows.

### Arbitrum One (42161)

Each pair is the median of Chainlink's own Arbitrum feed and Squidlor's feed. Registry: `0xF94e6c2A01aD9fDf449aA7809107DdE6Efa59a7E`. Details: [Arbitrum One](/networks/arbitrum).

| Pair | Aggregator |
| --- | --- |
| BTC/USD | `0xE6727b1eE47e3056A29ECeDc82EDDd1161Ca6c21` |
| ETH/USD | `0x805976F8b82d2A0B66747ec08039D3a796FF3Ed6` |
| SOL/USD | `0xAa5b50D3eB93FcDFb48E26bAa4F9315E878e422d` |
| NVDA/USD | `0x05292d70254f9309D731B5Ba93AE7a53710d469B` |
| TSLA/USD | `0xfa0A9D8a8c631065c89b0b58B90aB535961321cB` |
| AAPL/USD | `0x870DdB6F14B5926C56DB74F52Ce06800A8795909` |
| GOOGL/USD | `0x3F898b06764686d49b602967fB00610d0A05E6E8` |

### Base (8453)

Each pair is the median of Chainlink's own Base feed and Squidlor's feed. Registry: `0x65af89Cf250FcC7627e53Ce0c892B65d6dBbB5eF`. Details: [Base](/networks/base).

| Pair | Aggregator |
| --- | --- |
| BTC/USD | `0x72D7Abba8fBDE9A9723D321FcDd381CD0924E032` |
| ETH/USD | `0xf6ef70514F5ad9963b5f9694c201f2df62d307bE` |
| SOL/USD | `0x8FB8876b14CB7a1d5B43bcf6BB82910b2857d383` |
| NVDA/USD | `0x01A6356535039F9fC48D2C50cff6E2029E6e2F6c` |
| TSLA/USD | `0x1C064c09f015becA78371319eEC5E13eaD0E9f85` |
| AAPL/USD | `0xAa8BD328E6381420D836666D120d909d980c8A59` |
| GOOGL/USD | `0xF23cF56478623b171403035c901B2B9b8A635eC4` |

### Robinhood Chain (4663)

BTC and ETH median Chainlink's Robinhood feed with Squidlor's. The stock pairs answer from Chainlink's official stock-token feeds. Registry: `0xbbCf13b4A9AFf2Ef444dE83751B280ccEB57349a`. Details: [Robinhood Chain](/networks/robinhood).

| Pair | Aggregator |
| --- | --- |
| BTC/USD | `0x94800f5Cebb5677F1855e9C9024b1Bc9685b60AF` |
| ETH/USD | `0xc0B5AEb320Cb31fB51F17c823157aCECeF225b6E` |
| SOL/USD | `0xf3B44eDd2Dd256179C79f5772d68Ca943645F38d` |
| NVDA/USD | `0x7D8E02C7d2Ee80c75EFF199B8AD64522C4a88b91` |
| TSLA/USD | `0x7d3A942f0Ac45d5B78e5cDFC8fF99D0CdaD1e059` |
| AAPL/USD | `0xB7227458A404EfaE56FC9A830C8Ca7Ff5aa0140e` |
| GOOGL/USD | `0xf6EB4A09Dff938cA857DB11E9B331abBdDdef1B8` |

### Arc (5042)

Arc has no Chainlink feeds, so this is a new price source rather than a swap. Each pair reads Squidlor's feed. Registry: `0x3c8552764DC0f8719cC6cedab81C4659E18D9574`. Details: [Arc](/networks/arc) and [deployed addresses](/networks/addresses).

| Pair | Aggregator |
| --- | --- |
| BTC/USD | `0x7D86f28D1BBECf39f7BB192a1c26C7c19447E47C` |
| ETH/USD | `0x9cEb5c840C618Ea4d219488D6b0516750A1dF3CE` |
| SOL/USD | `0xFF27feF2c5584Af8b13e3E630F161cc34c084E8A` |
| NVDA/USD | `0x5C792F2d7d350CFcA1661BC3d8d3B7F062Ed1bE5` |
| TSLA/USD | `0x83A54C02Cd6D01E2f722E8315F3F153f8C1dE82a` |
| AAPL/USD | `0x0062E0D202E595024A3a9C76c1621F3683f06f19` |
| GOOGL/USD | `0xf1FC679bd35cFD2155DCD3dbc9542435C2AfF2c4` |

### Hemi (43111)

BTC, ETH and HEMI median RedStone's Hemi push feed with Squidlor's. Registry: `0x62d732d96afb0199c96cf23B4C5dDc7b8AAd722A`. Details: [Hemi](/networks/hemi).

| Pair | Aggregator |
| --- | --- |
| BTC/USD | `0x5df475576f0Ee6e4537c1538C3D0C422d1d1E021` |
| ETH/USD | `0x9a4e4d5f83e3ad9568Ee2919cc0A4Ba7a4c0F735` |
| HEMI/USD | `0x9764A728Aa5524C0845e0a945843760654a1553D` |
| hemiBTC/USD | `0xb2876B874134Eb62757163BE87020DF32E80Bc14` |
| VUSD/USDC | `0x0bC4E8dCe77e25A8219EA7794281a2E355484fA5` |
| sVUSD/USDC | `0xEcd3Da639CDbD837350ebd580F6dF388573E1418` |
| NVDA/USD | `0x3F898b06764686d49b602967fB00610d0A05E6E8` |
| TSLA/USD | `0x3c8552764DC0f8719cC6cedab81C4659E18D9574` |
| AAPL/USD | `0xF94e6c2A01aD9fDf449aA7809107DdE6Efa59a7E` |
| GOOGL/USD | `0x69fD7B3B6050512f7d7B7dE42190e86BD3f4874E` |

### Torus (8195)

Each pair reads Squidlor's feed, signed 2 of 3 and owned by a Safe behind a 48-hour timelock. Registry: `0x7D8E02C7d2Ee80c75EFF199B8AD64522C4a88b91`. Details: [Torus](/networks/torus).

| Pair | Aggregator |
| --- | --- |
| BTC/USD | `0x1613Be6b66d28CD98Aa684C3bCa6cecD13A5901d` |
| ETH/USD | `0x94800f5Cebb5677F1855e9C9024b1Bc9685b60AF` |
| XAU/USD | `0xd79d9997F49a14b0b74dA4085b95ddAD18F1482e` |
| EUR/USD | `0xCbd8c8d721ffe2C8EBa9FBFc99eC6BA2f2a99F2f` |
| BRENT/USD | `0x63fFC25f3097aaE50f9bdCc6F96C1f34BaF8Aa77` |

## Check it before you deploy

Read the new address on a fork of your chain, or straight from the RPC, and compare it with the Chainlink feed you are replacing:

```bash
RPC=https://arb1.arbitrum.io/rpc
cast chain-id --rpc-url $RPC                       # 42161
cast call 0xE6727b1eE47e3056A29ECeDc82EDDd1161Ca6c21 "description()(string)" --rpc-url $RPC
cast call 0xE6727b1eE47e3056A29ECeDc82EDDd1161Ca6c21 \
  "latestRoundData()(uint80,int256,uint256,uint256,uint80)" --rpc-url $RPC
```

Then run your test suite against the fork with the new address. If it passes and nothing calls `latestAnswer()` or walks `getRoundData` backwards, the migration is the one line at the top of this page.
