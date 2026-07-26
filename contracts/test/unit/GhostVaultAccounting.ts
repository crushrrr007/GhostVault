import assert from "node:assert/strict"
import { describe, it } from "node:test"
import hre from "hardhat"

const { viem } = await hre.network.create()

async function deployFixture() {
  const asset = await viem.deployContract("MockUSDC")
  const aToken = await viem.deployContract("MockUSDC")
  const pool = await viem.deployContract("MockAaveV3Pool", [aToken.address])
  const confidentialAsset = await viem.deployContract("GhostAssetWrapper", [
    "Confidential Mock USDC",
    "cmUSDC",
    "",
    asset.address,
  ])
  const vault = await viem.deployContract("GhostVault", [
    pool.address,
    asset.address,
    aToken.address,
    confidentialAsset.address,
  ])
  const adapterAddress = await vault.read.adapter()

  return { asset, aToken, pool, vault, adapterAddress }
}

describe("GhostVault accounting", () => {
  it("prices the first deposit one-to-one", async () => {
    const { vault } = await deployFixture()

    assert.equal(await vault.read.previewDeposit([25_000_000n]), 25_000_000n)
  })

  it("mints fewer shares after yield and redeems proportionally", async () => {
    const { aToken, vault, adapterAddress } = await deployFixture()

    await aToken.write.mint([adapterAddress, 30_000_000n])
    assert.equal(await vault.read.totalAssets(), 30_000_000n)

    const sharesAfterYield = await vault.read.previewDepositAt([
      10_000_000n,
      30_000_000n,
      20_000_000n,
    ])
    assert.equal(sharesAfterYield, 6_666_666n)
    assert.equal(
      await vault.read.previewRedeem([5_000_000n, 30_000_000n, 20_000_000n]),
      7_500_000n,
    )
  })

  it("rounds deposit shares and redeemed assets down", async () => {
    const { vault } = await deployFixture()

    assert.equal(
      await vault.read.previewRedeem([1n, 10n, 3n]),
      3n,
    )
    assert.equal(await vault.read.previewRedeem([0n, 10n, 3n]), 0n)
    assert.equal(await vault.read.previewRedeem([1n, 0n, 3n]), 0n)
  })

  it("never lets a round-trip quote extract more assets than deposited", async () => {
    const { vault } = await deployFixture()
    const cases = [
      [1n, 3n, 2n],
      [7n, 11n, 5n],
      [10n, 30n, 20n],
      [1_000_001n, 9_000_007n, 4_000_003n],
    ] as const

    for (const [assets, managedAssets, shareSupply] of cases) {
      const mintedShares = await vault.read.previewDepositAt([
        assets,
        managedAssets,
        shareSupply,
      ])
      const redeemedAssets = await vault.read.previewRedeem([
        mintedShares,
        managedAssets,
        shareSupply,
      ])
      assert.ok(redeemedAssets <= assets)
    }
  })

  it("rejects a confidential wrapper for a different underlying asset", async () => {
    const asset = await viem.deployContract("MockUSDC")
    const wrongAsset = await viem.deployContract("MockUSDC")
    const aToken = await viem.deployContract("MockUSDC")
    const pool = await viem.deployContract("MockAaveV3Pool", [aToken.address])
    const wrongWrapper = await viem.deployContract("GhostAssetWrapper", [
      "Wrong Asset",
      "cWRONG",
      "",
      wrongAsset.address,
    ])

    await assert.rejects(
      viem.deployContract("GhostVault", [
        pool.address,
        asset.address,
        aToken.address,
        wrongWrapper.address,
      ]),
    )
  })

  it("rejects zero-address constructor dependencies", async () => {
    const { zeroAddress } = await import("viem")
    const token = await viem.deployContract("MockUSDC")
    const pool = await viem.deployContract("MockAaveV3Pool", [token.address])

    await assert.rejects(
      viem.deployContract("AaveAdapter", [
        pool.address,
        token.address,
        zeroAddress,
      ]),
    )
  })
})
