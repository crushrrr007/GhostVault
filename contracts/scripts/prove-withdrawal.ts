import { writeFile } from "node:fs/promises"
import { createPublicClient, createWalletClient, formatEther, http } from "viem"
import { privateKeyToAccount } from "viem/accounts"
import { sepolia } from "viem/chains"
import { createViemHandleClient } from "@iexec-nox/handle"

const VAULT = "0xdf6b47910195c345749ea593ca9d11ceecbf6c69" as const
const ADAPTER = "0x12CBdc324D5f000EB949F49ffEeD6C4b84b389B6" as const
const WETH = "0xC558DBdd856501FCd9aaF1E62eae57A9F0629a3c" as const
const AWETH = "0x5b071b590a59395fE4025A0Ccc1FcC931AAc1830" as const
const amount = 50_000_000_000_000n
const rawKey = process.env.DEPLOYER_PRIVATE_KEY
const rpcUrl = process.env.SEPOLIA_RPC_URL
if (!rawKey || !rpcUrl) throw new Error("Missing deployment environment")
const account = privateKeyToAccount((rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as `0x${string}`)
const transport = http(rpcUrl)
const publicClient = createPublicClient({ chain: sepolia, transport })
const walletClient = createWalletClient({ account, chain: sepolia, transport })
const handleClient = await createViemHandleClient(walletClient)
const erc20 = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] }] as const
const beforeRecipient = await publicClient.readContract({ address: WETH, abi: erc20, functionName: "balanceOf", args: [account.address] })
const beforeAdapter = await publicClient.readContract({ address: AWETH, abi: erc20, functionName: "balanceOf", args: [ADAPTER] })
const { handle, handleProof } = await handleClient.encryptInput(amount, "uint256", VAULT)
const requestHash = await walletClient.writeContract({
  address: VAULT,
  abi: [{ type: "function", name: "requestWithdrawal", stateMutability: "nonpayable", inputs: [{ type: "bytes32" }, { type: "bytes" }, { type: "address" }], outputs: [{ type: "uint256" }] }],
  functionName: "requestWithdrawal",
  args: [handle, handleProof, account.address],
})
await publicClient.waitForTransactionReceipt({ hash: requestHash })
const nextId = await publicClient.readContract({ address: VAULT, abi: [{ type: "function", name: "nextWithdrawalId", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }], functionName: "nextWithdrawalId" })
const withdrawalId = nextId - 1n
const withdrawal = await publicClient.readContract({ address: VAULT, abi: [{ type: "function", name: "withdrawal", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "bytes32" }, { type: "address" }, { type: "address" }, { type: "uint8" }, { type: "uint256" }] }], functionName: "withdrawal", args: [withdrawalId] })
const decryption = await handleClient.publicDecrypt(withdrawal[0])
const finalizeHash = await walletClient.writeContract({ address: VAULT, abi: [{ type: "function", name: "finalizeWithdrawal", stateMutability: "nonpayable", inputs: [{ type: "uint256" }, { type: "bytes" }], outputs: [{ type: "uint256" }] }], functionName: "finalizeWithdrawal", args: [withdrawalId, decryption.decryptionProof] })
await publicClient.waitForTransactionReceipt({ hash: finalizeHash })
const afterRecipient = await publicClient.readContract({ address: WETH, abi: erc20, functionName: "balanceOf", args: [account.address] })
const afterAdapter = await publicClient.readContract({ address: AWETH, abi: erc20, functionName: "balanceOf", args: [ADAPTER] })
const evidence = { chainId: 11155111, vault: VAULT, adapter: ADAPTER, withdrawalId: withdrawalId.toString(), requestedWei: amount.toString(), acceptedWei: decryption.value.toString(), requestTransaction: requestHash, finalizationTransaction: finalizeHash, recipientWethBefore: beforeRecipient.toString(), recipientWethAfter: afterRecipient.toString(), adapterAWethBefore: beforeAdapter.toString(), adapterAWethAfter: afterAdapter.toString(), withdrawalVerified: afterRecipient - beforeRecipient === amount && beforeAdapter - afterAdapter === amount }
await writeFile("contracts/deployments/sepolia-withdrawal.json", `${JSON.stringify(evidence, null, 2)}\n`)
console.log(JSON.stringify({ ...evidence, amountEth: formatEther(amount) }, null, 2))
if (!evidence.withdrawalVerified) throw new Error("Withdrawal balance deltas did not match")
