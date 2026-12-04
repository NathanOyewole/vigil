"use client";

import { useState, useEffect } from "react";
import { Shield, CheckCircle, XCircle, AlertTriangle, Loader2, Zap, Link2, Terminal } from "lucide-react";
import { Connection, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";

interface Token {
  symbol: string;
  name: string;
  coingeckoId: string;
  mint: string;
  decimals: number;
  logo: string;
}

const TOKENS: Token[] = [
  {
    symbol: "SOL",
    name: "Solana",
    coingeckoId: "solana",
    mint: "So11111111111111111111111111111111111111112",
    decimals: 9,
    logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png",
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    coingeckoId: "usd-coin",
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    decimals: 6,
    logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png",
  },
  {
    symbol: "USDT",
    name: "Tether",
    coingeckoId: "tether",
    mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    decimals: 6,
    logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB/logo.png",
  },
  {
    symbol: "JUP",
    name: "Jupiter",
    coingeckoId: "jupiter-exchange-solana",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFjSYbKedZNsDvCN",
    decimals: 6,
    logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/JUPyiwrYJFskUPiHa7hkeR8VUtAeFjSYbKedZNsDvCN/logo.png",
  },
];

interface GuardResult {
  allowed: boolean;
  reason: string;
  priceGapBps: number;
  coingeckoPrice: {
    tokenA: number;
    tokenB: number;
  };
  dexQuote: {
    inputAmount: string;
    outputAmount: string;
    priceImpactPct: number;
  };
  timestamp: number;
}

export default function VigilDashboard() {
  const [inputToken, setInputToken] = useState<Token>(TOKENS[0]);
  const [outputToken, setOutputToken] = useState<Token>(TOKENS[1]);
  const [amount, setAmount] = useState("1");
  const [maxGapBps, setMaxGapBps] = useState(100);
  const [result, setResult] = useState<GuardResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<GuardResult[]>([]);
  // All Solana RPC goes through the same-origin server proxy (/api/rpc).
  // The upstream RPC URL + key live server-side (SOLANA_RPC_URL) and are
  // never exposed to the browser.
  const rpcUrl = "/api/rpc";
  const [connection, setConnection] = useState<Connection | null>(null);
  const [badFill, setBadFill] = useState(false);

  useEffect(() => {
    const conn = new Connection(rpcUrl, "confirmed");
    setConnection(conn);
  }, [rpcUrl]);

  const swapTokens = () => {
    setInputToken(outputToken);
    setOutputToken(inputToken);
  };

  const runGuard = async () => {
    if (!connection || !amount) return;

    setLoading(true);
    setResult(null);

    try {
      const inputAmount = BigInt(Math.floor(parseFloat(amount) * 10 ** inputToken.decimals));

      // Server-side guard check (Coingecko pro fair value + live DEX pool price).
      // badFill simulates a hostile quote: 3% worse than the live DEX price.
      const res = await fetch("/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inputMint: inputToken.mint,
          outputMint: outputToken.mint,
          amount: inputAmount.toString(),
          inputDecimals: inputToken.decimals,
          outputDecimals: outputToken.decimals,
          inputCgId: inputToken.coingeckoId,
          outputCgId: outputToken.coingeckoId,
          badFill,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Guard check failed");

      let dexOutputAmount = BigInt(data.dexQuote.outputAmount);
      if (badFill) dexOutputAmount = (dexOutputAmount * 97n) / 100n; // -3% fill

      const coingeckoRate = data.coingeckoPrice.tokenA / data.coingeckoPrice.tokenB;
      const dexRate = Number(dexOutputAmount) / 10 ** outputToken.decimals /
                      (Number(data.dexQuote.inputAmount) / 10 ** inputToken.decimals);
      const priceGapBps = Math.round(Math.abs((dexRate - coingeckoRate) / coingeckoRate) * 10000);

      const allowed = priceGapBps <= maxGapBps;
      const reason = allowed
        ? `Price gap ${priceGapBps} bps within threshold ${maxGapBps} bps ✓`
        : `Price gap ${priceGapBps} bps EXCEEDS threshold ${maxGapBps} bps ✗${badFill ? " (simulated bad fill)" : ""}`;

      const guardResult: GuardResult = {
        allowed,
        reason,
        priceGapBps,
        coingeckoPrice: data.coingeckoPrice,
        dexQuote: {
          inputAmount: data.dexQuote.inputAmount,
          outputAmount: dexOutputAmount.toString(),
          priceImpactPct: data.dexQuote.priceImpactPct,
        },
        timestamp: Date.now(),
      };

      setResult(guardResult);
      setHistory((prev) => [guardResult, ...prev.slice(0, 9)]);
    } catch (error) {
      console.error("Guard check failed:", error);
      setResult({
        allowed: false,
        reason: `Error: ${error instanceof Error ? error.message : "Unknown error"}`,
        priceGapBps: 0,
        coingeckoPrice: { tokenA: 0, tokenB: 0 },
        dexQuote: { inputAmount: "0", outputAmount: "0", priceImpactPct: 0 },
        timestamp: Date.now(),
      });
    } finally {
      setLoading(false);
    }
  };

  const formatNumber = (num: number | string, decimals = 4) => {
    const n = typeof num === "string" ? parseFloat(num) : num;
    return n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  };

  const formatBps = (bps: number) => {
    return `${(bps / 100).toFixed(2)}%`;
  };

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-vigil-500 to-vigil-700 flex items-center justify-center">
                <Shield className="w-7 h-7 text-white" />
              </div>
              <span className="absolute -bottom-1 -right-1 w-4 h-4 bg-vigil-400 rounded-full border-2 border-dark-950 animate-pulse" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Vigil</h1>
              <p className="text-dark-400 text-sm">Swap Price Guard for Trading Agents</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-dark-400">
            <span className="flex items-center gap-1 px-3 py-1 bg-dark-800 rounded-full">
              <span className="w-2 h-2 bg-vigil-500 rounded-full animate-pulse" />
              DEVNET
            </span>
            <span className="font-mono text-xs text-dark-500">RPC proxied server-side</span>
          </div>
        </header>

        {/* Main Guard Interface */}
        <div className="grid md:grid-cols-3 gap-6">
          {/* Left: Swap Configuration */}
          <div className="md:col-span-2 space-y-6">
            <div className="bg-dark-900/50 border border-dark-700 rounded-2xl p-6">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <Zap className="w-5 h-5 text-vigil-500" />
                Swap Configuration
              </h2>
              
              <div className="space-y-4">
                {/* Token Pair Selector */}
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-dark-400 mb-2">FROM</label>
                    <select
                      value={inputToken.symbol}
                      onChange={(e) => setInputToken(TOKENS.find(t => t.symbol === e.target.value) || inputToken)}
                      className="w-full bg-dark-800 border border-dark-700 rounded-xl px-4 py-3 text-dark-50 focus:border-vigil-500 focus:outline-none focus:ring-1 focus:ring-vigil-500 appearance-none"
                    >
                      {TOKENS.map((t) => (
                        <option key={t.symbol} value={t.symbol}>
                          {t.symbol} - {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  
                  <button
                    onClick={swapTokens}
                    className="flex items-center justify-center self-end mb-6 px-3 py-2 bg-dark-800 border border-dark-700 rounded-xl hover:border-vigil-500 hover:bg-dark-700 transition-colors"
                    aria-label="Swap tokens"
                  >
                    <Link2 className="w-5 h-5 text-dark-400" />
                  </button>
                  
                  <div>
                    <label className="block text-xs font-medium text-dark-400 mb-2">TO</label>
                    <select
                      value={outputToken.symbol}
                      onChange={(e) => setOutputToken(TOKENS.find(t => t.symbol === e.target.value) || outputToken)}
                      className="w-full bg-dark-800 border border-dark-700 rounded-xl px-4 py-3 text-dark-50 focus:border-vigil-500 focus:outline-none focus:ring-1 focus:ring-vigil-500 appearance-none"
                    >
                      {TOKENS.map((t) => (
                        <option key={t.symbol} value={t.symbol}>
                          {t.symbol} - {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Amount Input */}
                <div>
                  <label className="block text-xs font-medium text-dark-400 mb-2">Amount ({inputToken.symbol})</label>
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-4 py-3 text-dark-50 focus:border-vigil-500 focus:outline-none focus:ring-1 focus:ring-vigil-500 font-mono text-lg"
                    placeholder="1.0"
                    step="0.01"
                    min="0.001"
                  />
                </div>

                {/* Threshold Slider */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-medium text-dark-400">Max Price Gap Threshold</label>
                    <span className="text-sm font-mono text-vigil-400">{formatBps(maxGapBps)} ({maxGapBps} bps)</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="500"
                    step="10"
                    value={maxGapBps}
                    onChange={(e) => setMaxGapBps(parseInt(e.target.value))}
                    className="w-full h-2 bg-dark-800 rounded-lg appearance-none accent-vigil-500"
                  />
                  <p className="text-xs text-dark-500 mt-1">Lower = stricter guard. 100 bps = 1% tolerance.</p>
                </div>

                {/* Bad fill toggle */}
                <label className="flex items-center justify-between bg-dark-800/50 border border-dark-700 rounded-xl px-4 py-3 cursor-pointer hover:border-dark-600">
                  <span className="text-sm text-dark-300">
                    Simulate bad fill
                    <span className="block text-xs text-dark-500">Quote 3% worse than live DEX price (demo of a hostile route)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={badFill}
                    onChange={(e) => setBadFill(e.target.checked)}
                    className="w-5 h-5 accent-vigil-500"
                  />
                </label>

                {/* Run Guard Button */}
                <button
                  onClick={runGuard}
                  disabled={loading}
                  className="w-full py-4 bg-gradient-to-r from-vigil-600 to-vigil-700 hover:from-vigil-500 hover:to-vigil-600 text-white font-semibold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Checking...
                    </>
                  ) : (
                    <>
                      <Shield className="w-5 h-5" />
                      Run Vigil Guard
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Result Display */}
            {result && (
              <div className={`bg-dark-900/50 border rounded-2xl p-6 ${result.allowed ? "border-vigil-500/30" : "border-red-500/30"}`}>
                <div className="flex items-start gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${
                    result.allowed ? "bg-vigil-500/20 text-vigil-400" : "bg-red-500/20 text-red-400"
                  }`}>
                    {result.allowed ? (
                      <CheckCircle className="w-7 h-7" />
                    ) : (
                      <XCircle className="w-7 h-7" />
                    )}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`text-lg font-semibold ${result.allowed ? "text-vigil-400" : "text-red-400"}`}>
                        {result.allowed ? "SWAP ALLOWED" : "SWAP BLOCKED"}
                      </span>
                      <span className="px-2 py-0.5 text-xs font-mono rounded bg-dark-800 text-dark-400">
                        {formatBps(result.priceGapBps)} gap
                      </span>
                    </div>
                    <p className="text-dark-300 mb-4">{result.reason}</p>
                    
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                      <div className="bg-dark-800/50 rounded-xl p-3">
                        <p className="text-dark-500 text-xs mb-1">Coingecko {inputToken.symbol}</p>
                        <p className="font-mono text-dark-50">${formatNumber(result.coingeckoPrice.tokenA, 6)}</p>
                      </div>
                      <div className="bg-dark-800/50 rounded-xl p-3">
                        <p className="text-dark-500 text-xs mb-1">Coingecko {outputToken.symbol}</p>
                        <p className="font-mono text-dark-50">${formatNumber(result.coingeckoPrice.tokenB, 6)}</p>
                      </div>
                      <div className="bg-dark-800/50 rounded-xl p-3">
                        <p className="text-dark-500 text-xs mb-1">DEX Quote</p>
                        <p className="font-mono text-dark-50">
                          {formatNumber(Number(result.dexQuote.outputAmount) / 10 ** outputToken.decimals, 4)} {outputToken.symbol}
                        </p>
                      </div>
                      <div className="bg-dark-800/50 rounded-xl p-3">
                        <p className="text-dark-500 text-xs mb-1">Price Impact</p>
                        <p className="font-mono text-dark-50">{result.dexQuote.priceImpactPct.toFixed(2)}%</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* History */}
            {history.length > 0 && (
              <div className="bg-dark-900/50 border border-dark-700 rounded-2xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <Terminal className="w-5 h-5 text-vigil-500" />
                    Guard History
                  </h2>
                  <span className="text-xs text-dark-500 font-mono">{history.length} checks</span>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {history.map((h, i) => (
                    <div
                      key={i}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl ${
                        h.allowed ? "bg-vigil-500/10" : "bg-red-500/10"
                      }`}
                    >
                      <div className={`w-2 h-2 rounded-full ${h.allowed ? "bg-vigil-500" : "bg-red-500"}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-dark-300 truncate">
                          {h.reason}
                        </p>
                        <p className="text-xs text-dark-500 font-mono">
                          {formatBps(h.priceGapBps)} gap • {new Date(h.timestamp).toLocaleTimeString()}
                        </p>
                      </div>
                      <span className={`text-xs font-medium px-2 py-0.5 rounded ${
                        h.allowed ? "bg-vigil-500/20 text-vigil-400" : "bg-red-500/20 text-red-400"
                      }`}>
                        {h.allowed ? "✓" : "✗"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Info Panel */}
          <div className="space-y-6">
            {/* How it Works */}
            <div className="bg-dark-900/50 border border-dark-700 rounded-2xl p-6">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <Shield className="w-5 h-5 text-vigil-500" />
                How Vigil Works
              </h2>
              <ol className="space-y-3 text-sm text-dark-300">
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-vigil-500/20 text-vigil-400 flex items-center justify-center text-xs font-bold flex-shrink-0">1</span>
                  <span>Agent requests a swap (e.g., SOL → USDC)</span>
                </li>
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-vigil-500/20 text-vigil-400 flex items-center justify-center text-xs font-bold flex-shrink-0">2</span>
                  <span>Vigil fetches live price from Coingecko API</span>
                </li>
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-vigil-500/20 text-vigil-400 flex items-center justify-center text-xs font-bold flex-shrink-0">3</span>
                  <span>Gets live DEX pool price from Coingecko Onchain</span>
                </li>
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-vigil-500/20 text-vigil-400 flex items-center justify-center text-xs font-bold flex-shrink-0">4</span>
                  <span>Compares prices → calculates gap in basis points</span>
                </li>
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-vigil-500/20 text-vigil-400 flex items-center justify-center text-xs font-bold flex-shrink-0">5</span>
                  <span>Allows if gap ≤ threshold, blocks if exceeded</span>
                </li>
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-vigil-500/20 text-vigil-400 flex items-center justify-center text-xs font-bold flex-shrink-0">6</span>
                  <span>Logs decision on-chain via Vigil program</span>
                </li>
              </ol>
            </div>

            {/* Coingecko Data */}
            <div className="bg-dark-900/50 border border-dark-700 rounded-2xl p-6">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <Link2 className="w-5 h-5 text-vigil-500" />
                Coingecko Data Sources
              </h2>
              <ul className="space-y-2 text-sm text-dark-300">
                <li className="flex gap-2">
                  <span className="w-1.5 h-1.5 mt-2 rounded-full bg-vigil-500 flex-shrink-0" />
                  <span>Simple Price endpoint (real-time)</span>
                </li>
                <li className="flex gap-2">
                  <span className="w-1.5 h-1.5 mt-2 rounded-full bg-vigil-500 flex-shrink-0" />
                  <span>Token metadata (ids, symbols, decimals)</span>
                </li>
                <li className="flex gap-2">
                  <span className="w-1.5 h-1.5 mt-2 rounded-full bg-vigil-500 flex-shrink-0" />
                  <span>21,000+ coins, 51M+ onchain tokens</span>
                </li>
                <li className="flex gap-2">
                  <span className="w-1.5 h-1.5 mt-2 rounded-full bg-vigil-500 flex-shrink-0" />
                  <span>Analyst plan: 500k calls, 500 RPM</span>
                </li>
              </ul>
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 mt-4 px-3 py-1.5 rounded-full bg-dark-800/80 border border-dark-700 text-xs text-dark-400 hover:text-vigil-400 hover:border-vigil-500/40 transition-colors"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#8DC63F]" />
                Data by Coingecko API
              </a>
            </div>

            {/* Solana Integration */}
            <div className="bg-dark-900/50 border border-dark-700 rounded-2xl p-6">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <Terminal className="w-5 h-5 text-vigil-500" />
                Solana Integration
              </h2>
              <ul className="space-y-2 text-sm text-dark-300">
                <li className="flex gap-2">
                  <span className="w-1.5 h-1.5 mt-2 rounded-full bg-vigil-500 flex-shrink-0" />
                  <span>Anchor program for on-chain policy PDAs</span>
                </li>
                <li className="flex gap-2">
                  <span className="w-1.5 h-1.5 mt-2 rounded-full bg-vigil-500 flex-shrink-0" />
                  <span>Live DEX pool price via Coingecko Onchain (GeckoTerminal)</span>
                </li>
                <li className="flex gap-2">
                  <span className="w-1.5 h-1.5 mt-2 rounded-full bg-vigil-500 flex-shrink-0" />
                  <span>Solana Agent Kit plugin (@solana-agent-kit/plugin-vigil)</span>
                </li>
                <li className="flex gap-2">
                  <span className="w-1.5 h-1.5 mt-2 rounded-full bg-vigil-500 flex-shrink-0" />
                  <span>Decision logging for auditability</span>
                </li>
              </ul>
            </div>

            {/* Stats */}
            <div className="bg-dark-900/50 border border-dark-700 rounded-2xl p-6">
              <h2 className="text-lg font-semibold mb-4">Session Stats</h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-dark-800/50 rounded-xl p-3 text-center">
                  <p className="text-2xl font-bold font-mono text-vigil-400">{history.length}</p>
                  <p className="text-xs text-dark-500">Total Checks</p>
                </div>
                <div className="bg-dark-800/50 rounded-xl p-3 text-center">
                  <p className="text-2xl font-bold font-mono text-red-400">
                    {history.filter(h => !h.allowed).length}
                  </p>
                  <p className="text-xs text-dark-500">Blocked</p>
                </div>
                <div className="bg-dark-800/50 rounded-xl p-3 text-center">
                  <p className="text-2xl font-bold font-mono text-vigil-400">
                    {history.filter(h => h.allowed).length}
                  </p>
                  <p className="text-xs text-dark-500">Allowed</p>
                </div>
                <div className="bg-dark-800/50 rounded-xl p-3 text-center">
                  <p className="text-2xl font-bold font-mono text-dark-400">
                    {history.length > 0 
                      ? ((history.filter(h => !h.allowed).length / history.length) * 100).toFixed(0) 
                      : 0}%
                  </p>
                  <p className="text-xs text-dark-500">Block Rate</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="border-t border-dark-800 pt-6 text-center text-sm text-dark-500">
          <p>Vigil — Built for the Coingecko Long Tail: AI Agents Hackathon</p>
          <p className="mt-1">
            <a href="https://github.com/NathanOyewole/vigil" target="_blank" rel="noopener noreferrer" className="text-vigil-400 hover:underline">
              View on GitHub
            </a>
            {' '}•{' '}
            <a href="https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data" target="_blank" rel="noopener noreferrer" className="text-vigil-400 hover:underline">
              Hackathon Track
            </a>
            {' '}•{' '}
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="text-vigil-400 hover:underline">
              Data by Coingecko API
            </a>
          </p>
        </footer>
      </div>
    </div>
  );
}