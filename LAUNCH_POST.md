# Vigil — On-Chain Swap Price Guard for Trading Agents

**Track:** AI Agents | **Hackathon:** Coingecko × Superteam | **Deadline:** Dec 15, 2026 23:59 UTC

---

## The Problem

Trading agents on Solana execute swaps blind. They trust DEX quotes — Jupiter, Raydium, Orca — without verifying whether the price is fair. A 200 bps gap on a $100k fill is $200 stolen. Multiply by thousands of agents, millions in volume. The market has no guardrail.

---

## The Solution: Vigil

Vigil is a **price verification layer** that sits between an agent's intent and the DEX. Before a swap executes, Vigil:

1. **Pulls fair value** from Coingecko Pro (CEX-aggregated, manipulation-resistant)
2. **Fetches on-chain DEX pool prices** via Coingecko Onchain API (real pool states, not simulated)
3. **Computes the gap** in basis points
4. **Returns a verdict**: `PASS` (within threshold) or `BLOCK` (exceeds threshold)

The agent decides. Vigil only stamps the receipt.

---

## Architecture

```
┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Agent     │────▶│    Vigil API     │────▶│  Coingecko Pro  │
│  (intent)   │     │  /api/guard      │     │  + Onchain      │
└─────────────┘     └──────────────────┘     └─────────────────┘
                           │
                           ▼
                    ┌──────────────┐
                    │   Verdict    │
                    │  {PASS/BLOCK}│
                    │  gap_bps: 8  │
                    │  cg_price    │
                    │  dex_quote   │
                    └──────────────┘
```

**Three components, one repo:**

| Component | Path | Purpose |
|-----------|------|---------|
| **Solana Agent Kit Plugin** | `packages/plugin-rampart/` | `vigilGuardCheck()` — one-line integration for any agent |
| **On-Chain Program** | `programs/vigil/` | Anchor program storing guard configs & verdict receipts on Solana |
| **Audit Dashboard** | `apps/dashboard/` | Production UI: configure swaps, run guards, view session receipts |

---

## Dashboard — Audit/Receipt Design

**Not a dashboard. A document.**

- **Colors:** `ink #050505` (bg), `paper #F5F4F0` (text), `signal #FF4438` (BLOCK only), `line #232320` (borders)
- **Typography:** Oswald (display), IBM Plex Mono (data)
- **Radius:** 0 everywhere. No gradients. No glow. No mascots.
- **Every screen** includes: `Data by Coingecko API`

**Panels:**

1. **Header** — Vigil wordmark + DEVNET pill
2. **Swap Config** — Token selectors, amount, threshold (bps), bad-fill toggle
3. **Guard Check** — Run button → verdict receipt (PASS green / BLOCK red)
4. **How It Works** — 3-step numbered flow
5. **Session Stats** — Checks run, passed, blocked, avg gap
6. **Solana Integration** — Plugin, program ID, wallet, RPC status
7. **Footer** — Coingecko attribution, links

---

## Live Demo

**Production Dashboard:** `https://vigil-dashboard.vercel.app` (deploying)

**API Endpoint:**
```bash
curl -X POST https://vigil-dashboard.vercel.app/api/guard \
  -H "Content-Type: application/json" \
  -d '{
    "inputMint": "So11111111111111111111111111111111111111112",
    "outputMint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "amount": "1000000000",
    "inputDecimals": 9,
    "outputDecimals": 6,
    "inputCgId": "solana",
    "outputCgId": "usd-coin"
  }'
```

**Response:**
```json
{
  "priceGapBps": 8,
  "coingeckoPrice": { "tokenA": 64.83, "tokenB": 0.999 },
  "dexQuote": { "inputAmount": "1000000000", "outputAmount": "64946433", "priceImpactPct": 0 },
  "pool": "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
  "poolName": "SOL / USDC"
}
```

**8 bps gap** — well within default 100 bps threshold. `PASS`.

---

## Agent Integration (One Line)

```typescript
import { vigilGuardCheck } from "@solana-agent-kit/plugin-rampart";

const verdict = await vigilGuardCheck(agent, {
  inputMint: "So11111111111111111111111111111111111111112",
  outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  amount: 1_000_000_000, // 1 SOL in lamports
  maxGapBps: 100
});

if (verdict.status === "BLOCK") {
  throw new Error(`Price gap ${verdict.priceGapBps} bps exceeds threshold`);
}
// Proceed with swap
```

---

## On-Chain Program

**Program ID:** `6Ea4SqpMwVE57cghBU4LqhZBSs573cQ8o8FXDitKUHEr` (devnet)

- Stores guard configs (thresholds, token pairs, authority)
- Emits `VerdictRecorded` events for every check
- PDA-derived receipts — tamper-proof audit trail
- Deployed on devnet, mainnet-ready

---

## Repo

**GitHub:** `github.com/NathanOyewole/vigil`

```
vigil/
├── apps/
│   └── dashboard/          # Next.js 15, App Router, Bun
├── packages/
│   └── plugin-rampart/     # Solana Agent Kit plugin
├── programs/
│   └── vigil/              # Anchor 0.30, Rust
├── DESIGN.md               # Design system specification
└── README.md
```

**Stack:** TypeScript, Next.js 15, Anchor, Solana Agent Kit, Coingecko Pro API, Tailwind CSS, Bun

---

## Why This Matters

Agents are coming. They'll move billions. Without price verification, every swap is a trust-me. Vigil makes verification **native, auditable, and free** (Coingecko free tier: 500 calls/min).

The dashboard isn't a toy — it's the **reference implementation**. Any agent builder can copy the pattern, use the plugin, or call the API directly.

---

## Submission Checklist

- [x] Solana Agent Kit plugin (`@solana-agent-kit/plugin-rampart`)
- [x] Anchor program deployed on devnet
- [x] Production dashboard with Coingecko integration
- [x] Working `/api/guard` endpoint (real data, real verdicts)
- [x] Audit/receipt design system (DESIGN.md)
- [x] Favicon matching design language
- [x] Coingecko attribution on all screens
- [x] No leaked keys, no fabricated data
- [ ] Vercel deploy (in progress)
- [ ] Demo video (recording next)

---

## Links

- **Repo:** https://github.com/NathanOyewole/vigil
- **Dashboard:** https://vigil-dashboard.vercel.app
- **Program (devnet):** https://solscan.io/account/6Ea4SqpMwVE57cghBU4LqhZBSs573cQ8o8FXDitKUHEr?cluster=devnet
- **Coingecko API:** https://www.coingecko.com/en/api

---

*Built for the Coingecko × Superteam Hackathon — AI Agents Track.  
Vigil doesn't trade. It verifies. That's the job.*