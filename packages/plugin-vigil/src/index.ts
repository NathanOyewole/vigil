import { PublicKey, Connection, Transaction, VersionedTransaction } from "@solana/web3.js";
import { AgentKit, Wallet } from "@solana/agent-kit";

export interface VigilConfig {
  coingeckoApiKey: string;
  programId: PublicKey;
  rpcUrl: string;
  defaultMaxPriceGapBps: number; // basis points, e.g., 100 = 1%
}

export interface PriceData {
  tokenA: string; // Coingecko ID
  tokenB: string; // Coingecko ID
  priceA: number; // USD price
  priceB: number; // USD price
  timestamp: number;
}

export interface SwapQuote {
  inputMint: PublicKey;
  outputMint: PublicKey;
  inputAmount: bigint;
  outputAmount: bigint;
  priceImpactPct: number;
}

export interface GuardDecision {
  allowed: boolean;
  reason: string;
  priceGapBps: number;
  coingeckoPrice: PriceData;
  dexQuote: SwapQuote;
  policyAddress?: PublicKey;
  decisionAddress?: PublicKey;
}

export interface PolicyParams {
  tokenA: PublicKey;
  tokenB: PublicKey;
  maxPriceGapBps: number;
  authority: PublicKey;
}

const COINGECKO_BASE = "https://pro-api.coingecko.com/api/v3";

export class VigilPlugin {
  private config: VigilConfig;
  private connection: Connection;
  private agentKit: AgentKit;
  private policyCache: Map<string, PublicKey> = new Map();

  constructor(config: VigilConfig, agentKit: AgentKit) {
    this.config = config;
    this.connection = new Connection(config.rpcUrl, "confirmed");
    this.agentKit = agentKit;
  }

  /**
   * Fetch real-time prices from Coingecko
   */
  async fetchPrices(tokenAId: string, tokenBId: string): Promise<PriceData> {
    const url = `${COINGECKO_BASE}/simple/price?ids=${tokenAId},${tokenBId}&vs_currencies=usd&precision=8`;
    
    const response = await fetch(url, {
      headers: {
        "x-cg-pro-api-key": this.config.coingeckoApiKey,
        "accept": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Coingecko API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    
    return {
      tokenA: tokenAId,
      tokenB: tokenBId,
      priceA: data[tokenAId]?.usd ?? 0,
      priceB: data[tokenBId]?.usd ?? 0,
      timestamp: Date.now(),
    };
  }

  /**
   * Get a DEX quote (Jupiter/Raydium/Orca) for a swap
   */
  async getDexQuote(
    inputMint: PublicKey,
    outputMint: PublicKey,
    amount: bigint,
    slippageBps: number = 50
  ): Promise<SwapQuote> {
    // Use Jupiter v6 quote API
    const url = `https://quote-api.jup.ag/v6/quote?inputMint=${inputMint.toBase58()}&outputMint=${outputMint.toBase58()}&amount=${amount.toString()}&slippageBps=${slippageBps}`;
    
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Jupiter quote error: ${response.status}`);
    }

    const data = await response.json();
    
    return {
      inputMint,
      outputMint,
      inputAmount: BigInt(data.inAmount),
      outputAmount: BigInt(data.outAmount),
      priceImpactPct: data.priceImpactPct || 0,
    };
  }

  /**
   * Calculate price gap between Coingecko and DEX quote in basis points
   */
  calculatePriceGapBps(
    coingeckoPrice: PriceData,
    dexQuote: SwapQuote,
    tokenADecimals: number,
    tokenBDecimals: number
  ): number {
    // Coingecko prices are in USD
    // DEX quote gives outputAmount for inputAmount
    
    const coingeckoRate = coingeckoPrice.priceA / coingeckoPrice.priceB; // tokenA per tokenB in USD
    
    // DEX rate: how much tokenB you get for 1 tokenA
    const dexRate = Number(dexQuote.outputAmount) / 10 ** tokenBDecimals / 
                    (Number(dexQuote.inputAmount) / 10 ** tokenADecimals);
    
    // Price gap in basis points
    const gap = Math.abs((dexRate - coingeckoRate) / coingeckoRate) * 10000;
    
    return Math.round(gap);
  }

  /**
   * Get or create a policy PDA for a token pair
   */
  async getOrCreatePolicy(params: PolicyParams): Promise<PublicKey> {
    const cacheKey = `${params.tokenA.toBase58()}-${params.tokenB.toBase58()}`;
    
    if (this.policyCache.has(cacheKey)) {
      return this.policyCache.get(cacheKey)!;
    }

    const [policyPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("policy"), params.tokenA.toBuffer(), params.tokenB.toBuffer()],
      this.config.programId
    );

    // Check if policy exists
    const account = await this.connection.getAccountInfo(policyPda);
    
    if (!account) {
      // Create new policy via CPI
      const tx = new Transaction().add(
        // This would be the initialize_policy instruction
        // For now, we'll assume it's created separately
      );
      // In production, you'd send this via agentKit
      console.log(`Policy needs to be created at ${policyPda.toBase58()}`);
    }

    this.policyCache.set(cacheKey, policyPda);
    return policyPda;
  }

  /**
   * Core guard function - checks if a swap should be allowed
   */
  async guardSwap(
    inputMint: PublicKey,
    outputMint: PublicKey,
    inputAmount: bigint,
    tokenAId: string,
    tokenBId: string,
    tokenADecimals: number,
    tokenBDecimals: number,
    maxPriceGapBps?: number
  ): Promise<GuardDecision> {
    const gapThreshold = maxPriceGapBps ?? this.config.defaultMaxPriceGapBps;

    // Fetch Coingecko prices
    const coingeckoPrice = await this.fetchPrices(tokenAId, tokenBId);
    
    // Get DEX quote
    const dexQuote = await this.getDexQuote(inputMint, outputMint, inputAmount);

    // Calculate price gap
    const priceGapBps = this.calculatePriceGapBps(
      coingeckoPrice,
      dexQuote,
      tokenADecimals,
      tokenBDecimals
    );

    const allowed = priceGapBps <= gapThreshold;
    const reason = allowed
      ? `Price gap ${priceGapBps} bps within threshold ${gapThreshold} bps`
      : `Price gap ${priceGapBps} bps exceeds threshold ${gapThreshold} bps`;

    // Get policy PDA
    const policyAddress = await this.getOrCreatePolicy({
      tokenA: inputMint,
      tokenB: outputMint,
      maxPriceGapBps: gapThreshold,
      authority: this.agentKit.wallet.publicKey,
    });

    // Record decision on-chain (in production)
    // For now, return the decision without on-chain recording
    return {
      allowed,
      reason,
      priceGapBps,
      coingeckoPrice,
      dexQuote,
      policyAddress,
    };
  }

  /**
   * Execute a guarded swap - only proceeds if guard allows
   */
  async executeGuardedSwap(
    inputMint: PublicKey,
    outputMint: PublicKey,
    inputAmount: bigint,
    tokenAId: string,
    tokenBId: string,
    tokenADecimals: number,
    tokenBDecimals: number,
    maxPriceGapBps?: number
  ): Promise<{ decision: GuardDecision; transaction?: VersionedTransaction }> {
    const decision = await this.guardSwap(
      inputMint,
      outputMint,
      inputAmount,
      tokenAId,
      tokenBId,
      tokenADecimals,
      tokenBDecimals,
      maxPriceGapBps
    );

    if (!decision.allowed) {
      return { decision };
    }

    // Get Jupiter swap transaction
    const quoteUrl = `https://quote-api.jup.ag/v6/quote?inputMint=${inputMint.toBase58()}&outputMint=${outputMint.toBase58()}&amount=${inputAmount.toString()}&slippageBps=50`;
    const quoteResponse = await fetch(quoteUrl);
    const quoteData = await quoteResponse.json();

    const swapUrl = "https://quote-api.jup.ag/v6/swap";
    const swapResponse = await fetch(swapUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quoteResponse: quoteData,
        userPublicKey: this.agentKit.wallet.publicKey.toBase58(),
        wrapAndUnwrapSol: true,
      }),
    });

    const swapData = await swapResponse.json();
    
    if (swapData.swapTransaction) {
      const transaction = VersionedTransaction.deserialize(
        Buffer.from(swapData.swapTransaction, "base64")
      );
      return { decision, transaction };
    }

    throw new Error("Failed to get swap transaction");
  }

  /**
   * Get guard statistics for a policy
   */
  async getPolicyStats(tokenA: PublicKey, tokenB: PublicKey): Promise<{
    totalChecks: number;
    blockedCount: number;
    allowedCount: number;
    blockRate: number;
  } | null> {
    const [policyPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("policy"), tokenA.toBuffer(), tokenB.toBuffer()],
      this.config.programId
    );

    const account = await this.connection.getAccountInfo(policyPda);
    if (!account) return null;

    // In production, deserialize the account data
    // For now, return mock data
    return {
      totalChecks: 0,
      blockedCount: 0,
      allowedCount: 0,
      blockRate: 0,
    };
  }
}

/**
 * Factory function to create Vigil plugin for AgentKit
 */
export function createVigilPlugin(config: VigilConfig) {
  return (agentKit: AgentKit) => {
    const vigil = new VigilPlugin(config, agentKit);
    
    // Extend agentKit with vigil methods
    return {
      name: "vigil",
      methods: {
        guardSwap: vigil.guardSwap.bind(vigil),
        executeGuardedSwap: vigil.executeGuardedSwap.bind(vigil),
        fetchPrices: vigil.fetchPrices.bind(vigil),
        getDexQuote: vigil.getDexQuote.bind(vigil),
        getPolicyStats: vigil.getPolicyStats.bind(vigil),
      },
    };
  };
}

export default VigilPlugin;