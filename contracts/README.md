# GhostVault contracts workspace

Hardhat 3 workspace for the GhostVault Nox-to-Aave settlement proof.

## Commands

Run from the repository root:

```bash
pnpm contracts:compile
pnpm contracts:test:unit
pnpm contracts:test
pnpm contracts:deploy:sepolia
```

`contracts:test:unit` validates the Aave boundary, live aToken accounting, share-price math, rounding invariants, constructor guards, and adapter authorization without Docker. Proof-validation, encrypted overdraw, settlement replay, withdrawal replay, and encrypted ACL paths require the full Nox stack; `contracts:test` starts the local Nox gateway, KMS, runner, ingestor, NATS, and object storage and therefore cannot run in environments without a Docker daemon. Sepolia commands require `SEPOLIA_RPC_URL` and `DEPLOYER_PRIVATE_KEY`; copy `contracts/.env.example` to a gitignored local environment file and never commit secrets.

`NoxSettlementProbe.sol` is intentionally minimal. It confirms that encrypted external input, ACL assignment, public-decryption authorization, and proof verification compile against the pinned Nox packages before the Aave adapter is introduced.

## Funded deposit boundary

`GhostAssetWrapper` directly inherits the pinned Nox `ERC20ToERC7984Wrapper`. Users first wrap the public asset 1:1, then deposit through either `confidentialTransferAndCall(vault, ...)` or an operator-approved `GhostVault.depositConfidential(...)`. The vault credits only the encrypted amount actually transferred by that canonical wrapper; settlement burns the vault's confidential balance with `unwrap` and supplies only the exact underlying balance released by `finalizeUnwrap`.

## Sepolia evidence

The `deployments/` directory preserves immutable historical proof records. The current live build is the yield-aware deployment: GhostVault `0x4082c88042ed02634b0abca5ebf1309ab3bcaad5`, AaveAdapter `0xE757E4CAB9c1b6C4eD1264ff61ee158bcC26E4B1`, GhostAssetWrapper `0x32Aa7055D058FFD36f8B30A1ee7a869258A20759`. Its end-to-end settlement proof — wrapper-backed confidential deposit, Nox public decryption, Aave supply, and exact aWETH delta — is recorded in `sepolia-weth-yield-aware-settlement.json`.

Earlier deployments (`sepolia-accounting.json`, `sepolia-accounting-withdrawal.json`, etc.) are archived as historical engineering evidence. They used a different constructor and accounting model and must not be treated as the current build.
