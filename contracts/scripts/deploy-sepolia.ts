import hre from "hardhat"
import { mkdir, writeFile } from "node:fs/promises"

const AAVE_V3_SEPOLIA_POOL =
  "0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951" as const
const SEPOLIA_USDC =
  "0x94a9D9AC8a22534E3FaCa9F4e7F2E2cf85d5E4C8" as const
const SEPOLIA_WETH =
  "0xC558DBdd856501FCd9aaF1E62eae57A9F0629a3c" as const
const SEPOLIA_AUSDC =
  "0x16dA4541aD1807f4443d92D26044C1147406EB80" as const
const SEPOLIA_AWETH =
  "0x5b071b590a59395fE4025A0Ccc1FcC931AAc1830" as const
const ASSETS = {
  USDC: { address: SEPOLIA_USDC, aToken: SEPOLIA_AUSDC, decimals: 6 },
  WETH: { address: SEPOLIA_WETH, aToken: SEPOLIA_AWETH, decimals: 18 },
} as const
const assetSymbol = (process.env.VAULT_ASSET ?? "USDC").toUpperCase() as keyof typeof ASSETS
const assetConfig = ASSETS[assetSymbol]
if (!assetConfig) throw new Error(`Unsupported VAULT_ASSET: ${assetSymbol}`)
const EXPECTED_CHAIN_ID = 11155111

const { viem } = await hre.network.create("sepolia")
const publicClient = await viem.getPublicClient()
const [deployer] = await viem.getWalletClients()
const chainId = await publicClient.getChainId()

if (chainId !== EXPECTED_CHAIN_ID) {
  throw new Error(
    `Refusing deployment: expected Sepolia chain ${EXPECTED_CHAIN_ID}, received ${chainId}`,
  )
}

const balance = await publicClient.getBalance({
  address: deployer.account.address,
})

if (balance === 0n) {
  throw new Error(
    `Deployer ${deployer.account.address} has no Sepolia ETH for gas`,
  )
}

const confidentialAsset = await viem.deployContract(
  "GhostAssetWrapper",
  [
    `Confidential Ghost ${assetSymbol}`,
    `cg${assetSymbol}`,
    "",
    assetConfig.address,
  ],
  { gas: 3_000_000n },
)
const vault = await viem.deployContract(
  "GhostVault",
  [
    AAVE_V3_SEPOLIA_POOL,
    assetConfig.address,
    assetConfig.aToken,
    confidentialAsset.address,
  ],
  { gas: 4_500_000n },
)
const adapterAddress = await vault.read.adapter()

const deployment = {
  version: "yield-aware-wrapper-v1",
  deployedAt: new Date().toISOString(),
  chainId: Number(chainId),
  deployer: deployer.account.address,
  contracts: {
    ghostVault: vault.address,
    confidentialAsset: confidentialAsset.address,
    aaveAdapter: adapterAddress,
  },
  dependencies: {
    aavePool: AAVE_V3_SEPOLIA_POOL,
    assetSymbol,
    asset: assetConfig.address,
    aToken: assetConfig.aToken,
    assetDecimals: assetConfig.decimals,
  },
}

const outputPath =
  process.env.DEPLOYMENT_OUTPUT ??
  `contracts/deployments/sepolia-${assetSymbol.toLowerCase()}-yield-aware.json`
await mkdir("contracts/deployments", { recursive: true })
await writeFile(outputPath, `${JSON.stringify(deployment, null, 2)}\n`)

console.log(JSON.stringify({ ...deployment, outputPath }, null, 2))
