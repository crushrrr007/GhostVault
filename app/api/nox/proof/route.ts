import { createViemHandleClient } from "@iexec-nox/handle"
import { NextResponse } from "next/server"
import { createWalletClient, http } from "viem"
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts"
import { sepolia } from "viem/chains"

// Public-decryption proof relay.
//
// Nox public decryption is not bound to an owner, so no user key or signature is
// involved: the gateway only checks that the handle was marked publicly
// decryptable on-chain. That lets us run it server-side with an ephemeral
// account, which keeps the gateway polling loop off the browser (no CORS
// surprises mid-demo) and out of the client bundle.
//
// Encrypted *inputs* are the opposite case: the gateway binds those handles to
// the caller's address, so encryptInput must run in the browser with the user's
// own wallet. See lib/nox-browser.ts.

export const maxDuration = 60

const HANDLE_PATTERN = /^0x[0-9a-fA-F]{64}$/

export async function POST(request: Request) {
  let handle: unknown
  try {
    ;({ handle } = await request.json())
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  if (typeof handle !== "string" || !HANDLE_PATTERN.test(handle)) {
    return NextResponse.json({ error: "A 32-byte hex handle is required" }, { status: 400 })
  }

  const rpcUrl = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com"

  try {
    // Ephemeral account: never funded, never signs. The SDK only needs it to
    // resolve a chain id and read the ACL contract.
    const account = privateKeyToAccount(generatePrivateKey())
    const walletClient = createWalletClient({
      account,
      chain: sepolia,
      transport: http(rpcUrl),
    })

    const handleClient = await createViemHandleClient(walletClient)
    const { value, solidityType, decryptionProof } = await handleClient.publicDecrypt(
      handle as `0x${string}`,
    )

    // A freshly frozen handle can briefly decrypt to an empty payload while the
    // gateway is still syncing. Surface that as "pending", never as a result.
    if (value === undefined || value === null) {
      return NextResponse.json(
        { error: "Gateway has not finished computing this handle", pending: true },
        { status: 202 },
      )
    }

    return NextResponse.json({
      handle,
      value: typeof value === "bigint" ? value.toString() : String(value),
      solidityType,
      decryptionProof,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown gateway error"
    const name = error instanceof Error ? error.name : ""
    console.error("[ghostvault] Nox proof relay failed:", name, message)

    // The gateway legitimately fails until it has indexed and computed a newly
    // created handle. All of these are transient right after requestSettlement:
    // - NotYetComputedHandleError: "Handle with ID 0x… has not yet been computed."
    // - UnknownHandleError: subgraph has not indexed the handle yet
    // - BigInt/decode failures: gateway returned a partial payload mid-sync
    const pending =
      name === "NotYetComputedHandleError" ||
      name === "UnknownHandleError" ||
      message.includes("not yet been computed") ||
      message.includes("not yet computed") ||
      message.includes("is unknown") ||
      message.includes("existence is not verified") ||
      message.includes("Cannot convert undefined") ||
      message.includes("Failed to decode decrypted plaintext") ||
      message.includes("Unexpected response from Handle Gateway")

    return NextResponse.json(
      { error: message, pending },
      { status: pending ? 202 : 502 },
    )
  }
}
