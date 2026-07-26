import hardhatToolboxViemPlugin from "@nomicfoundation/hardhat-toolbox-viem"
import { defineConfig } from "hardhat/config"

export default defineConfig({
  plugins: [hardhatToolboxViemPlugin],
  solidity: {
    version: "0.8.35",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  paths: {
    sources: "./contracts/contracts",
    tests: "./contracts/test/unit",
    cache: "./contracts/cache-unit",
    artifacts: "./contracts/artifacts-unit",
  },
})
