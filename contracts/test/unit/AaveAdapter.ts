import assert from "node:assert/strict"
import { describe, it } from "node:test"
import hre from "hardhat"

const { viem } = await hre.network.create()

describe("AaveAdapter", () => {
  it("supplies under adapter custody and can withdraw through the vault", async () => {
    const [vault, recipient] = await viem.getWalletClients()
    const token = await viem.deployContract("MockUSDC")
    const aToken = await viem.deployContract("MockUSDC")
    const pool = await viem.deployContract("MockAaveV3Pool", [aToken.address])
    const adapter = await viem.deployContract("AaveAdapter", [
      pool.address,
      token.address,
      aToken.address,
    ])
    await adapter.write.initializeVault([vault.account.address])

    const amount = 25_000_000n
    await token.write.mint([adapter.address, amount])
    await adapter.write.supply([amount])

    assert.equal(
      await pool.read.supplied([adapter.address, token.address]),
      amount,
    )
    assert.equal(await adapter.read.totalManagedAssets(), amount)

    const simulatedYield = 1_000_000n
    await aToken.write.mint([adapter.address, simulatedYield])
    assert.equal(
      await adapter.read.totalManagedAssets(),
      amount + simulatedYield,
    )

    const withdrawn = 10_000_000n
    await adapter.write.withdraw([withdrawn, recipient.account.address])

    assert.equal(await token.read.balanceOf([recipient.account.address]), withdrawn)
    assert.equal(
      await pool.read.supplied([adapter.address, token.address]),
      amount - withdrawn,
    )
  })

  it("allows vault initialization only once", async () => {
    const [initializer, replacement] = await viem.getWalletClients()
    const token = await viem.deployContract("MockUSDC")
    const aToken = await viem.deployContract("MockUSDC")
    const pool = await viem.deployContract("MockAaveV3Pool", [aToken.address])
    const adapter = await viem.deployContract("AaveAdapter", [
      pool.address,
      token.address,
      aToken.address,
    ])

    await adapter.write.initializeVault([initializer.account.address])
    await assert.rejects(
      adapter.write.initializeVault([replacement.account.address]),
    )
  })

  it("rejects callers other than the configured vault", async () => {
    const [vault, attacker] = await viem.getWalletClients()
    const token = await viem.deployContract("MockUSDC")
    const aToken = await viem.deployContract("MockUSDC")
    const pool = await viem.deployContract("MockAaveV3Pool", [aToken.address])
    const adapter = await viem.deployContract("AaveAdapter", [
      pool.address,
      token.address,
      aToken.address,
    ])
    await adapter.write.initializeVault([vault.account.address])

    await assert.rejects(
      adapter.write.supply([1n], { account: attacker.account }),
    )
    await assert.rejects(
      adapter.write.withdraw([1n, attacker.account.address], {
        account: attacker.account,
      }),
    )
  })

  it("rejects initialization by a non-initializer and a zero vault", async () => {
    const { zeroAddress } = await import("viem")
    const [initializer, attacker] = await viem.getWalletClients()
    const token = await viem.deployContract("MockUSDC")
    const aToken = await viem.deployContract("MockUSDC")
    const pool = await viem.deployContract("MockAaveV3Pool", [aToken.address])
    const adapter = await viem.deployContract("AaveAdapter", [
      pool.address,
      token.address,
      aToken.address,
    ])

    await assert.rejects(
      adapter.write.initializeVault([attacker.account.address], {
        account: attacker.account,
      }),
    )
    await assert.rejects(
      adapter.write.initializeVault([zeroAddress], {
        account: initializer.account,
      }),
    )
  })
})
