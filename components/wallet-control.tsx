"use client"

import { LogOutIcon, RadioTowerIcon, WalletIcon } from "lucide-react"
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { shortenAddress } from "@/lib/format"
import { REQUIRED_CHAIN } from "@/lib/web3"

export function WalletControl() {
  const { address, chainId, isConnected } = useAccount()
  const { connect, connectors, isPending: isConnecting } = useConnect()
  const { disconnect } = useDisconnect()
  const { switchChain, isPending: isSwitching } = useSwitchChain()
  const injectedConnector = connectors[0]

  if (!isConnected) {
    return (
      <Button
        size="lg"
        onClick={() => injectedConnector && connect({ connector: injectedConnector })}
        disabled={!injectedConnector || isConnecting}
      >
        <WalletIcon data-icon="inline-start" />
        {isConnecting ? "Check wallet" : "Connect wallet"}
      </Button>
    )
  }

  if (chainId !== REQUIRED_CHAIN.id) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Badge variant="destructive">Wrong network</Badge>
        <Button
          size="lg"
          onClick={() => switchChain({ chainId: REQUIRED_CHAIN.id })}
          disabled={isSwitching}
        >
          <RadioTowerIcon data-icon="inline-start" />
          {isSwitching ? "Switching" : "Switch to Sepolia"}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Badge variant="outline">Sepolia</Badge>
      <Button variant="outline" size="lg" onClick={() => disconnect()}>
        <span className="font-mono">{shortenAddress(address)}</span>
        <LogOutIcon data-icon="inline-end" />
      </Button>
    </div>
  )
}
