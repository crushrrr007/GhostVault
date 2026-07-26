"use client"

import { readContract, waitForTransactionReceipt, writeContract } from "wagmi/actions"
import { LayersIcon, PlayIcon } from "lucide-react"
import { formatEther, parseEventLogs } from "viem"
import { useAccount, useConfig } from "wagmi"

import { FlowSteps } from "@/components/flow-steps"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { useFlow } from "@/hooks/use-flow"
import { useVaultData } from "@/hooks/use-vault-data"
import { currentDeployment, ghostVaultAbi } from "@/lib/contracts"
import { shortenHandle } from "@/lib/format"
import { fetchPublicProof } from "@/lib/nox-browser"
import { REQUIRED_CHAIN } from "@/lib/web3"

const SETTLEMENT_STEPS = [
  { id: "request", label: "Freeze the encrypted aggregate" },
  { id: "proof", label: "Await Nox public decryption proof" },
  { id: "finalize", label: "Supply the public aggregate to Aave V3" },
] as const

const SETTLEMENT_STATUS_PENDING = 1

export function SettlementPanel() {
  const { isConnected, chainId } = useAccount()
  const config = useConfig()
  const vault = useVaultData()
  const flow = useFlow(SETTLEMENT_STEPS)

  const onCorrectChain = chainId === REQUIRED_CHAIN.id
  const canSettle = isConnected && onCorrectChain

  function handleSettle() {
    void flow.run(async (step) => {
      if (!vault.hasPendingAggregate && !vault.settlementInFlight) {
        throw new Error("No pending aggregate to settle. Make a confidential deposit first.")
      }

      let settlementId: bigint
      let handle: `0x${string}`

      if (vault.settlementInFlight) {
        // A batch is already frozen (e.g. an earlier run stopped before
        // finalizing). Requesting again would revert -- resume it instead.
        const nextId = await readContract(config, {
          address: currentDeployment.vault,
          abi: ghostVaultAbi,
          functionName: "nextSettlementId",
        })
        settlementId = nextId - 1n
        const frozen = await readContract(config, {
          address: currentDeployment.vault,
          abi: ghostVaultAbi,
          functionName: "settlement",
          args: [settlementId],
        })
        const [frozenHandle, status] = frozen
        if (status !== SETTLEMENT_STATUS_PENDING) {
          throw new Error(`Settlement #${settlementId} is not pending; refresh and retry.`)
        }
        handle = frozenHandle
        step.skip("request", `Resuming frozen settlement #${settlementId}`)
      } else {
        // Deposits pause while a batch is in flight so every settlement prices
        // against one coherent snapshot.
        step.begin("request", "Requesting the batch unwrap")
        const requestHash = await writeContract(config, {
          address: currentDeployment.vault,
          abi: ghostVaultAbi,
          functionName: "requestSettlement",
        })
        const receipt = await waitForTransactionReceipt(config, { hash: requestHash })
        const [event] = parseEventLogs({
          abi: ghostVaultAbi,
          eventName: "SettlementRequested",
          logs: receipt.logs,
        })
        if (!event) throw new Error("SettlementRequested event not found")
        settlementId = event.args.settlementId
        handle = event.args.handle
        step.succeed("request", `Settlement #${settlementId} frozen`, requestHash)
      }

      step.begin(
        "proof",
        `Polling the gateway for ${shortenHandle(handle)}. Fresh batches can take a minute or two.`,
      )
      const proof = await fetchPublicProof(handle, { attempts: 36, delayMs: 5_000 })
      step.succeed("proof", `Aggregate decrypted: ${formatEther(proof.value)} WETH`)

      // Only the batch total ever becomes public -- never an individual deposit.
      step.begin("finalize", "Supplying to Aave V3")
      const finalizeHash = await writeContract(config, {
        address: currentDeployment.vault,
        abi: ghostVaultAbi,
        functionName: "finalizeSettlement",
        args: [settlementId, proof.decryptionProof],
        gas: 1_000_000n,
      })
      await waitForTransactionReceipt(config, { hash: finalizeHash })
      step.succeed("finalize", "Aave position increased", finalizeHash)

      vault.refetch()
      return `Batch of ${formatEther(proof.value)} WETH supplied to Aave. Only this aggregate was revealed.`
    })
  }

  const status = vault.settlementInFlight
    ? { label: "Frozen batch awaiting proof", variant: "secondary" as const }
    : vault.hasPendingAggregate
      ? { label: "Deposits ready to settle", variant: "secondary" as const }
      : { label: "Nothing to settle yet", variant: "outline" as const }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Settle the batch into Aave</CardTitle>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
        <CardDescription>
          All deposits accumulate as one encrypted sum. Settling reveals only that batch total and
          supplies it to Aave V3 -- never any individual deposit.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Encrypted batch</span>
            <span className="font-mono">
              {vault.settlementInFlight
                ? "frozen, awaiting proof"
                : vault.hasPendingAggregate
                  ? shortenHandle(vault.pendingAggregateHandle)
                  : "empty"}
            </span>
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Settlements completed</span>
            <span className="font-mono tabular-nums">
              {vault.nextSettlementId === null ? "—" : vault.nextSettlementId.toString()}
            </span>
          </div>
        </div>

        {vault.settlementInFlight && (
          <Alert>
            <LayersIcon />
            <AlertTitle>Deposits paused</AlertTitle>
            <AlertDescription>
              A batch is frozen mid-settlement. Run settlement below to finish it and resume
              deposits -- it picks up where the last attempt stopped.
            </AlertDescription>
          </Alert>
        )}

        <FlowSteps steps={flow.steps} />

        {flow.result && (
          <Alert>
            <LayersIcon />
            <AlertTitle>Settlement finalized</AlertTitle>
            <AlertDescription>{flow.result}</AlertDescription>
          </Alert>
        )}
        {flow.error && (
          <Alert variant="destructive">
            <AlertTitle>Settlement failed</AlertTitle>
            <AlertDescription>{flow.error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-2">
        <Button
          size="lg"
          onClick={handleSettle}
          disabled={!canSettle || flow.isRunning || (!vault.hasPendingAggregate && !vault.settlementInFlight)}
        >
          <PlayIcon data-icon="inline-start" />
          {flow.isRunning
            ? "Settling…"
            : vault.settlementInFlight
              ? "Resume settlement"
              : "Run settlement"}
        </Button>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {!isConnected
            ? "Connect a wallet to run settlement."
            : !onCorrectChain
              ? "Switch to Ethereum Sepolia to run settlement."
              : "Permissionless: anyone can settle a pending batch."}
        </p>
      </CardFooter>
    </Card>
  )
}
