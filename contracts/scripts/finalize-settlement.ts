import { readFile, writeFile } from "node:fs/promises"
import { privateKeyToAccount } from "viem/accounts"
import {
  createPublicClient,
  createWalletClient,
  formatUnits,
  http,
} from "viem"
import { sepolia } from "viem/chains"

const VAULT = "0x3948d2cd4ea856301b3a9fa686cb968bbc7653d4" as const
const ADAPTER = "0x19B42704D081821C0Da9f6F4C4Cee09A31B15c36" as const
const USDC = "0x94a9D9AC8a22534E3FaCa9F4e7F2E2cf85d5E4C8" as const
const AUSDC = "0x16dA4541aD1807f4443d92D26044C1147406EB80" as const
const EVIDENCE_PATH = "contracts/deployments/sepolia-settlement.json"
const rpcUrl = process.env.SEPOLIA_RPC_URL
const rawKey = process.env.DEPLOYER_PRIVATE_KEY

if (!rpcUrl || !rawKey) {
  throw new Error("SEPOLIA_RPC_URL and DEPLOYER_PRIVATE_KEY are required")
}

const evidence = JSON.parse(await readFile(EVIDENCE_PATH, "utf8")) as {
  settlementId: string
  amountUsdcUnits: string
  decryptionProof: `0x${string}`
  [key: string]: unknown
}
const amount = BigInt(evidence.amountUsdcUnits)
const account = privateKeyToAccount(
  (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as `0x${string}`,
)
const transport = http(rpcUrl)
const publicClient = createPublicClient({ chain: sepolia, transport })
const walletClient = createWalletClient({ account, chain: sepolia, transport })
const erc20Abi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [{ type: "address" }, { type: "uint256" }],
    outputs: [{ type: "bool" }],
  },
] as const

const walletBalance = await publicClient.readContract({
  address: USDC,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [account.address],
})
if (walletBalance < amount) {
  throw new Error(
    `Need ${formatUnits(amount, 6)} Sepolia USDC; wallet has ${formatUnits(walletBalance, 6)}. Use the Aave testnet or Circle faucet.`,
  )
}

const beforeAUsdc = await publicClient.readContract({
  address: AUSDC,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [ADAPTER],
})
const backingHash = await walletClient.writeContract({
  address: USDC,
  abi: erc20Abi,
  functionName: "transfer",
  args: [VAULT, amount],
})
await publicClient.waitForTransactionReceipt({ hash: backingHash })

const finalizationHash = await walletClient.writeContract({
  address: VAULT,
  abi: [
    {
      type: "function",
      name: "finalizeSettlement",
      stateMutability: "nonpayable",
      inputs: [{ type: "uint256" }, { type: "bytes" }],
      outputs: [{ type: "uint256" }],
    },
  ],
  functionName: "finalizeSettlement",
  args: [BigInt(evidence.settlementId), evidence.decryptionProof],
})
await publicClient.waitForTransactionReceipt({ hash: finalizationHash })

const afterAUsdc = await publicClient.readContract({
  address: AUSDC,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [ADAPTER],
})
if (afterAUsdc <= beforeAUsdc) {
  throw new Error("Aave finalization confirmed but adapter aUSDC did not increase")
}

const completedEvidence = {
  ...evidence,
  backingTransaction: backingHash,
  finalizationTransaction: finalizationHash,
  adapterAUsdcBefore: beforeAUsdc.toString(),
  adapterAUsdcAfter: afterAUsdc.toString(),
  aaveSupplyVerified: true,
}
await writeFile(EVIDENCE_PATH, `${JSON.stringify(completedEvidence, null, 2)}\n`)
console.log(
  JSON.stringify(
    { ...completedEvidence, decryptionProof: "recorded" },
    null,
    2,
  ),
)
