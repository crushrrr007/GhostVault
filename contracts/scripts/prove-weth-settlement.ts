import { createViemHandleClient } from "@iexec-nox/handle"
import { readFile, writeFile } from "node:fs/promises"
import { privateKeyToAccount } from "viem/accounts"
import {
  createPublicClient,
  createWalletClient,
  http,
  parseEther,
} from "viem"
import { sepolia } from "viem/chains"

const WETH = "0xC558DBdd856501FCd9aaF1E62eae57A9F0629a3c" as const
const AWETH = "0x5b071b590a59395fE4025A0Ccc1FcC931AAc1830" as const
const DEPLOYMENT_PATH = "contracts/deployments/sepolia-weth-yield-aware.json"
const EVIDENCE_PATH = "contracts/deployments/sepolia-weth-yield-aware-settlement.json"
const amount = parseEther(process.env.SETTLEMENT_WETH ?? "0.0001")
const rpcUrl = process.env.SEPOLIA_RPC_URL
const rawKey = process.env.DEPLOYER_PRIVATE_KEY

if (!rpcUrl || !rawKey) throw new Error("Sepolia environment variables are required")
let vault = process.env.WETH_VAULT as `0x${string}` | undefined
let adapter = process.env.WETH_ADAPTER as `0x${string}` | undefined
let wrapper = process.env.WETH_WRAPPER as `0x${string}` | undefined
if (!vault || !adapter || !wrapper) {
  const deployment = JSON.parse(await readFile(DEPLOYMENT_PATH, "utf8")) as {
    contracts: {
      ghostVault: `0x${string}`
      aaveAdapter: `0x${string}`
      confidentialAsset: `0x${string}`
    }
  }
  vault = deployment.contracts.ghostVault
  adapter = deployment.contracts.aaveAdapter
  wrapper = deployment.contracts.confidentialAsset
}
const account = privateKeyToAccount((rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as `0x${string}`)
const transport = http(rpcUrl)
const publicClient = createPublicClient({ chain: sepolia, transport })
const walletClient = createWalletClient({ account, chain: sepolia, transport })
const handleClient = await createViemHandleClient(walletClient)
const erc20Abi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }] },
] as const
const wrapperAbi = [
  { type: "function", name: "wrap", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bytes32" }] },
  { type: "function", name: "setOperator", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint48" }], outputs: [] },
] as const
const vaultDepositAbi = [{
  type: "function",
  name: "depositConfidential",
  stateMutability: "nonpayable",
  inputs: [{ type: "bytes32" }, { type: "bytes" }],
  outputs: [],
}] as const

const wrapHash = await walletClient.writeContract({
  address: WETH,
  abi: [{ type: "function", name: "deposit", stateMutability: "payable", inputs: [], outputs: [] }],
  functionName: "deposit",
  value: amount,
})
await publicClient.waitForTransactionReceipt({ hash: wrapHash })

const approvalHash = await walletClient.writeContract({
  address: WETH,
  abi: erc20Abi,
  functionName: "approve",
  args: [wrapper, amount],
})
await publicClient.waitForTransactionReceipt({ hash: approvalHash })

const wrapperBalanceBefore = await publicClient.readContract({
  address: WETH,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [wrapper],
})
const confidentialWrapHash = await walletClient.writeContract({
  address: wrapper,
  abi: wrapperAbi,
  functionName: "wrap",
  args: [account.address, amount],
})
await publicClient.waitForTransactionReceipt({ hash: confidentialWrapHash })
const wrapperBalanceAfter = await publicClient.readContract({
  address: WETH,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [wrapper],
})
if (wrapperBalanceAfter - wrapperBalanceBefore !== amount) {
  throw new Error("Wrapper backing did not increase by the expected amount")
}

// setOperator takes a uint48 deadline, which viem models as a plain number.
const operatorUntil = Math.floor(Date.now() / 1_000) + 3_600
const operatorHash = await walletClient.writeContract({
  address: wrapper,
  abi: wrapperAbi,
  functionName: "setOperator",
  args: [vault, operatorUntil],
})
await publicClient.waitForTransactionReceipt({ hash: operatorHash })

const { handle, handleProof } = await handleClient.encryptInput(amount, "uint256", vault)
const depositHash = await walletClient.writeContract({
  address: vault,
  abi: vaultDepositAbi,
  functionName: "depositConfidential",
  args: [handle, handleProof],
})
await publicClient.waitForTransactionReceipt({ hash: depositHash })
const requestHash = await walletClient.writeContract({
  address: vault,
  abi: [{ type: "function", name: "requestSettlement", stateMutability: "nonpayable", inputs: [], outputs: [{ type: "uint256" }] }],
  functionName: "requestSettlement",
})
const requestReceipt = await publicClient.waitForTransactionReceipt({ hash: requestHash })
const settlementEventAbi = [{
  type: "event", name: "SettlementRequested", inputs: [
    { name: "settlementId", type: "uint256", indexed: true },
    { name: "handle", type: "bytes32", indexed: true },
  ],
}] as const
const events = await publicClient.getContractEvents({ address: vault, abi: settlementEventAbi, eventName: "SettlementRequested", fromBlock: requestReceipt.blockNumber, toBlock: requestReceipt.blockNumber })
const event = events[0]
if (!event?.args.handle || event.args.settlementId === undefined) throw new Error("Settlement event missing")

let decryption: Awaited<ReturnType<typeof handleClient.publicDecrypt>> | undefined
for (let attempt = 0; attempt < 12; attempt += 1) {
  try { decryption = await handleClient.publicDecrypt(event.args.handle); break } catch { await new Promise((resolve) => setTimeout(resolve, 5_000)) }
}
if (!decryption || decryption.value !== amount) throw new Error("Nox proof unavailable or plaintext mismatch")

const beforeAWeth = await publicClient.readContract({ address: AWETH, abi: erc20Abi, functionName: "balanceOf", args: [adapter] })
const finalizationHash = await walletClient.writeContract({
  address: vault,
  abi: [{ type: "function", name: "finalizeSettlement", stateMutability: "nonpayable", inputs: [{ type: "uint256" }, { type: "bytes" }], outputs: [{ type: "uint256" }] }],
  functionName: "finalizeSettlement",
  args: [event.args.settlementId, decryption.decryptionProof],
  gas: 1_000_000n,
})
await publicClient.waitForTransactionReceipt({ hash: finalizationHash })
const afterAWeth = await publicClient.readContract({ address: AWETH, abi: erc20Abi, functionName: "balanceOf", args: [adapter] })
if (afterAWeth <= beforeAWeth) throw new Error("Aave aWETH balance did not increase")

const evidence = {
  version: "yield-aware-wrapper-v1",
  validatedAt: new Date().toISOString(),
  chainId: sepolia.id,
  asset: "WETH",
  amountWei: amount.toString(),
  vault,
  wrapper,
  adapter,
  settlementId: event.args.settlementId.toString(),
  encryptedHandle: event.args.handle,
  wethDepositTransaction: wrapHash,
  wrapperApprovalTransaction: approvalHash,
  confidentialWrapTransaction: confidentialWrapHash,
  operatorAuthorizationTransaction: operatorHash,
  confidentialDepositTransaction: depositHash,
  requestTransaction: requestHash,
  publicValue: decryption.value.toString(),
  decryptionProof: decryption.decryptionProof,
  finalizationTransaction: finalizationHash,
  wrapperBackingBefore: wrapperBalanceBefore.toString(),
  wrapperBackingAfter: wrapperBalanceAfter.toString(),
  adapterAWethBefore: beforeAWeth.toString(),
  adapterAWethAfter: afterAWeth.toString(),
  wrapperBackingVerified: true,
  aaveSupplyVerified: true,
}
await writeFile(EVIDENCE_PATH, `${JSON.stringify(evidence, null, 2)}\n`)
console.log(JSON.stringify({ ...evidence, decryptionProof: "recorded" }, null, 2))
