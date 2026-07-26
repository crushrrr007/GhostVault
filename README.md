<div align="center">

# GhostVault

**Confidential pooled yield on Aave V3, powered by iExec Nox.**

Users deposit encrypted amounts, hold encrypted shares, and earn real Aave yield.
Only aggregate batch totals ever cross the privacy boundary to settle publicly on-chain.

[![Network](https://img.shields.io/badge/network-Ethereum%20Sepolia-627EEA)](https://sepolia.etherscan.io/address/0x4082c88042ed02634b0abca5ebf1309ab3bcaad5)
[![Confidentiality](https://img.shields.io/badge/confidentiality-iExec%20Nox%20ERC--7984-d9a441)](https://www.iex.ec/)
[![Yield](https://img.shields.io/badge/yield-Aave%20V3%20(unmodified)-4f8ec9)](https://aave.com/)
[![License](https://img.shields.io/badge/license-MIT-48a879)](./LICENSE)

</div>

---

## Table of contents

- [The problem](#the-problem)
- [What GhostVault does](#what-ghostvault-does)
- [Architecture](#architecture)
- [What Nox computes](#what-nox-computes)
- [Asynchronous settlement](#asynchronous-settlement)
- [Privacy boundary](#privacy-boundary)
- [Selective disclosure for auditors](#selective-disclosure-for-auditors)
- [Live deployment](#live-deployment)
- [Verification and evidence](#verification-and-evidence)
- [Quick start](#quick-start)
- [Environment](#environment)
- [Deploying a fresh instance](#deploying-a-fresh-instance)
- [Repository map](#repository-map)
- [Security notes](#security-notes)
- [Originality](#originality)
- [License](#license)

---

## The problem

Every deposit into a public DeFi yield vault exposes the depositor's balance, position size, entry timing, and withdrawal history to the entire world. That transparency is a non-starter for institutions, businesses, and privacy-conscious users, yet the yield itself is exactly what they want.

GhostVault removes that trade-off. It keeps each user's balance, shares, and withdrawal amounts **encrypted**, while the pooled assets still earn **real, verifiable Aave V3 yield**. Aave is integrated completely unmodified as a public, open-source protocol.

## What GhostVault does

- **Confidential accounting.** Deposit amounts, per-user share balances, and pending withdrawals are encrypted `euint256` values computed on-chain with iExec Nox. Nobody can read them by inspecting the chain.
- **Funded, not faked.** Deposits flow through the canonical Nox `ERC20ToERC7984Wrapper`. The vault credits shares only for confidential tokens the wrapper actually transferred, so an encrypted balance can never exist without real backing.
- **Real yield.** Settled aggregate liquidity is supplied to Aave V3 through an isolated adapter and accrues genuine `aWETH` yield.
- **Selective disclosure.** A depositor can grant exactly one auditor address permission to decrypt their balance — locally, in the browser, with the plaintext never touching a server.
- **Live and interactive.** A responsive Next.js dashboard reads all metrics from Sepolia and executes deposits, settlements, withdrawals, and auditor grants directly from the connected wallet. No mock data.

## Architecture

GhostVault separates confidential user accounting from public aggregate yield deployment. Nox handles private values and authorization; the canonical wrapper proves that every encrypted deposit is backed by real WETH; Aave remains completely unmodified.

```mermaid
flowchart TB
    U["<b>User wallet</b><br/>signs transactions and Nox permissions"]
    N["<b>Nox Gateway</b><br/>encrypted inputs, ACL and public-decryption proofs"]
    W["<b>GhostAssetWrapper</b><br/>canonical ERC-20 to ERC-7984 wrapper"]
    V["<b>GhostVault</b><br/>encrypted balances, shares and withdrawal math"]
    A["<b>AaveAdapter</b><br/>vault-only aggregate asset boundary"]
    L["<b>Aave V3 Sepolia</b><br/>unmodified WETH pool earning real yield"]
    AU["<b>Granted auditor</b><br/>decrypts one authorized balance handle locally"]
    P["<b>Public observer</b><br/>sees contracts and aggregate settlement only"]

    U -->|"1 · approve and wrap WETH 1:1"| W
    U -.->|"create encrypted input + proof"| N
    N -.->|"handle bound to user and vault"| U
    U ==>|"2 · deposit encrypted value"| V
    W ==>|"3 · backed confidential transfer"| V
    V ==>|"4 · settle released aggregate"| A
    A ==>|"5 · supply / withdraw public WETH"| L
    V -.->|"Nox.allow on selected handle"| AU
    V -.->|"public totals and transaction trail"| P

    classDef private fill:#1d1912,stroke:#d9a441,stroke-width:2px,color:#f4f1e8
    classDef public fill:#151b24,stroke:#8291a6,stroke-width:2px,color:#f4f1e8
    classDef disclosed fill:#10251c,stroke:#48a879,stroke-width:2px,color:#f4f1e8
    classDef protocol fill:#142338,stroke:#4f8ec9,stroke-width:2px,color:#f4f1e8

    class U,N,W,V private
    class AU disclosed
    class P public
    class A,L protocol
```

<div align="center">
<sub>

**Gold — confidential** · **Green — selectively disclosed** · **Blue — public protocol integration** · **Gray — publicly observable**

</sub>
</div>

## What Nox computes

The confidential path is the product, not a presentation layer. Deposit amounts become Nox handles; shares and balances remain encrypted; withdrawal eligibility is decided without exposing either operand.

```mermaid
flowchart LR
    I["Encrypted deposit amount"] --> M["Nox.mul<br/>amount × totalShares"]
    TS["Public total shares"] --> M
    M --> D["Nox.div<br/>proportional shares"]
    TA["Public asset snapshot"] --> D
    D --> ADD["Nox.add<br/>new encrypted user balance"]
    ADD --> ACL["Nox.allowThis + Nox.allow<br/>vault and owner access"]

    B["Encrypted share balance"] --> CMP["Nox.le<br/>request ≤ balance"]
    R["Encrypted withdrawal request"] --> CMP
    CMP --> SEL["Nox.select<br/>valid amount or zero"]
    SEL --> SUB["Nox.sub<br/>updated private balance"]

    classDef encrypted fill:#1d1912,stroke:#d9a441,stroke-width:2px,color:#f4f1e8
    classDef public fill:#151b24,stroke:#8291a6,stroke-width:2px,color:#f4f1e8
    class I,M,D,ADD,ACL,B,R,CMP,SEL,SUB encrypted
    class TS,TA public
```

Share pricing runs entirely on encrypted operands: `Nox.div(Nox.mul(amount, totalShares), totalAssets)`. Overdraw protection uses `Nox.select(Nox.le(request, balance), request, 0)`, so an over-large withdrawal silently resolves to zero **without ever revealing the user's balance**.

## Asynchronous settlement

Only an aggregate crosses the privacy boundary. Settlement is deliberately asynchronous because the wrapper releases public WETH only after the Nox gateway proves the requested public decryption.

```mermaid
sequenceDiagram
    autonumber
    actor K as Keeper / user
    participant V as GhostVault
    participant W as GhostAssetWrapper
    participant N as Nox Gateway
    participant A as AaveAdapter
    participant L as Aave V3

    K->>V: requestSettlement()
    V->>V: freeze encrypted pending batch
    V->>W: requestUnwrap(encrypted aggregate)
    W-->>V: settlement ID
    K->>N: request public-decryption proof
    N-->>K: signed clear amount + proof
    K->>V: finalizeSettlement(clear amount, proof)
    V->>W: finalizeUnwrap(proof)
    W-->>A: release exact WETH amount
    A->>L: supply WETH
    L-->>A: mint yield-bearing aWETH
    V->>V: update public snapshot and reject replay
```

This boundary gives GhostVault two independently verifiable properties: confidential per-user accounting, and public proof that settled assets are deployed into Aave.

## Privacy boundary

| Confidential | Public |
|---|---|
| Individual user balances | Contract addresses and calls |
| Per-user share amounts | Wallet interaction timing |
| Pending deposit amounts | Wrapper interactions |
| Withdrawal requests before finalization | Batch totals **after** settlement |
| Auditor-scoped position access | Aggregate Aave position and yield |
|  | Ordinary ERC-20 transfers after unwrapping |

GhostVault protects amounts and balances, not sender anonymity: it makes no claim against timing or network-level correlation. Auditor grants are append-only for a given Nox handle, and any balance change produces a new handle that requires a fresh grant.

## Selective disclosure for auditors

Encrypted balances are useless to anyone with reporting obligations unless they can be selectively revealed. GhostVault solves this with a Nox access-control grant: you name one address that may decrypt your balance, and no one else gains visibility.

**As a depositor — grant access**

1. Deposit at least once so an encrypted handle exists to share.
2. Open `/vault` → **Auditor** tab → *Grant selective visibility*.
3. Paste the auditor's address and send the transaction. This calls `GhostVault.grantAuditor(address)`, which records the grant and calls `Nox.allow` on your current balance handle.

**As an auditor — read the balance**

1. Connect the granted wallet.
2. Open `/vault` → **Auditor** tab → *View as an auditor*.
3. Paste the depositor's address and click **Decrypt their balance**. The app reads the handle from the vault and decrypts it locally after one EIP-712 signature.

**What this guarantees**

- Decryption happens in the auditor's browser. The plaintext never reaches a server — not even the app's own Nox relay, which only handles *public* aggregate proofs.
- Nox enforces the ACL inside `decrypt`. An address that was never granted cannot read the value; the SDK rejects it rather than returning a number.
- Grants are scoped to a single handle. Any balance change mints a new handle, so an auditor sees the position at grant time and must be re-granted to keep following it — disclosure cannot silently become permanent surveillance.
- Grants are append-only and cannot currently be revoked. Treat each one as a deliberate, lasting disclosure of that specific handle.

## Live deployment

Deployed and validated on **Ethereum Sepolia** (chain ID `11155111`).

| Contract | Address |
|---|---|
| GhostVault | [`0x4082c88042ed02634b0abca5ebf1309ab3bcaad5`](https://sepolia.etherscan.io/address/0x4082c88042ed02634b0abca5ebf1309ab3bcaad5) |
| GhostAssetWrapper | [`0x32Aa7055D058FFD36f8B30A1ee7a869258A20759`](https://sepolia.etherscan.io/address/0x32Aa7055D058FFD36f8B30A1ee7a869258A20759) |
| AaveAdapter | [`0xE757E4CAB9c1b6C4eD1264ff61ee158bcC26E4B1`](https://sepolia.etherscan.io/address/0xE757E4CAB9c1b6C4eD1264ff61ee158bcC26E4B1) |
| WETH (underlying) | [`0xC558DBdd856501FCd9aaF1E62eae57A9F0629a3c`](https://sepolia.etherscan.io/address/0xC558DBdd856501FCd9aaF1E62eae57A9F0629a3c) |

Deployment records live in `contracts/deployments/`. Earlier iterations are preserved there as historical evidence, not as the current source — the addresses above are canonical and mirrored in `lib/contracts.ts`.

## Verification and evidence

Latest local checks, all passing:

| Command | Result |
|---|---|
| `pnpm contracts:compile` | pass |
| `pnpm contracts:test:unit` | 10 passing |
| `pnpm lint` | pass |
| `pnpm build` | pass |

The full `0.0001 WETH` confidential path was validated end-to-end on Sepolia and recorded in `contracts/deployments/sepolia-weth-yield-aware-settlement.json`:

| Step | On-chain outcome |
|---|---|
| Wrap public WETH → ERC-7984 | funded confidential balance |
| Confidential deposit (proof-bound transfer-from) | encrypted shares credited |
| `requestSettlement` | aggregate frozen, unwrap requested |
| Nox public-decryption proof | valid signed proof returned |
| `finalizeSettlement` | wrapper backing `0 → 1e14` wei, verified |
| Aave supply | adapter `aWETH` `0 → 1e14` wei, verified |

Because the adapter holds live `aWETH`, its managed assets now exceed issued shares — the on-chain position is measurably accruing Aave yield.

## Quick start

Requirements: Node.js 22+, pnpm, and Docker (only for the full local Nox stack).

```bash
pnpm install
pnpm contracts:compile
pnpm contracts:test:unit   # 10 Docker-free tests
pnpm dev                   # http://localhost:3000
```

| Route | Purpose |
|---|---|
| `/` | Landing page — the problem, batch-settlement model, explicit privacy boundary, and verified contract links. |
| `/vault` | Live dashboard — connect a wallet to deposit, settle, withdraw, and manage auditors against Sepolia. |

Docker-free tests cover adapter authorization, aToken accounting, share pricing, rounding invariants, and constructor guards. The full Nox suite (proofs and ACL behavior) requires Docker:

```bash
pnpm contracts:test
```

## Environment

Create a local, gitignored env file based on `contracts/.env.example`:

```text
SEPOLIA_RPC_URL=
DEPLOYER_PRIVATE_KEY=
```

- `SEPOLIA_RPC_URL` serves both the web app and the Hardhat scripts. The browser never receives it: client reads are proxied through `/api/rpc` behind a read-only method allowlist, and public-decryption proofs are fetched through `/api/nox/proof`. Neither variable is `NEXT_PUBLIC_`, so no RPC credential is bundled into client JavaScript.
- `DEPLOYER_PRIVATE_KEY` is used only for Hardhat deployment and scripting. The web app never reads it — user transactions are signed by the connected wallet. Use a testnet-only key and never commit secrets.

## Deploying a fresh instance

WETH is the proven asset path:

```bash
VAULT_ASSET=WETH pnpm contracts:deploy:sepolia
```

The script verifies chain ID and signer funding, deploys `GhostAssetWrapper`, `GhostVault`, and its `AaveAdapter`, then writes `contracts/deployments/sepolia-weth-yield-aware.json` without overwriting historical evidence. Read-back verification confirms deployed bytecode and constructor wiring before the dashboard is pointed at the new addresses.

## Repository map

```text
contracts/
  contracts/GhostVault.sol          confidential accounting + settlement
  contracts/GhostAssetWrapper.sol   canonical Nox ERC-20 ↔ ERC-7984 wrapper
  contracts/AaveAdapter.sol         isolated, vault-only Aave V3 integration
  scripts/                          deployment + proof scripts
  deployments/                      append-only testnet evidence
app/
  api/rpc/                          read-only Sepolia RPC proxy (credential stays server-side)
  api/nox/proof/                    Nox public-decryption proof relay
components/, lib/                    Next.js dashboard + chain config
hooks/
  use-vault-data.ts                 live on-chain vault reads
  use-flow.ts                       multi-transaction flow state machine
docs/SUMMARY.md                     deployment addresses + live validation record
feedback.md                         iExec Nox tooling feedback
```

## Security notes

- Only the configured vault can drive its adapter (`onlyVault`).
- Deposit credit comes solely from confidential tokens transferred by the canonical wrapper — no unfunded encrypted balances.
- Deposit and redemption math rounds down, so rounding always favors existing shareholders.
- Settlement batches are serialized around a single exchange-rate snapshot.
- Public-proof finalization is state-gated against replay (checks-effects-interactions plus status transition).
- These contracts are unaudited hackathon software and must not custody production funds.

## Originality

GhostVault is an original project built entirely during the **WTF Hackathon Summer Edition 2026**. It reuses no project from the previous VIBE Coding Hackathon. External dependencies are all public open-source packages (Aave V3 interfaces, OpenZeppelin, Nox protocol contracts, Hardhat, wagmi/viem, shadcn/ui). Aave V3 is integrated as an unchanged public protocol — no modifications were made to it.

## License

MIT. See [LICENSE](./LICENSE).
