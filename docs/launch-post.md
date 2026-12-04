# Vigil — Launch Post (X thread)

**Main tweet:**

Your trading agent just got rugged by a bad fill and you can't even tell.

Built Vigil for the @coingecko_api × @superteam Long Tail hackathon (AI Agents track):

an on-chain price guard that checks every swap quote against Coingecko's live market price BEFORE your agent signs.

🧵👇

**Tweet 2:**

The problem: DEX quotes lie. Thin liquidity, sandwiches, manipulated pools — your agent's "best route" can be 3% off market and it'll still sign.

Vigil pulls the real price from Coingecko, compares, and blocks the trade if the gap breaks your policy. Simple as that.

**Tweet 3:**

How it works:

1. Agent wants to swap
2. Vigil fetches fair value → Coingecko /simple/price
3. Grabs live DEX pool price → Coingecko Onchain (2,000+ DEXes of GeckoTerminal data)
4. Gap in bps vs your threshold → ALLOW or BLOCK
5. Decision written to an immutable on-chain audit log

**Tweet 4:**

Not just an off-chain check. Vigil is a deployed Solana program (devnet, Anchor):

- Policy PDA holds your max price gap + authority
- Every decision is a PDA — immutable, auditable, no "trust me bro"
- Ships as a @solana_agent_kit plugin: drop into any trading agent

**Tweet 5:**

Shipped in ~10 days:

✅ Anchor program live on devnet
✅ Policy + decision PDAs recording real guard checks
✅ Dashboard with live ALLOW/BLOCK demos
✅ Fully open source

Repo: https://github.com/NathanOyewole/vigil

Data by Coingecko API 🟢

**Alt short version (single tweet if you prefer):**

Your trading agent can't tell a good fill from a sandwich. Vigil can.

On-chain price guard for Solana agents: every swap quote checked against Coingecko's live market price, bad fills blocked, every decision logged on-chain.

Built for @coingecko_api × @superteam AI Agents track 🛡️

https://github.com/NathanOyewole/vigil
