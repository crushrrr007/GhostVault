import type { Metadata } from "next"

import { GhostVaultDashboard } from "@/components/ghost-vault-dashboard"

export const metadata: Metadata = {
  title: "Vault · GhostVault",
  description:
    "Deposit WETH privately, settle the encrypted batch into Aave V3, and withdraw — live on Ethereum Sepolia.",
}

export default function VaultPage() {
  return <GhostVaultDashboard />
}
