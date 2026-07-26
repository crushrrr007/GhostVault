"use client"

import { ChevronDownIcon, CircleDotIcon, LockKeyholeIcon } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { useAccount } from "wagmi"

import { DeploymentEvidence } from "@/components/deployment-evidence"
import { VaultActions, type VaultActionTab } from "@/components/vault-actions"
import { VaultOverview, type RevealedPosition } from "@/components/vault-overview"
import { WalletControl } from "@/components/wallet-control"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useVaultData } from "@/hooks/use-vault-data"
import { REQUIRED_CHAIN } from "@/lib/web3"

const lifecycle = [
  {
    title: "Wrap",
    detail: "Public WETH enters the canonical 1:1 ERC-7984 wrapper.",
    visibility: "Public amount",
  },
  {
    title: "Deposit",
    detail: "A funded confidential transfer credits encrypted vault shares.",
    visibility: "Private amount",
  },
  {
    title: "Settle",
    detail: "The batch unwrap proof releases one aggregate amount to Aave.",
    visibility: "Public aggregate",
  },
] as const

type JourneyStep = {
  id: string
  title: string
  tab: VaultActionTab | null
}

const JOURNEY: readonly JourneyStep[] = [
  { id: "connect", title: "Connect wallet", tab: null },
  { id: "deposit", title: "Deposit privately", tab: "deposit" },
  { id: "settle", title: "Settle into Aave", tab: "settle" },
  { id: "withdraw", title: "Withdraw anytime", tab: "withdraw" },
] as const

export function GhostVaultDashboard() {
  const { isConnected, chainId } = useAccount()
  const vault = useVaultData()
  const [tab, setTab] = useState<VaultActionTab>("deposit")
  const [revealed, setRevealed] = useState<RevealedPosition | null>(null)

  const onCorrectChain = chainId === REQUIRED_CHAIN.id
  const needsSettlement = vault.settlementInFlight || vault.hasPendingAggregate

  // Where the user actually is in the journey, from live chain state.
  const activeIndex = !isConnected || !onCorrectChain ? 0 : needsSettlement ? 2 : !vault.hasShares ? 1 : 3

  const hint = !isConnected
    ? "Connect a Sepolia wallet (top right) to begin. Everything runs on testnet -- no real funds."
    : !onCorrectChain
      ? "Switch your wallet to Ethereum Sepolia to continue."
      : vault.settlementInFlight
        ? "A batch is frozen mid-settlement. Open the Settle tab and resume it -- deposits are paused until then."
        : vault.hasPendingAggregate
          ? "Your deposit is in the encrypted batch. Open the Settle tab to supply the batch total to Aave."
          : !vault.hasShares
            ? "Start with a small deposit (0.0001 works). Missing WETH is wrapped from your Sepolia ETH automatically."
            : "You hold encrypted shares earning Aave yield. Deposit more, withdraw, or grant an auditor access."

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <Link href="/" className="flex items-center gap-3 transition-opacity hover:opacity-80">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <LockKeyholeIcon className="size-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
                Nox × Aave V3
              </p>
              <p className="text-lg font-semibold">GhostVault</p>
            </div>
          </Link>
          <WalletControl />
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              <CircleDotIcon data-icon="inline-start" />
              Ethereum Sepolia
            </Badge>
            <Badge variant="secondary">Live build</Badge>
          </div>
          <h1 className="max-w-2xl text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
            Private positions. Public yield.
          </h1>
          <p className="max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
            Deposit WETH privately, earn Aave yield publicly. Nobody -- not even the vault -- can
            see how much any individual deposited.
          </p>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Your next step</CardTitle>
            <CardDescription>{hint}</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {JOURNEY.map((step, index) => {
                const state =
                  index < activeIndex ? "done" : index === activeIndex ? "active" : "todo"
                const clickable = step.tab !== null && isConnected
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      disabled={!clickable}
                      onClick={() => step.tab && setTab(step.tab)}
                      aria-current={state === "active" ? "step" : undefined}
                      className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                        state === "active"
                          ? "border-primary bg-primary/10"
                          : "border-border bg-card"
                      } ${clickable ? "cursor-pointer hover:border-primary/60" : "cursor-default"}`}
                    >
                      <span
                        className={`flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs ${
                          state === "done"
                            ? "bg-primary text-primary-foreground"
                            : state === "active"
                              ? "border border-primary text-primary"
                              : "border border-border text-muted-foreground"
                        }`}
                      >
                        {state === "done" ? "✓" : index + 1}
                      </span>
                      <span
                        className={`text-sm font-medium ${
                          state === "todo" ? "text-muted-foreground" : ""
                        }`}
                      >
                        {step.title}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </CardContent>
        </Card>

        <VaultOverview onReveal={setRevealed} />

        <VaultActions tab={tab} onTabChange={setTab} revealed={revealed} />

        <section className="flex flex-col gap-4">
          <details className="group rounded-xl border border-border bg-card">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden">
              <div>
                <p className="font-semibold">How the privacy works</p>
                <p className="text-sm text-muted-foreground">
                  What observers can and cannot learn at each step.
                </p>
              </div>
              <ChevronDownIcon
                className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="flex flex-col gap-4 border-t border-border p-5">
              {lifecycle.map((step, index) => (
                <div key={step.title} className="flex gap-3">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border font-mono text-xs">
                    {index + 1}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{step.title}</p>
                      <Badge variant="outline">{step.visibility}</Badge>
                    </div>
                    <p className="text-sm leading-relaxed text-muted-foreground">{step.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </details>

          <details className="group rounded-xl border border-border bg-card">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden">
              <div>
                <p className="font-semibold">Contracts &amp; on-chain proof</p>
                <p className="text-sm text-muted-foreground">
                  Verified deployment addresses and the traced end-to-end settlement.
                </p>
              </div>
              <ChevronDownIcon
                className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="border-t border-border p-5">
              <DeploymentEvidence />
            </div>
          </details>
        </section>
      </div>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <p>GhostVault research build · Do not use with mainnet funds.</p>
          <p className="font-mono">Nox private state / Aave public settlement</p>
        </div>
      </footer>
    </main>
  )
}
