import { ArrowUpRightIcon, CheckCircle2Icon } from "lucide-react"
import { formatEther } from "viem"

import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import settlementEvidence from "@/contracts/deployments/sepolia-weth-yield-aware-settlement.json"
import { currentDeployment } from "@/lib/contracts"
import { explorerAddress, explorerTx, shortenAddress, shortenHandle } from "@/lib/format"

const CONTRACTS = [
  { label: "Vault", address: currentDeployment.vault },
  { label: "Adapter", address: currentDeployment.adapter },
  { label: "Wrapper", address: currentDeployment.confidentialAsset },
  { label: "WETH", address: currentDeployment.asset },
  { label: "aWETH", address: currentDeployment.aToken },
] as const

const PROOF_TRANSACTIONS = [
  { label: "Confidential wrap", hash: settlementEvidence.confidentialWrapTransaction },
  { label: "Confidential deposit", hash: settlementEvidence.confidentialDepositTransaction },
  { label: "Settlement request", hash: settlementEvidence.requestTransaction },
  { label: "Finalization", hash: settlementEvidence.finalizationTransaction },
] as const

function ExplorerLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-1 font-mono text-sm underline-offset-4 hover:underline"
    >
      {children}
      <ArrowUpRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
    </a>
  )
}

export function DeploymentEvidence() {
  const amount = formatEther(BigInt(settlementEvidence.amountWei))
  const aWethBefore = formatEther(BigInt(settlementEvidence.adapterAWethBefore))
  const aWethAfter = formatEther(BigInt(settlementEvidence.adapterAWethAfter))

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Live deployment</CardTitle>
            <Badge variant="secondary">Verified</Badge>
          </div>
          <CardDescription>
            Yield-aware, wrapper-backed contracts currently serving this interface.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {CONTRACTS.map((contract, index) => (
            <div key={contract.label} className="flex flex-col gap-3">
              {index > 0 && <Separator />}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">{contract.label}</span>
                <ExplorerLink href={explorerAddress(contract.address)}>
                  {shortenAddress(contract.address)}
                </ExplorerLink>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>End-to-end proof</CardTitle>
            <Badge variant="secondary">
              <CheckCircle2Icon data-icon="inline-start" />
              Aave supply confirmed
            </Badge>
          </div>
          <CardDescription>
            A real {amount} WETH deposit traced from confidential wrap to Aave V3 settlement on
            Sepolia.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Encrypted handle</span>
            <span className="font-mono">{shortenHandle(settlementEvidence.encryptedHandle)}</span>
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Decrypted aggregate</span>
            <span className="font-mono tabular-nums">{amount} WETH</span>
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Adapter aWETH</span>
            <span className="font-mono tabular-nums">
              {aWethBefore} → {aWethAfter}
            </span>
          </div>
          <Separator />
          {PROOF_TRANSACTIONS.map((transaction) => (
            <div key={transaction.label} className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">{transaction.label}</span>
              <ExplorerLink href={explorerTx(transaction.hash)}>
                {transaction.hash.slice(0, 10)}…
              </ExplorerLink>
            </div>
          ))}
        </CardContent>
      </Card>

    </div>
  )
}
