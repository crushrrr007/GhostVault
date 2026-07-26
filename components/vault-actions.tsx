"use client"

import { readContract, waitForTransactionReceipt, writeContract } from "wagmi/actions"
import {
  ArrowDownToLineIcon,
  EyeIcon,
  LockKeyholeIcon,
  ShieldCheckIcon,
} from "lucide-react"
import { useState } from "react"
import { formatEther, isAddress, parseEther, parseEventLogs } from "viem"
import { useAccount, useConfig, useWalletClient } from "wagmi"

import { FlowSteps } from "@/components/flow-steps"
import { SettlementPanel } from "@/components/settlement-panel"
import type { RevealedPosition } from "@/components/vault-overview"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useFlow } from "@/hooks/use-flow"
import { useVaultData } from "@/hooks/use-vault-data"
import {
  currentDeployment,
  erc20Abi,
  ghostVaultAbi,
  wrapperAbi,
  ZERO_HANDLE,
} from "@/lib/contracts"
import { shortenHandle } from "@/lib/format"
import {
  decryptOwnHandle,
  encryptAmountForContract,
  fetchPublicProof,
} from "@/lib/nox-browser"
import { REQUIRED_CHAIN } from "@/lib/web3"

const DEPOSIT_STEPS = [
  { id: "wrap-eth", label: "Wrap ETH into WETH" },
  { id: "approve", label: "Approve WETH for the confidential wrapper" },
  { id: "confidential-wrap", label: "Wrap WETH 1:1 into the ERC-7984 token" },
  { id: "operator", label: "Authorize the vault as ERC-7984 operator" },
  { id: "encrypt", label: "Create Nox encrypted input handle" },
  { id: "deposit", label: "Confidential deposit into GhostVault" },
] as const

const WITHDRAW_STEPS = [
  { id: "encrypt", label: "Encrypt the share amount" },
  { id: "request", label: "Request withdrawal (private share debit)" },
  { id: "proof", label: "Await Nox public decryption proof" },
  { id: "finalize", label: "Finalize and release Aave assets" },
] as const

const AUDITOR_STEPS = [{ id: "grant", label: "Grant auditor ACL access" }] as const

export type VaultActionTab = "deposit" | "settle" | "withdraw" | "auditor"

export function VaultActions({
  tab,
  onTabChange,
  revealed,
}: {
  tab: VaultActionTab
  onTabChange: (tab: VaultActionTab) => void
  /** The user's decrypted position, if they clicked Reveal. Used to prefill Max. */
  revealed?: RevealedPosition | null
}) {
  const { address, isConnected, chainId } = useAccount()
  const config = useConfig()
  const { data: walletClient } = useWalletClient()
  const vault = useVaultData()

  const [depositAmount, setDepositAmount] = useState("")
  const [withdrawShares, setWithdrawShares] = useState("")
  const [recipient, setRecipient] = useState("")
  const [auditor, setAuditor] = useState("")

  // "View as auditor": inspect a depositor whose handle was granted to you.
  const [inspectAddress, setInspectAddress] = useState("")
  const [inspecting, setInspecting] = useState(false)
  const [inspectResult, setInspectResult] = useState<string | null>(null)
  const [inspectError, setInspectError] = useState<string | null>(null)

  const depositFlow = useFlow(DEPOSIT_STEPS)
  const withdrawFlow = useFlow(WITHDRAW_STEPS)
  const auditorFlow = useFlow(AUDITOR_STEPS)

  const onCorrectChain = chainId === REQUIRED_CHAIN.id
  const canTransact = isConnected && onCorrectChain && Boolean(walletClient)
  const disabledReason = !isConnected
    ? "Connect a wallet to continue."
    : !onCorrectChain
      ? "Switch to Ethereum Sepolia to continue."
      : !walletClient
        ? "Waiting for the wallet client to initialize."
        : null

  const parsedDeposit = safeParse(depositAmount)
  const parsedShares = safeParse(withdrawShares)

  // viem's writeContract parameters are a discriminated union keyed on the ABI,
  // which collapses (and drops `value`) when funnelled through a single helper.
  // The ABIs here are generated from the verified Solidity sources, so we accept
  // a structural shape and cast at the boundary.
  async function send(request: {
    address: `0x${string}`
    abi: readonly unknown[]
    functionName: string
    args?: readonly unknown[]
    value?: bigint
  }) {
    const hash = await writeContract(
      config,
      request as unknown as Parameters<typeof writeContract>[1],
    )
    await waitForTransactionReceipt(config, { hash })
    return hash
  }

  function handleDeposit() {
    void depositFlow.run(async (flow) => {
      if (!walletClient || !address) throw new Error("Wallet unavailable")
      if (!parsedDeposit) throw new Error("Enter a valid amount greater than zero")
      const amount = parsedDeposit

      if (vault.settlementInFlight) {
        throw new Error(
          "A settlement is in flight. Open the Settle tab and finish it first -- deposits resume immediately after.",
        )
      }

      // 1. Only mint WETH if the wallet does not already hold enough.
      const wethBalance = vault.wethBalance ?? 0n
      if (wethBalance < amount) {
        const shortfall = amount - wethBalance
        flow.begin("wrap-eth", `Depositing ${formatEther(shortfall)} ETH into WETH`)
        const hash = await send({
          address: currentDeployment.asset,
          abi: erc20Abi,
          functionName: "deposit",
          value: shortfall,
        })
        flow.succeed("wrap-eth", `Wrapped ${formatEther(shortfall)} ETH`, hash)
      } else {
        flow.skip("wrap-eth", "Wallet already holds enough WETH")
      }

      // 2. Approve only when the existing allowance is short.
      if ((vault.wethAllowance ?? 0n) < amount) {
        flow.begin("approve", "Approving the wrapper to pull WETH")
        const hash = await send({
          address: currentDeployment.asset,
          abi: erc20Abi,
          functionName: "approve",
          args: [currentDeployment.confidentialAsset, amount],
        })
        flow.succeed("approve", "Allowance set", hash)
      } else {
        flow.skip("approve", "Existing allowance is sufficient")
      }

      // 3. Fund the confidential token. This backing transfer is public by design.
      flow.begin("confidential-wrap", "Minting funded confidential WETH")
      const wrapHash = await send({
        address: currentDeployment.confidentialAsset,
        abi: wrapperAbi,
        functionName: "wrap",
        args: [address, amount],
      })
      flow.succeed("confidential-wrap", "Confidential balance funded 1:1", wrapHash)

      // 4. The vault must be an operator to pull the confidential balance.
      if (!vault.isVaultOperator) {
        const until = BigInt(Math.floor(Date.now() / 1000) + 3600)
        flow.begin("operator", "Granting the vault a one-hour operator window")
        const hash = await send({
          address: currentDeployment.confidentialAsset,
          abi: wrapperAbi,
          functionName: "setOperator",
          args: [currentDeployment.vault, until],
        })
        flow.succeed("operator", "Vault authorized as operator", hash)
      } else {
        flow.skip("operator", "Vault is already an authorized operator")
      }

      // 5. The gateway binds this handle to the connected address, so it must be
      //    produced here in the browser rather than on the server.
      flow.begin("encrypt", "Requesting an encrypted handle from the Nox gateway")
      const { handle, handleProof } = await encryptAmountForContract({
        walletClient,
        amount,
        contract: currentDeployment.vault,
      })
      flow.succeed("encrypt", `Handle ${shortenHandle(handle)}`)

      // 6. The deposited amount is never revealed on-chain.
      flow.begin("deposit", "Submitting the confidential deposit")
      const depositHash = await send({
        address: currentDeployment.vault,
        abi: ghostVaultAbi,
        functionName: "depositConfidential",
        args: [handle, handleProof],
      })
      flow.succeed("deposit", "Encrypted shares credited", depositHash)

      setDepositAmount("")
      vault.refetch()
      return "Deposit complete. Your share balance is encrypted; the vault aggregate stays pending until settlement."
    })
  }

  function handleWithdraw() {
    void withdrawFlow.run(async (flow) => {
      if (!walletClient || !address) throw new Error("Wallet unavailable")
      if (!parsedShares) throw new Error("Enter a valid share amount greater than zero")
      const target = recipient.trim() === "" ? address : recipient.trim()
      if (!isAddress(target)) throw new Error("Recipient must be a valid address")
      if (!vault.hasShares) throw new Error("No encrypted balance yet. Deposit first.")

      flow.begin("encrypt", "Encrypting the requested share amount")
      const { handle, handleProof } = await encryptAmountForContract({
        walletClient,
        amount: parsedShares,
        contract: currentDeployment.vault,
      })
      flow.succeed("encrypt", `Handle ${shortenHandle(handle)}`)

      // An overdraw resolves to zero inside the contract without revealing the balance.
      flow.begin("request", "Debiting encrypted shares")
      const requestHash = await writeContract(config, {
        address: currentDeployment.vault,
        abi: ghostVaultAbi,
        functionName: "requestWithdrawal",
        args: [handle, handleProof, target],
      })
      const receipt = await waitForTransactionReceipt(config, { hash: requestHash })
      const [event] = parseEventLogs({
        abi: ghostVaultAbi,
        eventName: "WithdrawalRequested",
        logs: receipt.logs,
      })
      if (!event) throw new Error("WithdrawalRequested event not found")
      const withdrawalId = event.args.withdrawalId
      const acceptedHandle = event.args.handle
      flow.succeed("request", `Withdrawal #${withdrawalId} recorded`, requestHash)

      flow.begin("proof", "Polling the Nox gateway. This usually takes under a minute.")
      const proof = await fetchPublicProof(acceptedHandle)
      // The contract clamps an overdraw to zero rather than reverting, to avoid
      // leaking the balance. Zero accepted shares means nothing will be paid
      // out, so stop here instead of reporting a successful withdrawal.
      if (proof.value === 0n) {
        vault.refetch()
        // `run` marks the active step ("proof") as errored from this throw.
        throw new Error(
          "Zero shares accepted: you requested more shares than you hold, so nothing was withdrawn and no funds will arrive. Click \"Reveal my balance\" above, then \"Use max\" to redeem your exact share count.",
        )
      }

      flow.succeed("proof", `Accepted shares decrypted: ${formatEther(proof.value)} shares`)

      flow.begin("finalize", "Redeeming from Aave V3")
      const finalizeHash = await send({
        address: currentDeployment.vault,
        abi: ghostVaultAbi,
        functionName: "finalizeWithdrawal",
        args: [withdrawalId, proof.decryptionProof],
      })
      flow.succeed("finalize", "Assets released to the recipient", finalizeHash)

      setWithdrawShares("")
      vault.refetch()

      const shortTarget = `${target.slice(0, 6)}…${target.slice(-4)}`
      return `Redeemed ${formatEther(proof.value)} shares. The WETH was sent to ${shortTarget} in the finalization transaction above — check that address now.`
    })
  }

  /**
   * Decrypts another depositor's share balance. This only succeeds if that
   * depositor previously called `grantAuditor` with the connected address --
   * Nox enforces the ACL check inside `decrypt`, so an ungranted caller simply
   * cannot read the value.
   */
  async function handleInspect() {
    const target = inspectAddress.trim()
    setInspectResult(null)
    setInspectError(null)

    if (!isAddress(target)) {
      setInspectError("Enter a valid depositor address")
      return
    }
    if (!walletClient) {
      setInspectError("Connect a wallet first")
      return
    }

    setInspecting(true)
    try {
      const handle = await readContract(config, {
        address: currentDeployment.vault,
        abi: ghostVaultAbi,
        functionName: "encryptedShareHandle",
        args: [target as `0x${string}`],
      })

      if (handle === ZERO_HANDLE) {
        throw new Error("That address has no encrypted balance in this vault yet.")
      }

      const shares = await decryptOwnHandle({ walletClient, handle })
      const worth =
        vault.totalShares !== null && vault.totalShares > 0n && vault.totalAssets !== null
          ? ` (~${formatEther((shares * vault.totalAssets) / vault.totalShares)} WETH)`
          : ""
      setInspectResult(`${formatEther(shares)} shares${worth}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : "Decryption failed"
      // The SDK rejects an unauthorized viewer rather than returning a value.
      setInspectError(
        /viewer|not allowed|unauthor|acl/i.test(message)
          ? "You are not an authorized viewer for that address. They must call Grant auditor with your address first."
          : message,
      )
    } finally {
      setInspecting(false)
    }
  }

  function handleGrantAuditor() {
    void auditorFlow.run(async (flow) => {
      const target = auditor.trim()
      if (!isAddress(target)) throw new Error("Enter a valid auditor address")
      if (!vault.hasShares) throw new Error("No encrypted balance yet. Deposit first.")

      flow.begin("grant", `Granting ${target} access to your current handle`)
      const hash = await send({
        address: currentDeployment.vault,
        abi: ghostVaultAbi,
        functionName: "grantAuditor",
        args: [target],
      })
      flow.succeed("grant", "Auditor can now decrypt this handle", hash)

      setAuditor("")
      vault.refetch()
      return "Access granted for your current share handle. Future handles need a new grant."
    })
  }

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => onTabChange(value as VaultActionTab)}
      className="w-full"
    >
      <TabsList variant="line" className="w-full justify-start overflow-x-auto">
        <TabsTrigger value="deposit">1 · Deposit</TabsTrigger>
        <TabsTrigger value="settle">2 · Settle</TabsTrigger>
        <TabsTrigger value="withdraw">3 · Withdraw</TabsTrigger>
        <TabsTrigger value="auditor">Auditor</TabsTrigger>
      </TabsList>

      <TabsContent value="settle">
        <SettlementPanel />
      </TabsContent>

      <TabsContent value="deposit">
        <Card>
          <CardHeader>
            <CardTitle>Enter the private vault</CardTitle>
            <CardDescription>
              Wrap WETH 1:1, then transfer the encrypted balance into GhostVault.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="deposit-amount">Amount</FieldLabel>
                <Input
                  id="deposit-amount"
                  inputMode="decimal"
                  placeholder="0.0001"
                  value={depositAmount}
                  onChange={(event) => setDepositAmount(event.target.value)}
                  disabled={!canTransact || depositFlow.isRunning}
                />
                <FieldDescription>
                  {vault.wethBalance === null
                    ? "The wrap amount is public. Your vault deposit and resulting shares are encrypted."
                    : `Wallet holds ${formatEther(vault.wethBalance)} WETH. Missing WETH is minted from ETH automatically.`}
                </FieldDescription>
              </Field>
              <Alert>
                <LockKeyholeIcon />
                <AlertTitle>Public funding, private accounting</AlertTitle>
                <AlertDescription>
                  The 1:1 wrapper backing transfer is visible on-chain. The deposited amount and
                  your resulting share balance are not.
                </AlertDescription>
              </Alert>
              <FlowSteps steps={depositFlow.steps} />
              {depositFlow.result && (
                <Alert>
                  <ShieldCheckIcon />
                  <AlertTitle>Deposit confirmed</AlertTitle>
                  <AlertDescription>{depositFlow.result}</AlertDescription>
                </Alert>
              )}
              {depositFlow.error && (
                <Alert variant="destructive">
                  <AlertTitle>Deposit failed</AlertTitle>
                  <AlertDescription>{depositFlow.error}</AlertDescription>
                </Alert>
              )}
            </FieldGroup>
          </CardContent>
          <CardFooter className="flex-col items-stretch gap-2">
            <Button
              size="lg"
              onClick={handleDeposit}
              disabled={!canTransact || depositFlow.isRunning || !parsedDeposit}
            >
              <ArrowDownToLineIcon data-icon="inline-start" />
              {depositFlow.isRunning ? "Depositing…" : "Wrap and deposit"}
            </Button>
            {disabledReason && (
              <p className="text-sm leading-relaxed text-muted-foreground">{disabledReason}</p>
            )}
          </CardFooter>
        </Card>
      </TabsContent>

      <TabsContent value="withdraw">
        <Card>
          <CardHeader>
            <CardTitle>Redeem private shares</CardTitle>
            <CardDescription>
              Request an encrypted share debit. Assets become public only after proof finalization.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <div className="flex items-center justify-between">
                  <FieldLabel htmlFor="withdraw-shares">Shares to redeem</FieldLabel>
                  {revealed != null && revealed.shares > 0n && (
                    <button
                      type="button"
                      className="text-xs text-primary underline underline-offset-2 hover:no-underline disabled:pointer-events-none disabled:opacity-50"
                      disabled={!canTransact || withdrawFlow.isRunning}
                      onClick={() => setWithdrawShares(formatEther(revealed.shares))}
                    >
                      Use max ({formatEther(revealed.shares)})
                    </button>
                  )}
                </div>
                <Input
                  id="withdraw-shares"
                  inputMode="decimal"
                  placeholder="0.0001"
                  value={withdrawShares}
                  onChange={(event) => setWithdrawShares(event.target.value)}
                  disabled={!canTransact || withdrawFlow.isRunning}
                />
                <FieldDescription>
                  {revealed == null
                    ? "Denominated in shares, not WETH. Reveal your balance above to fill this in exactly -- requesting more shares than you hold silently settles to zero."
                    : `You hold ${formatEther(revealed.shares)} shares, worth ~${formatEther(revealed.wethValue)} WETH. Enter shares here; requesting more than you hold settles to zero without revealing anything.`}
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="withdraw-recipient">Recipient</FieldLabel>
                <Input
                  id="withdraw-recipient"
                  placeholder={address ?? "0x…"}
                  className="font-mono"
                  value={recipient}
                  onChange={(event) => setRecipient(event.target.value)}
                  disabled={!canTransact || withdrawFlow.isRunning}
                />
                <FieldDescription>
                  Defaults to your connected wallet. A fresh address breaks the on-chain link to
                  your deposit.
                </FieldDescription>
              </Field>
              <Alert>
                <EyeIcon />
                <AlertTitle>Public exit boundary</AlertTitle>
                <AlertDescription>
                  Accepted shares are decrypted by proof, then priced at the live public exchange
                  rate.
                </AlertDescription>
              </Alert>
              <FlowSteps steps={withdrawFlow.steps} />
              {withdrawFlow.result && (
                <Alert>
                  <ShieldCheckIcon />
                  <AlertTitle>Withdrawal complete</AlertTitle>
                  <AlertDescription>
                    {withdrawFlow.result}
                    <span className="mt-1 block text-muted-foreground">
                      The vault balance above refreshes automatically within a few seconds.
                    </span>
                  </AlertDescription>
                </Alert>
              )}
              {withdrawFlow.error && (
                <Alert variant="destructive">
                  <AlertTitle>Withdrawal failed</AlertTitle>
                  <AlertDescription>{withdrawFlow.error}</AlertDescription>
                </Alert>
              )}
            </FieldGroup>
          </CardContent>
          <CardFooter className="flex-col items-stretch gap-2">
            <Button
              size="lg"
              onClick={handleWithdraw}
              disabled={!canTransact || withdrawFlow.isRunning || !parsedShares || !vault.hasShares}
            >
              {withdrawFlow.isRunning ? "Withdrawing…" : "Request withdrawal"}
            </Button>
            {disabledReason ? (
              <p className="text-sm leading-relaxed text-muted-foreground">{disabledReason}</p>
            ) : (
              !vault.hasShares && (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  No encrypted share handle found for this wallet yet.
                </p>
              )
            )}
          </CardFooter>
        </Card>
      </TabsContent>

      <TabsContent value="auditor">
        <Card>
          <CardHeader>
            <CardTitle>Grant selective visibility</CardTitle>
            <CardDescription>
              Allow an auditor to decrypt your current encrypted share handle.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="auditor-address">Auditor address</FieldLabel>
                <Input
                  id="auditor-address"
                  placeholder="0x…"
                  className="font-mono"
                  value={auditor}
                  onChange={(event) => setAuditor(event.target.value)}
                  disabled={!canTransact || auditorFlow.isRunning}
                />
                <FieldDescription>
                  Nox ACL grants are append-only and apply to the current handle
                  {vault.hasShares ? ` (${shortenHandle(vault.encryptedShareHandle)})` : ""}. Future
                  balance handles need a new grant.
                </FieldDescription>
              </Field>
              <FlowSteps steps={auditorFlow.steps} />
              {auditorFlow.result && (
                <Alert>
                  <ShieldCheckIcon />
                  <AlertTitle>Auditor added</AlertTitle>
                  <AlertDescription>{auditorFlow.result}</AlertDescription>
                </Alert>
              )}
              {auditorFlow.error && (
                <Alert variant="destructive">
                  <AlertTitle>Grant failed</AlertTitle>
                  <AlertDescription>{auditorFlow.error}</AlertDescription>
                </Alert>
              )}
            </FieldGroup>
          </CardContent>
          <CardFooter className="flex-col items-stretch gap-2">
            <Button
              size="lg"
              onClick={handleGrantAuditor}
              disabled={
                !canTransact || auditorFlow.isRunning || !isAddress(auditor.trim()) || !vault.hasShares
              }
            >
              <ShieldCheckIcon data-icon="inline-start" />
              {auditorFlow.isRunning ? "Granting…" : "Grant auditor access"}
            </Button>
            {disabledReason ? (
              <p className="text-sm leading-relaxed text-muted-foreground">{disabledReason}</p>
            ) : (
              !vault.hasShares && (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Deposit first so there is an encrypted handle to share.
                </p>
              )
            )}
          </CardFooter>
        </Card>

        <Card className="mt-4">
          <CardHeader>
            <CardTitle>View as an auditor</CardTitle>
            <CardDescription>
              Decrypt a depositor&apos;s balance after they granted your address access.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="inspect-address">Depositor address</FieldLabel>
                <Input
                  id="inspect-address"
                  placeholder="0x…"
                  className="font-mono"
                  value={inspectAddress}
                  onChange={(event) => setInspectAddress(event.target.value)}
                  disabled={!canTransact || inspecting}
                />
                <FieldDescription>
                  Reads their handle from the vault, then decrypts it in your browser. Works only
                  if they granted your connected address — otherwise Nox refuses.
                </FieldDescription>
              </Field>
              {inspectResult && (
                <Alert>
                  <EyeIcon />
                  <AlertTitle>Balance decrypted</AlertTitle>
                  <AlertDescription>{inspectResult}</AlertDescription>
                </Alert>
              )}
              {inspectError && (
                <Alert variant="destructive">
                  <AlertTitle>Cannot decrypt</AlertTitle>
                  <AlertDescription>{inspectError}</AlertDescription>
                </Alert>
              )}
            </FieldGroup>
          </CardContent>
          <CardFooter className="flex-col items-stretch gap-2">
            <Button
              size="lg"
              variant="outline"
              onClick={handleInspect}
              disabled={!canTransact || inspecting || !isAddress(inspectAddress.trim())}
            >
              <EyeIcon data-icon="inline-start" />
              {inspecting ? "Decrypting…" : "Decrypt their balance"}
            </Button>
            {disabledReason && (
              <p className="text-sm leading-relaxed text-muted-foreground">{disabledReason}</p>
            )}
          </CardFooter>
        </Card>
      </TabsContent>
    </Tabs>
  )
}

function safeParse(value: string) {
  const trimmed = value.trim()
  if (trimmed === "") return null
  try {
    const parsed = parseEther(trimmed)
    return parsed > 0n ? parsed : null
  } catch {
    return null
  }
}
