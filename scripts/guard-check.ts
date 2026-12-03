/**
 * Vigil guard-check runner.
 *
 * Flow: Coingecko price -> Jupiter DEX quote -> price gap (bps) -> allow/block
 *       -> record decision on-chain (record_decision ix on the Vigil program).
 *
 * Usage:
 *   bun run scripts/guard-check.ts init                     # initialize SOL/USDC policy (100 bps)
 *   bun run scripts/guard-check.ts check <amount> <bps>     # one guard check, e.g. check 1 100
 *   bun run scripts/guard-check.ts state                    # dump on-chain policy state
 *   bun run scripts/guard-check.ts demo                     # 3 checks: allow / block / allow
 */
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { homedir } from "os";

// ---- Config ---------------------------------------------------------------

const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID ||
    "Hz16DiixDpNixUNT7Ff7Far24nm1JGLwcXoJ9FcuUCyy"
);

const SOL_MINT = new PublicKey("So11111111111111111111111111111111111111112");
const USDC_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const SOL_DECIMALS = 9;
const USDC_DECIMALS = 6;
const SOL_CG_ID = "solana";
const USDC_CG_ID = "usd-coin";

const RPC_URL =
  process.env.RPC_URL ||
  process.env.NEXT_PUBLIC_RPC_URL ||
  "https://api.devnet.solana.com";

const CG_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const CG_PUBLIC_BASE = "https://api.coingecko.com/api/v3";
const CG_KEY = process.env.COINGECKO_API_KEY || "";

const JUP_QUOTE_URLS = [
  "https://quote-api.jup.ag/v6/quote",
  "https://lite-api.jup.ag/swap/v1/quote",
];

const [policyPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("policy"), SOL_MINT.toBuffer(), USDC_MINT.toBuffer()],
  PROGRAM_ID
);

// ---- Anchor ix helpers -----------------------------------------------------

function disc(name: string): Buffer {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

function encodeArgs(...parts: Buffer[]): Buffer {
  return Buffer.concat(parts);
}

const u64 = (n: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
};
const u16 = (n: number) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
};
const pk = (p: PublicKey) => p.toBuffer();
const str = (s: string) => {
  const len = Buffer.alloc(4);
  len.writeUInt32LE(Buffer.byteLength(s));
  return Buffer.concat([len, Buffer.from(s, "utf8")]);
};
const bool = (b: boolean) => Buffer.from([b ? 1 : 0]);

function ixInitializePolicy(authority: PublicKey, gapBps: number) {
  return {
    keys: [
      { pubkey: policyPda, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    programId: PROGRAM_ID,
    data: encodeArgs(
      disc("initialize_policy"),
      pk(SOL_MINT),
      pk(USDC_MINT),
      u16(gapBps),
      pk(authority)
    ),
  };
}

function ixRecordDecision(
  authority: PublicKey,
  totalChecks: bigint,
  d: {
    swapAmountA: bigint;
    swapAmountB: bigint;
    cgPriceA: bigint;
    cgPriceB: bigint;
    dexQuoteA: bigint;
    dexQuoteB: bigint;
    allowed: boolean;
    reason: string;
  }
) {
  const [decisionPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("decision"),
      policyPda.toBuffer(),
      u64(totalChecks),
    ],
    PROGRAM_ID
  );
  return {
    keys: [
      { pubkey: policyPda, isSigner: false, isWritable: true },
      { pubkey: decisionPda, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    programId: PROGRAM_ID,
    data: encodeArgs(
      disc("record_decision"),
      u64(d.swapAmountA),
      u64(d.swapAmountB),
      u64(d.cgPriceA),
      u64(d.cgPriceB),
      u64(d.dexQuoteA),
      u64(d.dexQuoteB),
      bool(d.allowed),
      str(d.reason)
    ),
  };
}

// ---- On-chain state ---------------------------------------------------------

type PolicyState = {
  gapBps: number;
  isActive: boolean;
  totalChecks: number;
  blockedCount: number;
  allowedCount: number;
  lamports: number;
};

async function readPolicy(connection: Connection): Promise<PolicyState | null> {
  const info = await connection.getAccountInfo(policyPda);
  if (!info) return null;
  const d = info.data;
  // layout: 8 disc | token_a 32 | token_b 32 | gap u16 | authority 32 |
  //         is_active 1 | total u64 | blocked u64 | allowed u64 | bump 1
  return {
    gapBps: d.readUInt16LE(72),
    isActive: d[106] === 1,
    totalChecks: Number(d.readBigUInt64LE(107)),
    blockedCount: Number(d.readBigUInt64LE(115)),
    allowedCount: Number(d.readBigUInt64LE(123)),
    lamports: info.lamports,
  };
}

// ---- Off-chain data ---------------------------------------------------------

async function fetchCgPrices(): Promise<{ priceA: number; priceB: number }> {
  const bases = CG_KEY ? [CG_PRO_BASE, CG_PUBLIC_BASE] : [CG_PUBLIC_BASE];
  const headers: Record<string, string> = {
    accept: "application/json",
    ...(CG_KEY ? { "x-cg-pro-api-key": CG_KEY } : {}),
  };
  let lastErr: unknown;
  for (const base of bases) {
    try {
      const url = `${base}/simple/price?ids=${SOL_CG_ID},${USDC_CG_ID}&vs_currencies=usd&precision=8`;
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`Coingecko ${res.status} ${res.statusText}`);
      const data = await res.json();
      const priceA = data[SOL_CG_ID]?.usd;
      const priceB = data[USDC_CG_ID]?.usd;
      if (!priceA || !priceB) throw new Error(`Missing price in response: ${JSON.stringify(data)}`);
      return { priceA, priceB };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

/**
 * DEX quote via Coingecko Onchain (GeckoTerminal) DEX prices.
 * Sandbox fallback: Jupiter's API is not reachable from here, so we price the
 * swap against the live SOL/USDC DEX pool price instead. The plugin
 * (packages/plugin-vigil) still uses Jupiter for real swaps in production.
 * `skewPct` simulates a bad fill (quote worse than the live DEX price).
 */
async function fetchDexQuote(
  amountIn: bigint,
  skewPct = 0
): Promise<{ inAmount: bigint; outAmount: bigint; dexRate: number; pool: string; route: string }> {
  const url = `${CG_PRO_BASE}/onchain/networks/solana/tokens/${SOL_MINT.toBase58()}/pools?page=1`;
  const res = await fetch(url, {
    headers: { accept: "application/json", "x-cg-pro-api-key": CG_KEY },
  });
  if (!res.ok) throw new Error(`Coingecko onchain ${res.status} ${res.statusText}`);
  const data = await res.json();
  const pools: any[] = data?.data ?? [];
  const pool = pools.find(
    (p) =>
      /usdc/i.test(p?.attributes?.name || "") &&
      /sol(ana)?\b/i.test(p?.attributes?.name || "")
  ) ?? pools.find((p) => /usdc/i.test(p?.attributes?.name || ""));
  if (!pool) throw new Error(`No SOL/USDC pool found (${pools.length} pools)`);

  const a = pool.attributes;
  const dexRate = Number(a.base_token_price_quote_token); // USDC per SOL
  if (!dexRate) throw new Error(`Pool ${a.address} has no price`);

  // dexRate is human-unit USDC per SOL; convert to raw USDC units (6 dp)
  const solAmount = Number(amountIn) / 10 ** SOL_DECIMALS;
  const outAmount = BigInt(
    Math.round(solAmount * dexRate * 10 ** USDC_DECIMALS * (1 - skewPct / 100))
  );
  return {
    inAmount: amountIn,
    outAmount,
    dexRate,
    pool: a.address,
    route: `cg-onchain:${a.name}${skewPct ? ` [SIMULATED BAD FILL -${skewPct}%]` : ""}`,
  };
}

// ---- Guard ------------------------------------------------------------------

async function guard(
  connection: Connection,
  payer: Keypair,
  amountSol: number,
  thresholdBps: number,
  record: boolean,
  skewPct = 0
) {
  const amountIn = BigInt(Math.round(amountSol * 10 ** SOL_DECIMALS));

  console.log(`\n── Vigil guard check ─────────────────────────────`);
  console.log(
    `Swap: ${amountSol} SOL → USDC | threshold ${thresholdBps} bps${
      skewPct ? ` | quote skewed -${skewPct}%` : ""
    }`
  );

  const { priceA, priceB } = await fetchCgPrices();
  console.log(`Coingecko: SOL $${priceA} | USDC $${priceB}`);

  const quote = await fetchDexQuote(amountIn, skewPct);
  console.log(
    `DEX quote: ${Number(quote.inAmount) / 1e9} SOL → ${
      Number(quote.outAmount) / 1e6
    } USDC [${quote.route}]`
  );

  const cgRate = priceA / priceB; // USDC per SOL (fair value)
  const fillRate =
    Number(quote.outAmount) / 10 ** USDC_DECIMALS /
    (Number(quote.inAmount) / 10 ** SOL_DECIMALS);
  const gapBps = Math.round((Math.abs(fillRate - cgRate) / cgRate) * 10000);
  const allowed = gapBps <= thresholdBps;

  console.log(
    `Fair value: ${cgRate.toFixed(4)} USDC/SOL | Fill: ${fillRate.toFixed(4)} USDC/SOL`
  );
  console.log(`Gap: ${gapBps} bps → ${allowed ? "✅ ALLOW" : "⛔ BLOCK"}`);

  if (record) {
    const policy = await readPolicy(connection);
    if (!policy) throw new Error("Policy not initialized — run: bun run scripts/guard-check.ts init");
    const reason = allowed
      ? `Gap ${gapBps} bps within threshold ${thresholdBps} bps`
      : `Gap ${gapBps} bps exceeds threshold ${thresholdBps} bps`;
    const ix = ixRecordDecision(payer.publicKey, BigInt(policy.totalChecks), {
      swapAmountA: quote.inAmount,
      swapAmountB: quote.outAmount,
      cgPriceA: BigInt(Math.round(priceA * 1e8)),
      cgPriceB: BigInt(Math.round(priceB * 1e8)),
      dexQuoteA: quote.inAmount,
      dexQuoteB: quote.outAmount,
      allowed,
      reason,
    });
    const sig = await sendAndConfirmTransaction(
      connection,
      new Transaction().add(ix),
      [payer]
    );
    console.log(`Decision recorded on-chain: ${sig}`);
  }

  return { gapBps, allowed, thresholdBps };
}

// ---- Main ---------------------------------------------------------------------

async function main() {
  const [, , cmd, ...args] = process.argv;
  const connection = new Connection(RPC_URL, "confirmed");

  const walletPath = (process.env.WALLET_PATH || `${homedir()}/.config/solana/id.json`).replace(/^~(?=\/|$)/, homedir());
  const wallet = Keypair.fromSecretKey(
    new Uint8Array(JSON.parse(readFileSync(walletPath, "utf8")))
  );

  if (cmd === "init") {
    const gapBps = args[0] ? parseInt(args[0]) : 100;
    const existing = await readPolicy(connection);
    if (existing) {
      console.log(`Policy already exists: ${policyPda.toBase58()}`, existing);
      return;
    }
    const sig = await sendAndConfirmTransaction(
      connection,
      new Transaction().add(ixInitializePolicy(wallet.publicKey, gapBps)),
      [wallet]
    );
    console.log(`Policy initialized: ${policyPda.toBase58()} (gap ${gapBps} bps)`);
    console.log(`Tx: ${sig}`);
    console.log("State:", await readPolicy(connection));
    return;
  }

  if (cmd === "check") {
    const amount = parseFloat(args[0] || "1");
    const bps = args[1] ? parseInt(args[1]) : 100;
    const skew = args[2] ? parseFloat(args[2]) : 0;
    await guard(connection, wallet, amount, bps, true, skew);
    return;
  }

  if (cmd === "state") {
    const state = await readPolicy(connection);
    if (!state) {
      console.log("No policy account found.");
      return;
    }
    console.log(`Policy: ${policyPda.toBase58()}`);
    console.log(JSON.stringify(state, null, 2));
    return;
  }

  if (cmd === "demo") {
    // 3 scenarios: allow (normal threshold), block (absurdly tight), allow again
    const state0 = await readPolicy(connection);
    if (!state0) {
      console.log("Initializing policy first…");
      const sig = await sendAndConfirmTransaction(
        connection,
        new Transaction().add(ixInitializePolicy(wallet.publicKey, 100)),
        [wallet]
      );
      console.log(`Policy initialized: ${policyPda.toBase58()} tx=${sig}`);
    }
    await guard(connection, wallet, 1, 100, true, 0);    // good fill → allow
    await guard(connection, wallet, 1, 100, true, 3);    // simulated bad fill -3% → block
    await guard(connection, wallet, 2, 500, true, 0.05); // big threshold, tiny skew → allow
    console.log("\n── Final on-chain state ──");
    console.log(JSON.stringify(await readPolicy(connection), null, 2));
    return;
  }

  console.log(
    "Usage: bun run scripts/guard-check.ts <init|check|state|demo> [args]"
  );
  process.exit(1);
}

main().catch((e) => {
  console.error("FAILED:", e.message || e);
  process.exit(1);
});
