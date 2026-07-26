import {
  ArrowRightIcon,
  BanknoteIcon,
  EyeIcon,
  EyeOffIcon,
  FileSearchIcon,
  LayersIcon,
  LockKeyholeIcon,
  ScaleIcon,
  ShieldCheckIcon,
  SproutIcon,
  UsersIcon,
} from "lucide-react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { currentDeployment } from "@/lib/contracts"

const EXPLORER = "https://sepolia.etherscan.io"

const STEPS = [
  {
    icon: LockKeyholeIcon,
    step: "01",
    title: "Wrap and deposit",
    body: "Your WETH enters a 1:1 confidential wrapper, then a funded encrypted transfer credits your vault shares. The transfer is provable; the amount is not.",
    visibility: "Amount encrypted",
    tone: "private",
  },
  {
    icon: LayersIcon,
    step: "02",
    title: "Settle the batch",
    body: "Anyone can trigger settlement. Nox publicly decrypts one number — the batch total — with a zero-knowledge proof, and the vault supplies it to Aave V3.",
    visibility: "Only the aggregate is public",
    tone: "aggregate",
  },
  {
    icon: SproutIcon,
    step: "03",
    title: "Earn and exit",
    body: "Shares accrue real Aave interest. Redeem to any address you like — a fresh recipient severs the on-chain link back to your deposit.",
    visibility: "Amount encrypted until exit",
    tone: "private",
  },
] as const

const PRIVATE_FACTS = [
  "How much you deposited",
  "Your share balance at any time",
  "How much you withdrew",
  "Whether you are large or small",
] as const

const PUBLIC_FACTS = [
  "Total assets held in Aave V3",
  "Total share supply",
  "That a deposit occurred, and when",
  "Each settlement batch total",
] as const

const CONTRACTS = [
  { label: "GhostVault", address: currentDeployment.vault },
  { label: "AaveAdapter", address: currentDeployment.adapter },
  { label: "GhostAssetWrapper", address: currentDeployment.confidentialAsset },
  { label: "WETH (Aave Sepolia)", address: currentDeployment.asset },
  { label: "aWETH", address: currentDeployment.aToken },
] as const

function short(address: string) {
  return `${address.slice(0, 10)}…${address.slice(-8)}`
}

export function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <LockKeyholeIcon className="size-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-mono text-[0.65rem] uppercase tracking-[0.18em] text-muted-foreground">
                Nox × Aave V3
              </p>
              <p className="text-base font-semibold leading-tight">GhostVault</p>
            </div>
          </div>

          <nav className="hidden items-center gap-6 md:flex" aria-label="Sections">
            <a
              href="#how"
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              How it works
            </a>
            <a
              href="#privacy"
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              Privacy model
            </a>
            <a
              href="#auditor"
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              Auditors
            </a>
            <a
              href="#deployment"
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              Deployment
            </a>
          </nav>

          <Link href="/vault" className={buttonVariants()}>
            Open the vault
            <ArrowRightIcon data-icon="inline-end" />
          </Link>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="border-b border-border">
          <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16 sm:px-6 lg:flex-row lg:items-center lg:gap-16 lg:px-8 lg:py-24">
            <div className="flex flex-1 flex-col gap-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Live on Ethereum Sepolia</Badge>
                <Badge variant="secondary">No changes to Aave</Badge>
              </div>

              <h1 className="text-balance text-4xl font-semibold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
                Private positions.
                <br />
                <span className="text-primary">Public yield.</span>
              </h1>

              <p className="max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
                Aave is a glass house — every position, every balance, every move is public
                forever. GhostVault is a confidentiality layer on top of it. You earn the same
                real Aave interest, but nobody can see how much you hold.
              </p>

              <div className="flex flex-col gap-3 sm:flex-row">
                <Link href="/vault" className={buttonVariants({ size: "lg" })}>
                  Try it on testnet
                  <ArrowRightIcon data-icon="inline-end" />
                </Link>
                <a href="#how" className={buttonVariants({ size: "lg", variant: "outline" })}>
                  See how it works
                </a>
              </div>

              <p className="text-sm text-muted-foreground">
                Testnet only. No real funds are ever at risk.
              </p>
            </div>

            {/* Visual: what an observer sees */}
            <div className="flex-1">
              <Card className="border-border">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <EyeIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      What a block explorer sees
                    </CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div className="flex flex-col gap-3 font-mono text-sm">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-muted-foreground">vault.totalAssets</span>
                      <span className="font-semibold">0.030001 WETH</span>
                    </div>
                    <Separator />
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-muted-foreground">alice.balance</span>
                      <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        encrypted
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-muted-foreground">bob.balance</span>
                      <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        encrypted
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-muted-foreground">carol.balance</span>
                      <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        encrypted
                      </span>
                    </div>
                  </div>
                  <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
                    The pool total is verifiable by anyone. Who contributed what is not
                    recoverable — not by us, not by the vault, not by an indexer.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* Why */}
        <section className="border-b border-border bg-card/40">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-3">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-primary">
                The problem
              </p>
              <h2 className="max-w-2xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                Transparent DeFi leaks your strategy
              </h2>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {[
                {
                  icon: UsersIcon,
                  title: "You get front-run",
                  body: "A visible position is a broadcast intent. Bots and counterparties price against you before you act.",
                },
                {
                  icon: ScaleIcon,
                  title: "Size becomes leverage",
                  body: "Anyone can tell whether you are a whale or a retail depositor, and negotiate accordingly.",
                },
                {
                  icon: BanknoteIcon,
                  title: "Treasuries cannot participate",
                  body: "Funds and companies cannot publish their balance sheet to a competitor just to earn yield.",
                },
              ].map(({ icon: Icon, title, body }) => (
                <Card key={title}>
                  <CardHeader>
                    <Icon className="size-5 text-primary" aria-hidden="true" />
                    <CardTitle className="text-lg">{title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-pretty leading-relaxed text-muted-foreground">{body}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 border-b border-border">
          <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <div className="flex flex-col gap-3">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-primary">
                How it works
              </p>
              <h2 className="max-w-2xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                Encrypt individually, settle collectively
              </h2>
              <p className="max-w-2xl text-pretty leading-relaxed text-muted-foreground">
                Deposits accumulate as one encrypted running total. Only that aggregate is ever
                decrypted — which is exactly what Aave needs to earn yield, and nothing more.
              </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              {STEPS.map(({ icon: Icon, step, title, body, visibility, tone }) => (
                <Card key={step} className="relative">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="size-5" aria-hidden="true" />
                      </div>
                      <span className="font-mono text-2xl font-semibold text-muted-foreground/40">
                        {step}
                      </span>
                    </div>
                    <CardTitle className="text-lg">{title}</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    <p className="text-pretty leading-relaxed text-muted-foreground">{body}</p>
                    <Badge variant={tone === "private" ? "secondary" : "outline"}>
                      {tone === "private" ? (
                        <EyeOffIcon data-icon="inline-start" />
                      ) : (
                        <EyeIcon data-icon="inline-start" />
                      )}
                      {visibility}
                    </Badge>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Privacy model */}
        <section id="privacy" className="scroll-mt-20 border-b border-border bg-card/40">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <div className="flex flex-col gap-3">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-primary">
                Privacy model
              </p>
              <h2 className="max-w-2xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                Exactly what is hidden, and what is not
              </h2>
              <p className="max-w-2xl text-pretty leading-relaxed text-muted-foreground">
                Honest privacy means stating the boundary. GhostVault hides amounts, not activity.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <EyeOffIcon className="size-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="text-lg">Stays private</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <ul className="flex flex-col gap-3">
                    {PRIVATE_FACTS.map((fact) => (
                      <li key={fact} className="flex items-start gap-3">
                        <ShieldCheckIcon
                          className="mt-0.5 size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span className="text-pretty leading-relaxed">{fact}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <EyeIcon className="size-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="text-lg">Stays public</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <ul className="flex flex-col gap-3">
                    {PUBLIC_FACTS.map((fact) => (
                      <li key={fact} className="flex items-start gap-3">
                        <EyeIcon
                          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="text-pretty leading-relaxed text-muted-foreground">
                          {fact}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* Auditor */}
        <section id="auditor" className="scroll-mt-20 border-b border-border">
          <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16 sm:px-6 lg:flex-row lg:items-center lg:gap-16 lg:px-8 lg:py-20">
            <div className="flex flex-1 flex-col gap-5">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-primary">
                Selective disclosure
              </p>
              <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                Private by default, provable on demand
              </h2>
              <p className="text-pretty leading-relaxed text-muted-foreground">
                Privacy that cannot be audited is unusable for anyone with reporting obligations.
                GhostVault lets you name a specific address — an accountant, a fund administrator,
                a regulator — that can decrypt your balance. Only that address. Only your balance.
              </p>
              <p className="text-pretty leading-relaxed text-muted-foreground">
                The grant is an on-chain access-control entry, so the permission itself is
                verifiable. The decryption happens in the auditor&apos;s own browser; the plaintext
                never passes through a server.
              </p>
              <Link
                href="/vault"
                className={buttonVariants({ variant: "outline", className: "self-start" })}
              >
                Grant an auditor
                <ArrowRightIcon data-icon="inline-end" />
              </Link>
            </div>

            <div className="flex-1">
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <FileSearchIcon className="size-4 text-primary" aria-hidden="true" />
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      Who can read your balance
                    </CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 text-sm">
                  {[
                    { who: "You", can: true },
                    { who: "An auditor you granted", can: true },
                    { who: "The vault operator", can: false },
                    { who: "Other depositors", can: false },
                    { who: "Indexers and explorers", can: false },
                  ].map(({ who, can }) => (
                    <div
                      key={who}
                      className="flex items-center justify-between gap-4 border-b border-border pb-3 last:border-0 last:pb-0"
                    >
                      <span className={can ? "" : "text-muted-foreground"}>{who}</span>
                      <Badge variant={can ? "secondary" : "outline"}>
                        {can ? (
                          <>
                            <EyeIcon data-icon="inline-start" />
                            Can decrypt
                          </>
                        ) : (
                          <>
                            <EyeOffIcon data-icon="inline-start" />
                            Cannot
                          </>
                        )}
                      </Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* Deployment */}
        <section id="deployment" className="scroll-mt-20 border-b border-border bg-card/40">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <div className="flex flex-col gap-3">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-primary">
                Verified deployment
              </p>
              <h2 className="max-w-2xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                Running on Ethereum Sepolia
              </h2>
              <p className="max-w-2xl text-pretty leading-relaxed text-muted-foreground">
                Every contract is verified and every claim on this page is reproducible from
                on-chain state. Aave V3 is integrated unmodified.
              </p>
            </div>

            <Card>
              <CardContent className="flex flex-col gap-0 py-2">
                {CONTRACTS.map(({ label, address }) => (
                  <a
                    key={label}
                    href={`${EXPLORER}/address/${address}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-col gap-1 border-b border-border py-4 transition-colors last:border-0 hover:text-primary sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                  >
                    <span className="font-medium">{label}</span>
                    <span className="font-mono text-sm text-muted-foreground">
                      {short(address)}
                    </span>
                  </a>
                ))}
              </CardContent>
            </Card>
          </div>
        </section>

        {/* CTA */}
        <section>
          <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 py-20 text-center sm:px-6 lg:px-8">
            <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              Earn Aave yield without publishing your balance
            </h2>
            <p className="max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
              A deposit of 0.0001 WETH is enough to walk the whole flow. Sepolia ETH is wrapped
              for you automatically.
            </p>
            <Link href="/vault" className={buttonVariants({ size: "lg" })}>
              Open the vault
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <LockKeyholeIcon className="size-4" aria-hidden="true" />
            <span>GhostVault — confidential yield on Aave V3, powered by Nox.</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Testnet demonstration. Not audited. Not for production funds.
          </p>
        </div>
      </footer>
    </div>
  )
}
