import { NextResponse } from "next/server"

// Server-side JSON-RPC proxy. Keeps the Alchemy key out of the client bundle
// while still giving the browser a reliable Sepolia endpoint for vault reads.
const FALLBACK_RPC = "https://ethereum-sepolia-rpc.publicnode.com"

// Read-only surface. Write traffic goes through the user's injected wallet,
// never this proxy, so anything state-changing is rejected outright.
const ALLOWED_METHODS = new Set([
  "eth_call",
  "eth_chainId",
  "eth_blockNumber",
  "eth_getBalance",
  "eth_getCode",
  "eth_getLogs",
  "eth_getBlockByNumber",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
  "eth_estimateGas",
  "eth_gasPrice",
  "eth_maxPriorityFeePerGas",
  "eth_feeHistory",
  "eth_getTransactionCount",
  "net_version",
])

type RpcRequest = {
  jsonrpc?: string
  id?: number | string | null
  method?: string
  params?: unknown
}

function reject(id: RpcRequest["id"], message: string) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code: -32601, message },
  }
}

export async function POST(request: Request) {
  const endpoint = process.env.SEPOLIA_RPC_URL ?? FALLBACK_RPC

  let payload: RpcRequest | RpcRequest[]
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json(reject(null, "Invalid JSON body"), { status: 400 })
  }

  const batch = Array.isArray(payload) ? payload : [payload]
  const blocked = batch.find((item) => !item.method || !ALLOWED_METHODS.has(item.method))
  if (blocked) {
    return NextResponse.json(
      reject(blocked.id, `Method not permitted through proxy: ${blocked.method ?? "unknown"}`),
      { status: 403 },
    )
  }

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    })

    const body = await upstream.text()
    return new NextResponse(body, {
      status: upstream.status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    })
  } catch (error) {
    console.error("[ghostvault] RPC proxy upstream failure:", error instanceof Error ? error.message : error)
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: Array.isArray(payload) ? null : (payload.id ?? null),
        error: { code: -32603, message: "Upstream RPC unavailable" },
      },
      { status: 502 },
    )
  }
}
