"use client"

import { useState } from "react"
import { EyeIcon, EyeOffIcon, LandmarkIcon, LayersIcon, Loader2Icon } from "lucide-react"
import { formatEther } from "viem"
import { useAccount, useWalletClient } from "wagmi"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { useVaultData } from "@/hooks/use-vault-data"
import { decryptOwnHandle } from "@/lib/nox-browser"
import { shortenHandle } from "@/lib/format"

function formatWeth(value: bigint | null) {
  if (value === null) return null
  const formatted = formatEther(value)
  const numeric = Number(formatted)
  if (numeric === 0) return "0"
  if (numeric < 0.000001) return formatted
  return numeric.toLocaleString(undefined, { maximumFractionDigits: 6 })
}

export type RevealedPosition = {
  /** Exact encrypted share count. requestWithdrawal is denominated in THIS unit. */
  shares: bigint
  /** Indicative WETH value of those shares at the current pool rate. Display only. */
  wethValue: bigint
}

export function VaultOverview({
  onReveal,
}: {
  /** Called whenever the revealed position changes. Null = hidden. */
  onReveal?: (position: RevealedPosition | null) => void
}) {
  const { isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const vault = useVaultData()

  const [revealedShares, setRevealedShares] = useState<bigint | null>(null)
  const [revealedForHandle, setRevealedForHandle] = useState<`0x${string}` | null>(null)
  const [revealing, setRevealing] = useState(false)
  const [revealError, setRevealError] = useState<string | null>(null)

  // A new deposit or withdrawal changes the handle; stale reveals must not linger.
  const revealIsCurrent = revealedShares !== null && revealedForHandle === vault.encryptedShareHandle

  // Shares are pool receipts: your slice of totalAssets is shares/totalShares.
  const revealedWethValue =
    revealIsCurrent && vault.totalShares !== null && vault.totalShares > 0n && vault.totalAssets !== null
      ? (revealedShares * vault.totalAssets) / vault.totalShares
      : null

  async function handleReveal() {
    if (!walletClient || !vault.hasShares) return
    setRevealing(true)
    setRevealError(null)
    try {
      const shares = await decryptOwnHandle({
        walletClient,
        handle: vault.encryptedShareHandle,
      })
      setRevealedShares(shares)
      setRevealedForHandle(vault.encryptedShareHandle)
      // Report the exact share count for the withdraw form, plus the WETH value
      // for display only. Withdrawing must use `shares` -- the WETH value is
      // larger once yield accrues, and an overdraw silently settles to zero.
      const wethValue =
        vault.totalShares !== null && vault.totalShares > 0n && vault.totalAssets !== null
          ? (shares * vault.totalAssets) / vault.totalShares
          : shares
      onReveal?.({ shares, wethValue })
    } catch (error) {
      setRevealError(error instanceof Error ? error.message : "Decryption failed")
    } finally {
      setRevealing(false)
    }
  }

  const publicPosition = formatWeth(vault.totalAssets)
  const aTokens = formatWeth(vault.adapterATokens)
  const totalSharesDisplay = formatWeth(vault.totalShares)

  const privateValue = !isConnected
    ? "—"
    : !vault.hasShares
      ? "No shares"
      : revealIsCurrent
        ? `${formatWeth(revealedShares)} shares`
        : "Encrypted"

  const privateHelper = !isConnected
    ? "Connect a wallet to resolve your encrypted share handle."
    : !vault.hasShares
      ? "Deposit to receive an encrypted share handle."
      : revealIsCurrent
        ? revealedWethValue !== null
          ? `Worth ~${formatWeth(revealedWethValue)} WETH today. Decrypted locally in your browser -- nobody else can do this without your signature.`
          : "Decrypted locally in your browser -- nobody else can do this without your signature."
        : `Handle ${shortenHandle(vault.encryptedShareHandle)} -- only you and granted auditors can decrypt it.`

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Card>
        <CardHeader>
          <CardDescription className="flex items-center gap-2">
            <LandmarkIcon className="size-4" />
            Public vault position
          </CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {publicPosition === null ? <Skeleton className="h-8 w-28" /> : `${publicPosition} WETH`}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Separator className="mb-3" />
          <p className="text-sm leading-relaxed text-muted-foreground">
            {aTokens === null
              ? "Aggregate assets supplied to Aave V3, visible to everyone."
              : `Adapter holds ${aTokens} aWETH in Aave V3. Visible to everyone.`}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription className="flex items-center gap-2">
            <LayersIcon className="size-4" />
            Total shares
          </CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {totalSharesDisplay === null ? <Skeleton className="h-8 w-28" /> : totalSharesDisplay}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Separator className="mb-3" />
          <p className="text-sm leading-relaxed text-muted-foreground">
            Shares are receipts for the pool: deposit 0.01 WETH, get ~0.01 shares. Each share&apos;s
            WETH value grows as Aave pays yield. The supply is public; who owns them is not.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription className="flex items-center gap-2">
            {revealIsCurrent ? <EyeIcon className="size-4" /> : <EyeOffIcon className="size-4" />}
            Your private position
          </CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {privateValue}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Separator className="mb-3" />
          <p className="text-sm leading-relaxed text-muted-foreground">{privateHelper}</p>
          {isConnected && vault.hasShares && !revealIsCurrent && (
            <Button
              variant="outline"
              size="sm"
              className="mt-3 w-full"
              onClick={handleReveal}
              disabled={revealing || !walletClient}
            >
              {revealing ? (
                <>
                  <Loader2Icon className="size-4 animate-spin" />
                  Decrypting locally…
                </>
              ) : (
                <>
                  <EyeIcon className="size-4" />
                  Reveal my balance
                </>
              )}
            </Button>
          )}
          {revealIsCurrent && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-3 w-full"
              onClick={() => {
                setRevealedShares(null)
                setRevealedForHandle(null)
                onReveal?.(null)
              }}
            >
              <EyeOffIcon className="size-4" />
              Hide again
            </Button>
          )}
          {revealError && (
            <p className="mt-2 text-sm leading-relaxed text-destructive">{revealError}</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
