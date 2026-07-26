import type { Address } from "viem"

export type GhostVaultDeployment = {
  vault: Address
  adapter: Address
  confidentialAsset: Address
  asset: Address
  aToken: Address
}

// Yield-aware, wrapper-backed contracts deployed and verified on Sepolia.
// On-chain wiring confirmed: vault.adapter, vault.confidentialAsset, and
// wrapper.underlying all resolve to the addresses recorded below.
export const currentDeployment: GhostVaultDeployment = {
  vault: "0x4082c88042ed02634b0abca5ebf1309ab3bcaad5",
  adapter: "0xE757E4CAB9c1b6C4eD1264ff61ee158bcC26E4B1",
  confidentialAsset: "0x32Aa7055D058FFD36f8B30A1ee7a869258A20759",
  asset: "0xC558DBdd856501FCd9aaF1E62eae57A9F0629a3c",
  aToken: "0x5b071b590a59395fE4025A0Ccc1FcC931AAc1830",
}

// Superseded deployments are intentionally not surfaced in the UI -- showing two
// sets of addresses invites confusion about which build is live. Their proof
// records remain in `contracts/deployments/` as engineering history.

export const ZERO_HANDLE = "0x0000000000000000000000000000000000000000000000000000000000000000"

/** Mirrors GhostVault.SettlementStatus. */
export const SettlementStatus = {
  None: 0,
  Pending: 1,
  Finalized: 2,
} as const

export const ghostVaultAbi = [
  {
    type: "function",
    name: "totalAssets",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "totalShares",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "settlementInFlight",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "nextSettlementId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "nextWithdrawalId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "pendingAggregateHandle",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bytes32" }],
  },
  {
    type: "function",
    name: "encryptedShareHandle",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "bytes32" }],
  },
  {
    type: "function",
    name: "auditors",
    stateMutability: "view",
    inputs: [
      { name: "account", type: "address" },
      { name: "auditor", type: "address" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "settlement",
    stateMutability: "view",
    inputs: [{ name: "settlementId", type: "uint256" }],
    outputs: [
      { name: "handle", type: "bytes32" },
      { name: "status", type: "uint8" },
      { name: "plaintextAmount", type: "uint256" },
      { name: "assetsSnapshot", type: "uint256" },
      { name: "sharesSnapshot", type: "uint256" },
      { name: "mintedShares", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "withdrawal",
    stateMutability: "view",
    inputs: [{ name: "withdrawalId", type: "uint256" }],
    outputs: [
      { name: "handle", type: "bytes32" },
      { name: "owner", type: "address" },
      { name: "recipient", type: "address" },
      { name: "status", type: "uint8" },
      { name: "plaintextAmount", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "previewDeposit",
    stateMutability: "view",
    inputs: [{ name: "assets", type: "uint256" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "previewRedeem",
    stateMutability: "pure",
    inputs: [
      { name: "shares", type: "uint256" },
      { name: "managedAssets", type: "uint256" },
      { name: "shareSupply", type: "uint256" },
    ],
    outputs: [{ type: "uint256" }],
  },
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
  {
    type: "function",
    name: "requestSettlement",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [{ name: "settlementId", type: "uint256" }],
  },
  {
    type: "function",
    name: "finalizeSettlement",
    stateMutability: "nonpayable",
    inputs: [
      { name: "settlementId", type: "uint256" },
      { name: "decryptionProof", type: "bytes" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "requestWithdrawal",
    stateMutability: "nonpayable",
    inputs: [
      { name: "externalAmount", type: "bytes32" },
      { name: "inputProof", type: "bytes" },
      { name: "recipient", type: "address" },
    ],
    outputs: [{ name: "withdrawalId", type: "uint256" }],
  },
  {
    type: "function",
    name: "finalizeWithdrawal",
    stateMutability: "nonpayable",
    inputs: [
      { name: "withdrawalId", type: "uint256" },
      { name: "decryptionProof", type: "bytes" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "grantAuditor",
    stateMutability: "nonpayable",
    inputs: [{ name: "auditor", type: "address" }],
    outputs: [],
  },
  {
    type: "event",
    name: "SettlementRequested",
    inputs: [
      { name: "settlementId", type: "uint256", indexed: true },
      { name: "handle", type: "bytes32", indexed: true },
    ],
  },
  {
    type: "event",
    name: "WithdrawalRequested",
    inputs: [
      { name: "withdrawalId", type: "uint256", indexed: true },
      { name: "owner", type: "address", indexed: true },
      { name: "recipient", type: "address", indexed: true },
      { name: "handle", type: "bytes32" },
    ],
  },
] as const

export const wrapperAbi = [
  {
    type: "function",
    name: "wrap",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bytes32" }],
  },
  {
    type: "function",
    name: "setOperator",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "until", type: "uint48" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "isOperator",
    stateMutability: "view",
    inputs: [
      { name: "holder", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "confidentialBalanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "bytes32" }],
  },
] as const

export const erc20Abi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "deposit",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
] as const
