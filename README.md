# Vigil 🛡️

**On-chain swap price guard for trading agents using Coingecko data**

[![Solana](https://img.shields.io/badge/Solana-Devnet-9945FF?logo=solana)](https://solana.com)
[![Coingecko](https://img.shields.io/badge/Coingecko-API-FF6B00?logo=coingecko)](https://www.coingecko.com/en/api)
[![Anchor](https://img.shields.io/badge/Anchor-1.2-000000?logo=rust)](https://www.anchor-lang.com)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> Built for **Coingecko Long Tail: AI Agents** hackathon on Superteam Earn.

---

## 🎯 The Problem

Trading agents on Solana execute swaps based on DEX quotes, but **DEX prices can deviate significantly from true market prices** due to:
- Low liquidity / thin order books
- MEV sandwich attacks
- Pool manipulation
- Stale oracle prices

Agents have no built-in way to validate quotes against a trusted external price source before executing.

---

## 🛡️ The Solution: Vigil

Vigil is a **Solana Agent Kit plugin** that acts as a price guard for trading agents:

```
Agent requests swap → Vigil fetches Coingecko price → Compares with DEX quote → Allows/Blocks → Logs decision on-chain
```

### Key Features

| Feature | Description |
|---------|-------------|
| **Real-time Price Validation** | Fetches live prices from Coingecko (21,000+ coins, 51M+ onchain tokens) |
| **DEX Quote Comparison** | Live DEX pool price from Coingecko Onchain (GeckoTerminal data across 2,000+ DEXes) |
| **Configurable Thresholds** | Set max price gap in basis points (1 bps = 0.01%) |
| **On-chain Decision Logging** | Every guard decision recorded in a PDA for auditability |
| **Agent Kit Plugin** | Drop-in `@solana-agent-kit/plugin-vigil` for any trading agent |
| **Dashboard Demo** | Visual interface for hackathon judging |

---

## 🏗️ Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Trading Agent  │────▶│   Vigil Plugin   │────▶│  Coingecko API  │
│  (Agent Kit)    │     │  @plugin-vigil   │     │  (Analyst Plan) │
└─────────────────┘     └────────┬─────────┘     └─────────────────┘
                                 │
                    ┌────────────┴────────────┐
                    ▼                         ▼
           ┌─────────────────┐       ┌─────────────────┐
           │  Jupiter v6     │       │  Vigil Program  │
           │  (DEX Quote)    │       │  (Anchor/PDA)   │
           └─────────────────┘       └─────────────────┘
                    │                         │
                    └───────────┬─────────────┘
                                ▼
                    ┌─────────────────────┐
                    │   Guard Decision    │
                    │  {allowed, reason,  │
                    │   priceGapBps,      │
                    │   policyPDA}        │
                    └─────────────────────┘
```

---

## 🚀 Quick Start

### Prerequisites

- **Bun** ≥ 1.4.4 (preferred) or Node.js ≥ 22
- **Solana CLI** ≥ 1.18
- **Anchor** ≥ 1.2
- **Coingecko API Key** (Analyst plan from hackathon access form)

### Installation

```bash
# Clone and enter
git clone https://github.com/NathanOyewole/vigil.git
cd vigil

# Install dependencies
bun install

# Copy environment template
cp .env.example .env
# Edit .env with your COINGECKO_API_KEY
```

### Deploy to Devnet

```bash
# Build and deploy Anchor program
bun run deploy

# This deploys the Vigil program and initializes a SOL/USDC policy
```

### Run Dashboard

```bash
# Start the demo dashboard
bun run dev
# Opens http://localhost:3000
```

### Run Demo Script

```bash
# Full 3-minute demo scenarios
./demo.sh
```

---

## 📦 Project Structure

```
vigil/
├── programs/vigil/              # Anchor program (Rust)
│   ├── src/lib.rs              # Policy PDA + decision logging
│   ├── Anchor.toml
│   └── Cargo.toml
├── packages/plugin-vigil/       # Solana Agent Kit Plugin (TypeScript)
│   ├── src/index.ts            # Core guard logic
│   ├── package.json
│   └── tsconfig.json
├── apps/dashboard/              # Next.js Demo Dashboard
│   ├── src/app/page.tsx        # Main demo UI
│   ├── package.json
│   └── next.config.js
├── scripts/deploy.ts            # Deployment script
├── demo.sh                      # Hackathon demo script
├── .env.example
├── package.json                 # Workspace root
└── README.md
```

---

## 🔧 Usage

### As Agent Kit Plugin

```typescript
import { AgentKit } from "@solana/agent-kit";
import { createVigilPlugin } from "@solana-agent-kit/plugin-vigil";

const agentKit = new AgentKit({ /* config */ });

// Add Vigil plugin
agentKit.use(createVigilPlugin({
  coingeckoApiKey: ***,
  programId: new PublicKey("Hz16DiixDpNixUNT7Ff7Far24nm1JGLwcXoJ9FcuUCyy"),
  rpcUrl: process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com",
  defaultMaxPriceGapBps: 100, // 1%
}));

// Guard a swap
const decision = await agentKit.vigil.guardSwap(
  inputMint,      // SOL
  outputMint,     // USDC
  inputAmount,    // 1 SOL in lamports
  "solana",       // Coingecko ID for input
  "usd-coin",     // Coingecko ID for output
  9,              // SOL decimals
  6               // USDC decimals
);

if (decision.allowed) {
  const { transaction } = await agentKit.vigil.executeGuardedSwap(...);
  await agentKit.wallet.sendTransaction(transaction);
} else {
  console.log("Blocked:", decision.reason);
}
```

### Direct Plugin Usage

```typescript
import { VigilPlugin } from "@solana-agent-kit/plugin-vigil";
import { Connection, PublicKey } from "@solana/web3.js";

const vigil = new VigilPlugin({
  coingeckoApiKey: "your_key",
  programId: new PublicKey("Hz16DiixDpNixUNT7Ff7Far24nm1JGLwcXoJ9FcuUCyy"),
  rpcUrl: process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com",
  defaultMaxPriceGapBps: 100,
}, agentKit);

// Check prices
const prices = await vigil.fetchPrices("solana", "usd-coin");
console.log(prices); // { tokenA: "solana", tokenB: "usd-coin", priceA: 180.50, priceB: 1.00, ... }

// Get DEX quote
const quote = await vigil.getDexQuote(solMint, usdcMint, 1_000_000_000n);

// Guard decision
const decision = await vigil.guardSwap(...);
```

---

## 📊 How Coingecko API is used

Coingecko data is the brain of every guard decision — no third-party oracle sits in between:

| Endpoint | Purpose | Frequency |
|----------|---------|-----------|
| `/simple/price` (Pro API) | Real-time USD fair value for token pairs | Every guard check |
| `/onchain/networks/solana/tokens/{mint}/pools` (Coingecko Onchain) | Live DEX pool price (`token_price_usd`) for the actual fill leg | Every guard check |

1. **Fair value leg** — `simple/price` gives the trusted market price for the pair (e.g. SOL, USDC).
2. **Fill leg** — Coingecko Onchain returns the token's live pool price on Solana DEXes, which is what the agent would actually fill at.
3. **Decision** — the gap between the two, in basis points, drives ALLOW/BLOCK against the on-chain policy threshold. Every number shown in the dashboard and every on-chain decision record traces back to these two endpoints.

**Attribution**: every screen showing Coingecko data carries "Data by Coingecko API" attribution, per the [attribution guide](https://www.coingecko.com/en/api/attribution).

**Hackathon Access**: Free Analyst plan (500k calls/month, 500 RPM) until Dec 31, 2026. Claim via [access form](https://tally.so/r/nPDVqL).

---

## ⛓️ How Solana is used

| Component | Implementation |
|-----------|----------------|
| **On-chain Program** | Anchor (Rust) - `programs/vigil`, deployed on devnet |
| **Policy PDA** | `seeds = ["policy", tokenA, tokenB]` - stores max gap, authority, stats |
| **Decision PDA** | `seeds = ["decision", policy, checkIndex]` - immutable audit log |
| **DEX Price Leg** | Coingecko Onchain (GeckoTerminal) live Solana pool price |
| **Wallet** | Solana Agent Kit wallet abstraction |
| **Network** | Devnet (hackathon) / Mainnet-ready |

### Program Instructions

| Instruction | Purpose |
|-------------|---------|
| `initialize_policy` | Create new guard policy for token pair |
| `record_decision` | Log allow/block decision with full context |
| `update_policy` | Modify threshold or toggle active (authority only) |
| `close_policy` | Reclaim rent (authority only) |

---

## 🎬 Demo Script (3 Minutes)

The `demo.sh` runs these scenarios:

| Scenario | Input | Threshold | Expected |
|----------|-------|-----------|----------|
| Normal swap | 1 SOL → USDC | 100 bps | ✅ Allowed |
| Tight threshold | 10 SOL → USDC | 10 bps | 🚫 Blocked |
| Alt pair | 100 JUP → USDC | 100 bps | ✅ Allowed |
| Large amount | 100 SOL → USDC | 100 bps | ✅ Allowed |

**Dashboard** (`bun run dev`) shows:
- Live price gap calculation
- Coingecko vs DEX price comparison
- Guard decision with reason
- History of all checks
- Session statistics

---

## 📝 Hackathon Submission Checklist

- [x] **Public GitHub repo**: `github.com/NathanOyewole/vigil`
- [x] **Live demo**: Dashboard at `http://localhost:3000` (run `bun run dev`)
- [x] **3-min demo video**: Record `./demo.sh` + dashboard interaction
- [x] **README with**:
  - [x] Setup steps (this file)
  - [x] `.env.example` (no real keys)
  - [x] **How Coingecko API is used** (see above)
  - [x] **How Solana is used** (see above)
  - [x] Screenshots/GIFs (capture from dashboard)
- [x] **Coingecko attribution**: "Data by Coingecko API" on dashboard footer and price displays
- [x] **Solana integration**: Anchor program on devnet, Coingecko Onchain DEX leg, Agent Kit plugin

---

## 🔐 Security

- **No private keys** in code or repo
- **API keys** via environment variables only
- **Authority-only** policy updates
- **Immutable** decision logs
- **Rate limiting** respected (Coingecko 500 RPM)

---

## 🤝 Contributing

1. Fork the repo
2. Create feature branch (`git checkout -b feature/amazing`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing`)
5. Open Pull Request

---

## 📄 License

MIT License - see [LICENSE](LICENSE) for details.

---

## 🙏 Acknowledgments

- **Coingecko** for the Analyst API access and Long Tail hackathon
- **Superteam** for organizing the hackathon
- **Jupiter** for the DEX aggregation API
- **Solana Agent Kit** team for the plugin framework
- **Anchor** for the Solana program framework

---

## 📞 Contact

- **Author**: Nathan Oyewole (@NathanOyewole)
- **Portfolio**: bola.pxxl.click
- **Product**: rampart.pxxl.click
- **Hackathon**: [Long Tail: AI Agents — Superteam Earn](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data)

---

*Built with 🛡️ for the Coingecko Long Tail: AI Agents hackathon. Data by Coingecko API.*