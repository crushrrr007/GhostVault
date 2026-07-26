"use client"

import { useCallback, useRef, useState } from "react"
import { useAccount, useReadContracts } from "wagmi"

import {
  currentDeployment,
  erc20Abi,
  ghostVaultAbi,
  wrapperAbi,
  ZERO_HANDLE,
} from "@/lib/contracts"

// After a transaction, poll every 4 seconds for 30 seconds so the balance
// update shows within one or two blocks rather than waiting a full 12-second
// interval.
const FAST_INTERVAL = 4_000
const NORMAL_INTERVAL = 12_000
const FAST_DURATION_MS = 30_000

/**
 * Live vault state read straight from the Sepolia deployment.
 * Nothing here is mocked -- every value is an eth_call through /api/rpc.
 */
export function useVaultData() {
  const { address } = useAccount()
  // Boolean state rather than a deadline timestamp: reading a clock during
  // render is impure and makes the polling interval non-deterministic.
  const [isFast, setIsFast] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const interval = isFast ? FAST_INTERVAL : NORMAL_INTERVAL

  const vaultReads = useReadContracts({
    contracts: [
      { address: currentDeployment.vault, abi: ghostVaultAbi, functionName: "totalAssets" },
      { address: currentDeployment.vault, abi: ghostVaultAbi, functionName: "totalShares" },
      { address: currentDeployment.vault, abi: ghostVaultAbi, functionName: "settlementInFlight" },
      { address: currentDeployment.vault, abi: ghostVaultAbi, functionName: "nextSettlementId" },
      { address: currentDeployment.vault, abi: ghostVaultAbi, functionName: "pendingAggregateHandle" },
      {
        address: currentDeployment.aToken,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [currentDeployment.adapter],
      },
    ],
    query: { refetchInterval: interval },
  })

  const accountReads = useReadContracts({
    contracts: address
      ? [
          {
            address: currentDeployment.vault,
            abi: ghostVaultAbi,
            functionName: "encryptedShareHandle",
            args: [address],
          },
          {
            address: currentDeployment.confidentialAsset,
            abi: wrapperAbi,
            functionName: "confidentialBalanceOf",
            args: [address],
          },
          {
            address: currentDeployment.confidentialAsset,
            abi: wrapperAbi,
            functionName: "isOperator",
            args: [address, currentDeployment.vault],
          },
          {
            address: currentDeployment.asset,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [address],
          },
          {
            address: currentDeployment.asset,
            abi: erc20Abi,
            functionName: "allowance",
            args: [address, currentDeployment.confidentialAsset],
          },
        ]
      : [],
    query: { enabled: Boolean(address), refetchInterval: interval },
  })

  const [totalAssets, totalShares, settlementInFlight, nextSettlementId, pendingHandle, adapterATokens] =
    vaultReads.data ?? []

  const [shareHandle, confidentialBalanceHandle, isOperator, wethBalance, wethAllowance] =
    accountReads.data ?? []

  const pendingAggregateHandle = (pendingHandle?.result as `0x${string}` | undefined) ?? ZERO_HANDLE
  const encryptedShareHandle = (shareHandle?.result as `0x${string}` | undefined) ?? ZERO_HANDLE

  return {
    isLoading: vaultReads.isLoading,
    isError: vaultReads.isError,
    error: vaultReads.error,
    /** Call after any transaction. Immediately refetches and polls fast for 30s. */
    refetch: useCallback(() => {
      setIsFast(true)
      void vaultReads.refetch()
      void accountReads.refetch()
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => setIsFast(false), FAST_DURATION_MS)
    }, [vaultReads, accountReads]),

    totalAssets: (totalAssets?.result as bigint | undefined) ?? null,
    totalShares: (totalShares?.result as bigint | undefined) ?? null,
    adapterATokens: (adapterATokens?.result as bigint | undefined) ?? null,
    settlementInFlight: (settlementInFlight?.result as boolean | undefined) ?? false,
    nextSettlementId: (nextSettlementId?.result as bigint | undefined) ?? null,

    pendingAggregateHandle,
    hasPendingAggregate: pendingAggregateHandle !== ZERO_HANDLE,

    encryptedShareHandle,
    hasShares: encryptedShareHandle !== ZERO_HANDLE,
    confidentialBalanceHandle:
      (confidentialBalanceHandle?.result as `0x${string}` | undefined) ?? ZERO_HANDLE,
    isVaultOperator: (isOperator?.result as boolean | undefined) ?? false,
    wethBalance: (wethBalance?.result as bigint | undefined) ?? null,
    wethAllowance: (wethAllowance?.result as bigint | undefined) ?? null,
  }
}
