# Vigil: Teaching Trading Agents to Check the Price Before They Pay It

*On-chain swap verification, powered by Coingecko. Built for the Coingecko × Superteam Hackathon — AI Agents track.*

---

Trading agents on Solana have a blind spot, and it's an expensive one.

When an agent decides to swap, it asks a DEX aggregator for a quote and — if the quote looks roughly right — it executes. That's the whole check. Nobody verifies whether the price the pool is offering has any relationship to what the market actually thinks the asset is worth. Not the agent, not the framework it runs on, not the wallet signing the transaction. Everyone trusts the pool.

Most of the time, trust is fine. SOL/USDC on a deep Orca pool doesn't drift far from fair value. But "most of the time" is doing a lot of work in that sentence. Thin pools get swept. Illiquid pairs quote 5% off. A sandwich bot can move a pool's price between the moment an agent reads the quote and the moment it signs. And when the thing doing the trusting is an autonomous agent that can fire hundreds of swaps an hour, small price gaps stop being small. A 200 bps gap on a $100k fill is $200 gone. Do that a few hundred times and you haven't got a rounding error anymore — you've got a business model for whoever's exploiting you.

We kept coming back to the same question: **why is there no receipts layer?** Not a better router, not a smarter execution engine — just a plain, boring check that answers one question before a swap goes through: *is this price actually fair?*

So we built it. It's called **Vigil**.

## What Vigil does

Vigil sits between an agent's intent and the DEX. Before a swap executes, the agent hands Vigil the trade — input mint, output mint, amount — and Vigil does two things at once.

First, it pulls what the asset *should* cost from the **Coingecko Pro API** — an aggregated fair value built from centralized exchanges, which is exactly the reference point you want, because it's expensive to manipulate and it's not the pool you're about to trade against.

Second, it pulls what the asset *actually costs* on-chain right now, from **Coingecko's Onchain DEX API**, which reads live pool states across Solana rather than simulating anything.

Then it does the only arithmetic that matters: the gap between the two, in basis points. If the gap is inside the agent's threshold, Vigil returns `PASS` and the swap proceeds. If it isn't, Vigil returns `BLOCK`, with the evidence attached — both prices, both sources, the pool that quoted the bad number. The agent decides what to do with that. Vigil doesn't trade, doesn't custody anything, doesn't have opinions about strategy. It verifies and stamps the receipt. That's the entire job, and keeping the job small is the point.

Run it against SOL → USDC on mainnet state and you get back something like this:

```json
{
  "priceGapBps": 8,
  "coingeckoPrice": { "tokenA": 64.83, "tokenB": 0.999 },
  "dexQuote": {
    "inputAmount": "1000000000",
    "outputAmount": "64946433",
    "priceImpactPct": 0
  },
  "pool": "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
  "poolName": "SOL / USDC"
}
```

An 8 bps gap on a 1 SOL fill. Fair price, live pool, named pool, verdict: pass. That receipt is what an agent should demand before every single swap — and what nobody was asking for until now.

## Three pieces, one repo

Vigil ships as three things that share one repo, because different builders need different thicknesses of integration.

**The plugin.** `@solana-agent-kit/plugin-rampart` is a drop-in plugin for [Solana Agent Kit](https://github.com/sendaifun/solana-agent-kit). If you're already building an agent on that framework, price guarding is one import and one call:

```typescript
const verdict = await vigilGuardCheck(agent, {
  inputMint: "So11111111111111111111111111111111111111112",
  outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  amount: 1_000_000_000, // 1 SOL in lamports
  maxGapBps: 100,
});

if (verdict.status === "BLOCK") {
  throw new Error(`Price gap ${verdict.priceGapBps} bps exceeds threshold`);
}
```

Everything under the hood — Coingecko auth, pool discovery, decimals, bps math — is the plugin's problem, not yours. The plugin lives upstream as [PR #636](https://github.com/sendaifun/solana-agent-kit/pull/636), so any Agent Kit user can pull it straight in.

**The program.** An Anchor program on Solana devnet (`6Ea4SqpMwVE57cghBU4LqhZBSs573cQ8o8FXDitKUHEr`) that stores guard configurations — thresholds, token pairs, authority — and records verdicts as it runs. Verdicts become PDAs: tamper-evident, publicly auditable, and readable by anyone who wants to know whether an agent's "I checked the price" claim is true. Verification you can't inspect later isn't verification, it's a promise. The chain is where promises become receipts.

**The dashboard.** A production Next.js app at the front of it all: configure a swap, run the guard, get the verdict as a document. Which brings us to the part we sweated most.

## The dashboard is a document, not an app

Vigil is a verifier, so the interface behaves like a signed audit document printed on black paper. Flat, dense, unemotional. Every verdict is a receipt — `ink` black (`#050505`) background, `paper` off-white (`#F5F4F0`) text, IBM Plex Mono for every number, Oswald for the display type. Radius zero everywhere. No gradients, no glow, no mascot grinning at you from the corner.

There is exactly one accent color: a signal red (`#FF4438`), and it appears **only** when a swap gets blocked. The rest of the interface refuses to emote. When you see red on this screen, something actually went wrong — that discipline is the whole design language, and it's written up as a spec in `DESIGN.md` if you want to steal it.

Wherever Coingecko data appears, the footer says so: *Data by Coingecko API.* Verification products that don't name their sources are just vibes, and Vigil is not vibes.

## Why Coingecko is the right spine

The whole system stands on one design decision: the fair-value reference and the on-chain quote must come from **different worlds**. If you compare a DEX pool against another DEX pool, you're just checking whether one pool is copying the other — correlated errors, correlated exploits. Coingecko's aggregated price is built from centralized exchange volume across the whole market, and its Onchain API covers Solana's pools natively. Two independent witnesses, one receipt. That's what makes the gap number mean something instead of being noise that happens to be denominated in basis points.

It also means Vigil costs almost nothing to run. Fair-value checks ride Coingecko's free tier, so an agent doing a thousand guarded swaps a day is not a business decision — it's a rounding error. Price verification shouldn't be a premium feature. It's the seatbelt.

## Where this goes

The hackathon version answers the question "can an agent check the price before it pays it?" — and the answer is yes, in one line of code, with receipts on-chain and a dashboard that stamps them. What we'd build next is obvious: multi-hop route guarding (verify every leg of a split route, not just the totals), historical gap analytics per pool so agents can blacklist chronically-off markets, and a webhook mode so non-Agent-Kit agents can guard swaps from any language with one POST.

But the core thesis is already shippable, and it's bigger than any one feature: **agents shouldn't trust quotes any more than a settlement desk trusts a verbal fill.** The moment verification is cheap, skipping it looks like negligence — because it is.

---

**Vigil doesn't trade. It verifies. That's the job.**

- Repo: [github.com/NathanOyewole/vigil](https://github.com/NathanOyewole/vigil)
- Program (devnet): [6Ea4SqpMwVE57cghBU4LqhZBSs573cQ8o8FXDitKUHEr](https://solscan.io/account/6Ea4SqpMwVE57cghBU4LqhZBSs573cQ8o8FXDitKUHEr?cluster=devnet)
- Plugin: `@solana-agent-kit/plugin-rampart` (solana-agent-kit PR #636)
- Price & pool data: Coingecko Pro + Onchain APIs

*Data by Coingecko API.*
