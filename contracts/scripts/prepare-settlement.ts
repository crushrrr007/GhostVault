import { createViemHandleClient } from "@iexec-nox/handle"
import { mkdir, writeFile } from "node:fs/promises"
import { privateKeyToAccount } from "viem/accounts"
import {
  createPublicClient,
  createWalletClient,
  http,
  parseUnits,
} from "viem"
import { sepolia } from "viem/chains"

const VAULT = "0x3948d2cd4ea856301b3a9fa686cb968bbc7653d4" as const
const EVIDENCE_PATH = "contracts/deployments/sepolia-settlement.json"
const amount = parseUnits(process.env.SETTLEMENT_USDC ?? "1", 6)
const rpcUrl = process.env.SEPOLIA_RPC_URL
const rawKey = process.env.DEPLOYER_PRIVATE_KEY

if (!rpcUrl || !rawKey) {
  throw new Error("SEPOLIA_RPC_URL and DEPLOYER_PRIVATE_KEY are required")
}

const account = privateKeyToAccount(
  (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as `0x${string}`,
)
const transport = http(rpcUrl)
const publicClient = createPublicClient({ chain: sepolia, transport })
const walletClient = createWalletClient({ account, chain: sepolia, transport })
const handleClient = await createViemHandleClient(walletClient)

const nextSettlementId = await publicClient.readContract({
  address: VAULT,
  abi: [
    {
      type: "function",
      name: "nextSettlementId",
      stateMutability: "view",
      inputs: [],
      outputs: [{ type: "uint256" }],
    },
  ],
  functionName: "nextSettlementId",
})

let settlementId = nextSettlementId
let depositHash: `0x${string}` | null = null
let requestHash: `0x${string}` | null = null

if (nextSettlementId === 0n) {
  const { handle, handleProof } = await handleClient.encryptInput(
    amount,
    "uint256",
    VAULT,
  )

  depositHash = await walletClient.writeContract({
    address: VAULT,
    abi: [
      {
        type: "function",
        name: "depositConfidential",
        stateMutability: "nonpayable",
        inputs: [
          { name: "externalAmount", type: "bytes32" },
          { name: "inputProof", type: "bytes" },
        ],
        outputs: [],
      },
    ],
    functionName: "depositConfidential",
    args: [handle, handleProof],
  })
  await publicClient.waitForTransactionReceipt({ hash: depositHash })

  requestHash = await walletClient.writeContract({
    address: VAULT,
    abi: [
      {
        type: "function",
        name: "requestSettlement",
        stateMutability: "nonpayable",
        inputs: [],
        outputs: [{ type: "uint256" }],
      },
    ],
    functionName: "requestSettlement",
  })
  await publicClient.waitForTransactionReceipt({ hash: requestHash })
} else {
  settlementId = nextSettlementId - 1n
}

const currentBlock = await publicClient.getBlockNumber()
const settlementEventAbi = [
  {
    type: "event",
    name: "SettlementRequested",
    inputs: [
      { name: "settlementId", type: "uint256", indexed: true },
      { name: "handle", type: "bytes32", indexed: true },
    ],
  },
] as const
// Typed against this exact ABI so `args.handle` is known rather than `unknown`.
type SettlementRequestedLog = Awaited<
  ReturnType<
    typeof publicClient.getContractEvents<
      typeof settlementEventAbi,
      "SettlementRequested"
    >
  >
>[number]

let settlementEvent: SettlementRequestedLog | undefined
for (let toBlock = currentBlock; toBlock > currentBlock - 2_000n; toBlock -= 10n) {
  const fromBlock = toBlock >= 9n ? toBlock - 9n : 0n
  const events = await publicClient.getContractEvents({
    address: VAULT,
    abi: settlementEventAbi,
    eventName: "SettlementRequested",
    args: { settlementId },
    fromBlock,
    toBlock,
  })
  settlementEvent = events.at(-1)
  if (settlementEvent) break
}

if (!settlementEvent?.args.handle) {
  throw new Error(`SettlementRequested event not found for ${settlementId}`)
}
const settlementHandle = settlementEvent.args.handle
requestHash ??= settlementEvent.transactionHash

let decryption:
  | Awaited<ReturnType<typeof handleClient.publicDecrypt>>
  | undefined
let lastError: unknown
for (let attempt = 0; attempt < 8; attempt += 1) {
  try {
    decryption = await handleClient.publicDecrypt(settlementHandle)
    break
  } catch (error) {
    lastError = error
    await new Promise((resolve) => setTimeout(resolve, 5_000))
  }
}
if (!decryption) {
  throw new Error("Nox public decryption was not ready after retries", {
    cause: lastError,
  })
}

const evidence = {
  chainId: sepolia.id,
  vault: VAULT,
  settlementId: settlementId.toString(),
  amountUsdcUnits: amount.toString(),
  encryptedHandle: settlementHandle,
  depositTransaction: depositHash,
  requestTransaction: requestHash,
  publicValue: decryption.value.toString(),
  decryptionProof: decryption.decryptionProof,
  finalizationTransaction: null,
  aaveSupplyVerified: false,
}
await mkdir("contracts/deployments", { recursive: true })
await writeFile(EVIDENCE_PATH, `${JSON.stringify(evidence, null, 2)}\n`)
console.log(JSON.stringify({ ...evidence, decryptionProof: "recorded" }, null, 2))
