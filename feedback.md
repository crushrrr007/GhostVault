# iExec Nox tooling feedback

GhostVault uses `@iexec-nox/nox-protocol-contracts`, `@iexec-nox/nox-confidential-contracts`, and `@iexec-nox/handle` to connect encrypted ERC-7984 balances to a public Aave V3 position.

## What worked well

- The Solidity encrypted types make confidential intent legible. `euint256`, `Nox.select`, ACL helpers, and public-decryption authorization compose naturally with ordinary contracts.
- The signed decryption proof provides a clean, verifiable bridge from confidential computation to protocols such as Aave that require a public `uint256`.
- `ERC20ToERC7984Wrapper` is the right reusable primitive. Its two-phase unwrap prevented GhostVault from inventing unsafe custody or minting logic.
- The viem handle client fits the Hardhat/viem stack and made the asynchronous proof flow straightforward to script.
- Local network configuration in the protocol package reduced the amount of chain-specific code in application contracts.

## Friction encountered

### 1. The asynchronous lifecycle needs a canonical state-machine guide

Encryption, ACL propagation, compute completion, public-decryption readiness, and proof finalization are separate states, but examples tend to show only the happy-path calls. A documented state diagram with expected events, retry rules, typical Sepolia latency, and idempotency guidance would substantially improve application UX.

### 2. Wrapper documentation should lead with funded application patterns

It is easy to prototype an encrypted amount input that is not coupled to custody. The wrapper should include an end-to-end example showing `wrap`, operator approval or `confidentialTransferAndCall`, receiver validation, `unwrap`, proof retrieval, and `finalizeUnwrap`. This would steer builders away from unfunded confidential accounting.

### 3. Package APIs and deployed addresses need versioned references

The packages are early and signatures have changed. Documentation should be version-selectable and include a generated matrix of package version, Solidity API, NoxCompute address, gateway endpoint, and supported networks. A machine-readable deployment export would prevent copying stale addresses.

### 4. Local testing is operationally heavy

Proof and ACL behavior requires several Docker services. A lightweight deterministic test harness or officially supported mock gateway/KMS mode would make negative-path testing much easier, especially for replay, malformed proof, latency, and service-unavailable cases.

### 5. Errors need more actionable context

Gateway retries and proof-not-ready failures should expose typed error codes and recommended retry windows. Solidity custom errors for common ACL and handle-state failures would also make front-end messages more useful than generic transaction reverts.

### 6. Confidential arithmetic guidance is limited

Builders need clear cost and latency guidance for operations such as encrypted multiplication/division and encrypted-by-public scaling. A cookbook for vault shares, auctions, voting, payroll, and threshold policies would help teams choose viable accounting designs early.

### 7. ACL lifecycle deserves stronger warnings

Persistent grants are append-only for a handle. This is a significant product constraint, particularly for auditor access. The docs should prominently explain revocation alternatives, handle rotation patterns, and how grants carry—or do not carry—across newly computed handles.

## Suggested additions

- A production-grade viem starter with transaction and proof state hooks.
- Typed SDK status objects for pending, ready, expired, and failed proofs.
- An ERC-7984 receiver example with sender/token validation.
- A Sepolia health page for gateway, KMS, runner, and indexer status.
- Gas and latency benchmarks per encrypted operation.
- Negative-path test fixtures and CI examples.
- A security checklist covering wrapper backing, ACL scope, public-boundary leakage, replay protection, and proof-domain validation.

## Overall

Nox enables a genuinely useful composability boundary: private application accounting can settle into an unchanged public protocol. The core model is compelling; the largest opportunity is making asynchronous state, funded-token patterns, and local testing as explicit and ergonomic as the Solidity encrypted types already are.
