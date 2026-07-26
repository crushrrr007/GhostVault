import type { WalletClient } from "viem"

/**
 * Creates an encrypted input handle bound to the connected user.
 *
 * This has to run in the browser. The Nox handle gateway records the caller's
 * address as the handle owner (derived from the wallet client), and GhostVault's
 * `Nox.fromExternal` only accepts a handle whose owner matches `msg.sender`.
 * Producing it server-side would bind the handle to the server's key and the
 * deposit would revert.
 *
 * No signature prompt is involved: the SDK reads the address and chain id, then
 * verifies the gateway's own EIP-712 response signature locally.
 */
export async function encryptAmountForContract({
  walletClient,
  amount,
  contract,
}: {
  walletClient: WalletClient
  amount: bigint
  contract: `0x${string}`
}): Promise<{ handle: `0x${string}`; handleProof: `0x${string}` }> {
  // Imported lazily so the SDK never lands in the initial page bundle.
  const { createViemHandleClient } = await import("@iexec-nox/handle")
  const handleClient = await createViemHandleClient(walletClient)
  const { handle, handleProof } = await handleClient.encryptInput(amount, "uint256", contract)
  return { handle: handle as `0x${string}`, handleProof: handleProof as `0x${string}` }
}

/**
 * Decrypts a handle the connected wallet is authorized to view (its own share
 * balance, or a balance it was granted auditor access to).
 *
 * Runs entirely in the browser: the SDK checks `isViewer(handle, user)`
 * on-chain, asks the wallet for one EIP-712 signature authorizing a fresh
 * RSA key, then fetches and decrypts the ciphertext locally. The plaintext
 * value never leaves this device -- it does not pass through our relay.
 */
export async function decryptOwnHandle({
  walletClient,
  handle,
}: {
  walletClient: WalletClient
  handle: `0x${string}`
}): Promise<bigint> {
  const { createViemHandleClient } = await import("@iexec-nox/handle")
  const handleClient = await createViemHandleClient(walletClient)
  const { value } = await handleClient.decrypt(handle)
  if (typeof value !== "bigint") {
    throw new Error(`Expected an encrypted uint256, decrypted a ${typeof value}`)
  }
  return value
}

export type ProofResult = {
  value: bigint
  decryptionProof: `0x${string}`
}

/**
 * Polls the server-side relay until the Nox gateway has computed the public
 * decryption proof for `handle`. The gateway returns 202 while the aggregate is
 * still being computed, which is expected for several seconds after a request.
 */
export async function fetchPublicProof(
  handle: `0x${string}`,
  { attempts = 20, delayMs = 5_000, signal }: { attempts?: number; delayMs?: number; signal?: AbortSignal } = {},
): Promise<ProofResult> {
  let lastError = "Proof unavailable"

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (signal?.aborted) throw new Error("Proof polling aborted")

    const response = await fetch("/api/nox/proof", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handle }),
      signal,
    })

    if (response.ok) {
      const data = (await response.json()) as { value?: string; decryptionProof?: `0x${string}` }
      // Never trust a half-formed payload from a still-syncing gateway.
      if (typeof data.value === "string" && /^\d+$/.test(data.value) && data.decryptionProof) {
        return { value: BigInt(data.value), decryptionProof: data.decryptionProof }
      }
      lastError = "Gateway returned an incomplete proof; retrying"
      await new Promise((resolve) => setTimeout(resolve, delayMs))
      continue
    }

    const data = (await response.json().catch(() => ({}))) as { error?: string; pending?: boolean }
    lastError = data.error ?? `Relay responded ${response.status}`

    // 202 means "not computed yet" -- keep waiting. Anything else is terminal.
    if (response.status !== 202) throw new Error(lastError)

    await new Promise((resolve) => setTimeout(resolve, delayMs))
  }

  throw new Error(`Nox proof did not become available in time (${lastError})`)
}
