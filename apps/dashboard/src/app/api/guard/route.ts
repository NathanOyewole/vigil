import { NextRequest, NextResponse } from "next/server";

/**
 * Server-side Vigil guard check for the demo dashboard.
 * - Fair value: Coingecko simple/price (Analyst plan, key stays server-side)
 * - DEX leg: live Coingecko Onchain pool price (GeckoTerminal data) for the
 *   non-stablecoin token; the other leg uses its Coingecko USD price.
 * Production note: packages/plugin-vigil uses Jupiter for actual swap quotes;
 * this endpoint powers the dashboard in environments where Jupiter's API is
 * not reachable.
 */

const CG_PRO = "https://pro-api.coingecko.com/api/v3";
const CG_KEY = process.env.COINGECKO_API_KEY || "";
const STABLES = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

export async function POST(req: NextRequest) {
  try {
    const {
      inputMint,
      outputMint,
      amount, // raw input amount, bigint string
      inputDecimals,
      outputDecimals,
      inputCgId,
      outputCgId,
    } = await req.json();

    if (!CG_KEY)
      return NextResponse.json({ error: "COINGECKO_API_KEY not configured on server" }, { status: 500 });

    const headers = { accept: "application/json", "x-cg-pro-api-key": CG_KEY };

    // 1) Fair value
    const priceRes = await fetch(
      `${CG_PRO}/simple/price?ids=${inputCgId},${outputCgId}&vs_currencies=usd&precision=8`,
      { headers }
    );
    if (!priceRes.ok) throw new Error(`Coingecko price ${priceRes.status}`);
    const priceData = await priceRes.json();
    const priceA = priceData[inputCgId]?.usd || 0;
    const priceB = priceData[outputCgId]?.usd || 0;
    if (!priceA || !priceB) throw new Error("Missing Coingecko price");

    // 2) Live DEX price for the non-stablecoin leg
    const probeMint = STABLES.has(inputMint) ? outputMint : inputMint;
    const poolsRes = await fetch(
      `${CG_PRO}/onchain/networks/solana/tokens/${probeMint}/pools?page=1`,
      { headers }
    );
    if (!poolsRes.ok) throw new Error(`Coingecko onchain ${poolsRes.status}`);
    const pools: any[] = (await poolsRes.json())?.data ?? [];
    const pool = pools.find((p) => /usdc/i.test(p.attributes?.name || "")) ?? pools[0];
    if (!pool) throw new Error("No DEX pool found");
    const attrs = pool.attributes;
    // token_price_usd is the queried token's own live price in this pool
    const probePriceUsd = Number(attrs.token_price_usd);
    if (!probePriceUsd) throw new Error("Pool has no USD price");

    // 3) DEX rate: output units per input unit
    const inputDexUsd = probeMint === inputMint ? probePriceUsd : priceA;
    const outputUsd = probeMint === outputMint ? probePriceUsd : priceB;
    const dexRate = inputDexUsd / outputUsd;

    const inRaw = BigInt(amount);
    const inHuman = Number(inRaw) / 10 ** inputDecimals;
    const outRaw = BigInt(Math.round(inHuman * dexRate * 10 ** outputDecimals));

    const coingeckoRate = priceA / priceB;
    const priceGapBps = Math.round(Math.abs((dexRate - coingeckoRate) / coingeckoRate) * 10000);

    return NextResponse.json({
      priceGapBps,
      coingeckoPrice: { tokenA: priceA, tokenB: priceB },
      dexQuote: {
        inputAmount: inRaw.toString(),
        outputAmount: outRaw.toString(),
        priceImpactPct: 0,
      },
      pool: attrs.address,
      poolName: attrs.name,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Guard check failed" },
      { status: 500 }
    );
  }
}
