import { NextRequest, NextResponse } from "next/server";

/**
 * Server-side Solana RPC proxy.
 *
 * Keeps the RPC provider URL (and its api-key) entirely server-side.
 * The browser talks to same-origin /api/rpc; this route forwards the
 * JSON-RPC request to the upstream endpoint configured via SOLANA_RPC_URL.
 * Never expose a keyed RPC URL with NEXT_PUBLIC_* — it gets bundled
 * into client JS and is readable by anyone.
 */

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const upstream = process.env.SOLANA_RPC_URL;
  if (!upstream)
    return NextResponse.json(
      { error: "SOLANA_RPC_URL not configured on server" },
      { status: 500 }
    );

  try {
    const body = await req.text();
    const res = await fetch(upstream, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });

    const text = await res.text();
    return new NextResponse(text, {
      status: res.status,
      headers: {
        "content-type": res.headers.get("content-type") || "application/json",
        // wallet adapters / web3.js expect CORS on same-origin too
        "access-control-allow-origin": "*",
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "RPC proxy failed" },
      { status: 502 }
    );
  }
}

// Handle CORS preflight (wallet adapter sends OPTIONS in some flows)
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
    },
  });
}
