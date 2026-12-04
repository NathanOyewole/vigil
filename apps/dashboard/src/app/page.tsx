"use client";

import { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";

interface Token {
  symbol: string;
  name: string;
  coingeckoId: string;
  mint: string;
  decimals: number;
}

const TOKENS: Token[] = [
  {
    symbol: "SOL",
    name: "Solana",
    coingeckoId: "solana",
    mint: "So11111111111111111111111111111111111111112",
    decimals: 9,
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    coingeckoId: "usd-coin",
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    decimals: 6,
  },
  {
    symbol: "USDT",
    name: "Tether",
    coingeckoId: "tether",
    mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    decimals: 6,
  },
  {
    symbol: "JUP",
    name: "Jupiter",
    coingeckoId: "jupiter-exchange-solana",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFjSYbKedZNsDvCN",
    decimals: 6,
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

const SELECT_CLASS =
  "w-full bg-panel border border-line px-3 py-3 text-paper font-mono text-sm focus:border-signal focus:outline-none appearance-none cursor-pointer";

function Panel({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`bg-panel border border-line ${className}`}>
      <h2 className="font-display uppercase tracking-widest text-sm text-paper-dim border-b border-line px-5 py-3">
        {title}
      </h2>
      <div className="p-5">{children}</div>
    </section>
  );
}

function ReceiptRow({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="leader text-sm">
      <span className="text-paper-dim uppercase tracking-wider text-xs">{label}</span>
      <span className="leader-line" />
      <span className={`font-mono ${accent ? "text-signal" : "text-paper"}`}>{value}</span>
    </div>
  );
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
  const [badFill, setBadFill] = useState(false);

  const swapTokens = () => {
    setInputToken(outputToken);
    setOutputToken(inputToken);
  };

  const runGuard = async () => {
    if (!amount) return;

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
        ? `Price gap ${priceGapBps} bps within threshold ${maxGapBps} bps`
        : `Price gap ${priceGapBps} bps EXCEEDS threshold ${maxGapBps} bps${badFill ? " (simulated bad fill)" : ""}`;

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

  const blocked = history.filter((h) => !h.allowed).length;

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-px bg-line border border-line">
        {/* Header */}
        <header className="bg-ink flex flex-col md:flex-row md:items-center md:justify-between gap-3 px-6 py-5">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-paper flex items-center justify-center flex-shrink-0">
              {/* flat square shield glyph */}
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#050505" strokeWidth="2.5">
                <path d="M12 2L4 6v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-4z" />
              </svg>
            </div>
            <div>
              <h1 className="font-display text-3xl font-semibold uppercase tracking-[0.2em] leading-none">Vigil</h1>
              <p className="text-paper-dim text-xs mt-1 uppercase tracking-widest">Swap price guard for trading agents</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-2 border border-line px-3 py-1.5 text-xs font-mono uppercase tracking-widest text-paper-dim">
              <span className="w-2 h-2 bg-paper" />
              Devnet
            </span>
            <span className="font-mono text-xs text-paper-faint uppercase tracking-widest">RPC proxied</span>
          </div>
        </header>

        <div className="grid md:grid-cols-3 gap-px bg-line">
          {/* Left column */}
          <div className="md:col-span-2 space-y-px bg-line">
            {/* Swap Configuration */}
            <div className="bg-panel">
              <div className="border-b border-line px-5 py-3 flex items-center justify-between">
                <h2 className="font-display uppercase tracking-widest text-sm text-paper-dim">Swap configuration</h2>
                <span className="font-mono text-xs text-paper-faint">policy: {maxGapBps} bps max</span>
              </div>
              <div className="p-5 space-y-5">
                <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-end">
                  <div>
                    <label className="block text-xs uppercase tracking-widest text-paper-dim mb-2">From</label>
                    <select
                      value={inputToken.symbol}
                      onChange={(e) => setInputToken(TOKENS.find((t) => t.symbol === e.target.value) || inputToken)}
                      className={SELECT_CLASS}
                    >
                      {TOKENS.map((t) => (
                        <option key={t.symbol} value={t.symbol}>
                          {t.symbol} — {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    onClick={swapTokens}
                    className="mb-0.5 px-4 py-3 border border-line text-paper-dim hover:text-signal hover:border-signal font-mono text-sm uppercase tracking-widest"
                    aria-label="Swap tokens"
                  >
                    ⇄
                  </button>
                  <div>
                    <label className="block text-xs uppercase tracking-widest text-paper-dim mb-2">To</label>
                    <select
                      value={outputToken.symbol}
                      onChange={(e) => setOutputToken(TOKENS.find((t) => t.symbol === e.target.value) || outputToken)}
                      className={SELECT_CLASS}
                    >
                      {TOKENS.map((t) => (
                        <option key={t.symbol} value={t.symbol}>
                          {t.symbol} — {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-widest text-paper-dim mb-2">
                    Amount ({inputToken.symbol})
                  </label>
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full bg-panel border border-line px-3 py-3 text-paper font-mono text-lg focus:border-signal focus:outline-none"
                    placeholder="1.0"
                    step="0.01"
                    min="0.001"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-3">
                    <label className="text-xs uppercase tracking-widest text-paper-dim">Max price gap threshold</label>
                    <span className="font-mono text-sm text-paper">
                      {formatBps(maxGapBps)} <span className="text-paper-faint">({maxGapBps} bps)</span>
                    </span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="500"
                    step="10"
                    value={maxGapBps}
                    onChange={(e) => setMaxGapBps(parseInt(e.target.value))}
                    className="w-full"
                  />
                  <p className="text-xs text-paper-faint mt-2 font-mono">lower = stricter guard. 100 bps = 1% tolerance.</p>
                </div>

                <label className="flex items-center justify-between border border-line px-4 py-3 cursor-pointer hover:border-paper-dim">
                  <span className="text-sm text-paper-dim">
                    Simulate bad fill
                    <span className="block text-xs text-paper-faint mt-0.5">quote 3% worse than live DEX price — hostile route</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={badFill}
                    onChange={(e) => setBadFill(e.target.checked)}
                  />
                </label>

                <button
                  onClick={runGuard}
                  disabled={loading}
                  className="w-full py-4 bg-paper text-ink font-display font-semibold uppercase tracking-[0.25em] text-sm hover:bg-signal transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Checking
                    </>
                  ) : (
                    "Run guard check"
                  )}
                </button>
              </div>
            </div>

            {/* Verdict receipt */}
            {result && (
              <div className={`bg-panel border-l-4 ${result.allowed ? "border-l-paper" : "border-l-signal"}`}>
                <div className="border-b border-line px-5 py-4 flex items-center justify-between">
                  <h2 className="font-display uppercase tracking-widest text-sm text-paper-dim">Verdict</h2>
                  <span
                    className={`font-display uppercase tracking-[0.25em] text-lg px-3 py-1 border-2 ${
                      result.allowed
                        ? "text-paper border-paper"
                        : "bg-signal text-ink border-signal"
                    }`}
                  >
                    {result.allowed ? "Allowed" : "Blocked"}
                  </span>
                </div>
                <div className="p-5 space-y-4">
                  <p className={`font-mono text-sm ${result.allowed ? "text-paper-dim" : "text-signal"}`}>
                    {result.reason}
                  </p>
                  <div className="space-y-2">
                    <ReceiptRow
                      label={`Coingecko ${inputToken.symbol}`}
                      value={`$${formatNumber(result.coingeckoPrice.tokenA, 6)}`}
                    />
                    <ReceiptRow
                      label={`Coingecko ${outputToken.symbol}`}
                      value={`$${formatNumber(result.coingeckoPrice.tokenB, 6)}`}
                    />
                    <ReceiptRow
                      label="DEX fill"
                      value={`${formatNumber(Number(result.dexQuote.outputAmount) / 10 ** outputToken.decimals, 4)} ${outputToken.symbol}`}
                    />
                    <ReceiptRow label="Price impact" value={`${result.dexQuote.priceImpactPct.toFixed(2)}%`} />
                    <ReceiptRow label="Gap vs threshold" value={`${result.priceGapBps} / ${maxGapBps} bps`} accent={!result.allowed} />
                  </div>
                  <p className="text-xs text-paper-faint font-mono uppercase tracking-widest pt-2 border-t border-line">
                    Data by Coingecko API
                  </p>
                </div>
              </div>
            )}

            {/* History */}
            {history.length > 0 && (
              <Panel title={`Decision log — ${history.length} checks`}>
                <div className="space-y-px max-h-64 overflow-y-auto">
                  {history.map((h, i) => (
                    <div key={i} className="flex items-center gap-3 px-3 py-2 hover:bg-ink">
                      <span className={`w-1.5 h-1.5 flex-shrink-0 ${h.allowed ? "bg-paper" : "bg-signal"}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-mono text-paper-dim truncate">{h.reason}</p>
                        <p className="text-xs text-paper-faint font-mono">
                          {formatBps(h.priceGapBps)} gap • {new Date(h.timestamp).toLocaleTimeString()}
                        </p>
                      </div>
                      <span className={`font-display uppercase text-xs tracking-widest px-2 py-0.5 border ${
                        h.allowed ? "text-paper border-line" : "text-signal border-signal"
                      }`}>
                        {h.allowed ? "Pass" : "Block"}
                      </span>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </div>

          {/* Right column */}
          <div className="space-y-px bg-line">
            <Panel title="How Vigil works">
              <ol className="space-y-3 text-sm text-paper-dim font-mono">
                {[
                  "Agent requests a swap (e.g. SOL → USDC)",
                  "Vigil fetches live price from Coingecko API",
                  "Gets live DEX pool price from Coingecko Onchain",
                  "Compares prices → gap in basis points",
                  "Allows if gap ≤ threshold, blocks if exceeded",
                  "Logs decision on-chain via Vigil program",
                ].map((step, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="text-paper-dim font-mono text-xs pt-0.5">{String(i + 1).padStart(2, "0")}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </Panel>

            <Panel title="Session stats">
              <div className="grid grid-cols-2 gap-px bg-line border border-line">
                {[
                  { label: "Checks", value: history.length, cls: "text-paper" },
                  { label: "Blocked", value: blocked, cls: "text-signal" },
                  { label: "Allowed", value: history.length - blocked, cls: "text-paper" },
                  { label: "Block rate", value: `${history.length ? ((blocked / history.length) * 100).toFixed(0) : 0}%`, cls: "text-paper-dim" },
                ].map((s) => (
                  <div key={s.label} className="bg-panel p-4 text-center">
                    <p className={`text-2xl font-mono font-semibold ${s.cls}`}>{s.value}</p>
                    <p className="text-xs text-paper-faint uppercase tracking-widest mt-1">{s.label}</p>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="Solana integration">
              <ul className="space-y-2 text-sm text-paper-dim font-mono">
                <li className="flex gap-2"><span className="text-paper-dim">—</span>Anchor program for on-chain policy PDAs</li>
                <li className="flex gap-2"><span className="text-paper-dim">—</span>Live DEX pool price via Coingecko Onchain</li>
                <li className="flex gap-2"><span className="text-paper-dim">—</span>Solana Agent Kit plugin</li>
                <li className="flex gap-2"><span className="text-paper-dim">—</span>Immutable decision logging on devnet</li>
              </ul>
            </Panel>
          </div>
        </div>

        {/* Footer */}
        <footer className="bg-ink border-t border-line px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-2 text-xs font-mono text-paper-faint">
          <p>Vigil — Coingecko Long Tail: AI Agents hackathon</p>
          <p className="flex gap-4">
            <a href="https://github.com/NathanOyewole/vigil" target="_blank" rel="noopener noreferrer" className="hover:text-paper">GitHub</a>
            <a href="https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data" target="_blank" rel="noopener noreferrer" className="hover:text-paper">Track</a>
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="hover:text-paper">Data by Coingecko API</a>
          </p>
        </footer>
      </div>
    </div>
  );
}
