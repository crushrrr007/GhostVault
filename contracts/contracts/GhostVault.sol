// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {
    Nox,
    externalEuint256,
    euint256
} from "@iexec-nox/nox-protocol-contracts/contracts/sdk/Nox.sol";
import {IERC20ToERC7984Wrapper} from "@iexec-nox/nox-confidential-contracts/contracts/interfaces/IERC20ToERC7984Wrapper.sol";
import {AaveAdapter} from "./AaveAdapter.sol";
import {IAaveV3Pool} from "./interfaces/IAaveV3Pool.sol";

/// @title GhostVault
/// @notice Proof-first confidential batching boundary for Aave V3.
/// @dev This milestone proves encrypted aggregation -> public decryption proof ->
/// public Aave supply. Full user-share accounting and wrapper integration follow
/// only after this boundary is validated end-to-end.
contract GhostVault {
    using SafeERC20 for IERC20;

    enum SettlementStatus {
        None,
        Pending,
        Finalized
    }

    struct Settlement {
        euint256 encryptedAmount;
        SettlementStatus status;
        uint256 plaintextAmount;
        uint256 assetsSnapshot;
        uint256 sharesSnapshot;
        uint256 mintedShares;
    }

    struct Withdrawal {
        euint256 encryptedAmount;
        address owner;
        address recipient;
        SettlementStatus status;
        uint256 plaintextAmount;
    }

    IERC20 public immutable asset;
    IERC20ToERC7984Wrapper public immutable confidentialAsset;
    AaveAdapter public immutable adapter;

    euint256 private encryptedPendingAggregate;
    uint256 private pendingAssetsSnapshot;
    uint256 private pendingSharesSnapshot;
    bool public settlementInFlight;
    uint256 public totalShares;
    uint256 public nextSettlementId;
    uint256 public nextWithdrawalId;
    mapping(uint256 settlementId => Settlement settlement) private settlements;
    mapping(uint256 withdrawalId => Withdrawal withdrawal) private withdrawals;
    mapping(address account => euint256 shares) private encryptedShares;
    mapping(address account => mapping(address auditor => bool approved)) public auditors;

    error AggregateNotInitialized();
    error BalanceNotInitialized();
    error InvalidRecipient();
    error SettlementNotPending(uint256 settlementId);
    error WithdrawalNotPending(uint256 withdrawalId);
    error InsufficientLiquidity(uint256 requested, uint256 withdrawn);
    error SettlementInFlight();
    error UnauthorizedConfidentialAsset(address caller);
    error UnderlyingAssetMismatch(address expected, address actual);

    event ConfidentialDepositAccepted(
        address indexed depositor,
        bytes32 aggregateHandle,
        bytes32 shareHandle
    );
    event AuditorAccessGranted(address indexed account, address indexed auditor);
    event SettlementRequested(uint256 indexed settlementId, bytes32 indexed handle);
    event SettlementFinalized(uint256 indexed settlementId, uint256 plaintextAmount);
    event WithdrawalRequested(
        uint256 indexed withdrawalId,
        address indexed owner,
        address indexed recipient,
        bytes32 handle
    );
    event WithdrawalFinalized(uint256 indexed withdrawalId, uint256 plaintextAmount);

    constructor(
        IAaveV3Pool pool_,
        IERC20 asset_,
        IERC20 aToken_,
        IERC20ToERC7984Wrapper confidentialAsset_
    ) {
        address wrapperUnderlying = confidentialAsset_.underlying();
        require(
            wrapperUnderlying == address(asset_),
            UnderlyingAssetMismatch(address(asset_), wrapperUnderlying)
        );
        asset = asset_;
        confidentialAsset = confidentialAsset_;
        AaveAdapter deployedAdapter = new AaveAdapter(pool_, asset_, aToken_);
        deployedAdapter.initializeVault(address(this));
        adapter = deployedAdapter;
    }

    /// @notice Pulls funded confidential tokens from the caller and credits vault shares.
    /// @dev The caller must first set this vault as an ERC-7984 operator. The external
    /// encrypted input and proof target this vault; transient ACL access lets the wrapper
    /// consume the resulting handle without violating Nox owner/application binding.
    function depositConfidential(
        externalEuint256 externalAmount,
        bytes calldata inputProof
    ) external {
        euint256 requested = Nox.fromExternal(externalAmount, inputProof);
        Nox.allowTransient(requested, address(confidentialAsset));
        euint256 transferred = confidentialAsset.confidentialTransferFrom(
            msg.sender,
            address(this),
            requested
        );
        _creditDeposit(msg.sender, transferred);
    }

    function _creditDeposit(address depositor, euint256 amount) private {
        require(!settlementInFlight, SettlementInFlight());
        Nox.allowThis(amount);

        if (!Nox.isInitialized(encryptedPendingAggregate)) {
            pendingAssetsSnapshot = adapter.totalManagedAssets();
            pendingSharesSnapshot = totalShares;
        }

        euint256 mintedShares = amount;
        if (pendingAssetsSnapshot != 0 && pendingSharesSnapshot != 0) {
            mintedShares = Nox.div(
                Nox.mul(amount, Nox.toEuint256(pendingSharesSnapshot)),
                Nox.toEuint256(pendingAssetsSnapshot)
            );
        }
        Nox.allowThis(mintedShares);

        encryptedPendingAggregate = Nox.add(encryptedPendingAggregate, amount);
        Nox.allowThis(encryptedPendingAggregate);

        encryptedShares[depositor] = Nox.add(
            encryptedShares[depositor],
            mintedShares
        );
        Nox.allowThis(encryptedShares[depositor]);
        Nox.allow(encryptedShares[depositor], depositor);

        emit ConfidentialDepositAccepted(
            depositor,
            euint256.unwrap(encryptedPendingAggregate),
            euint256.unwrap(mintedShares)
        );
    }

    /// @notice Freezes the current aggregate and authorizes its public decryption.
    /// @dev Deposits pause until finalization so every batch has one coherent price snapshot.
    function requestSettlement() external returns (uint256 settlementId) {
        require(
            Nox.isInitialized(encryptedPendingAggregate),
            AggregateNotInitialized()
        );

        Nox.allowTransient(
            encryptedPendingAggregate,
            address(confidentialAsset)
        );
        euint256 settlementAmount = confidentialAsset.unwrap(
            address(this),
            address(this),
            encryptedPendingAggregate
        );

        settlementId = nextSettlementId++;
        settlements[settlementId] = Settlement({
            encryptedAmount: settlementAmount,
            status: SettlementStatus.Pending,
            plaintextAmount: 0,
            assetsSnapshot: pendingAssetsSnapshot,
            sharesSnapshot: pendingSharesSnapshot,
            mintedShares: 0
        });

        encryptedPendingAggregate = euint256.wrap(bytes32(0));
        settlementInFlight = true;
        pendingAssetsSnapshot = 0;
        pendingSharesSnapshot = 0;

        emit SettlementRequested(settlementId, euint256.unwrap(settlementAmount));
    }

    /// @notice Verifies a Nox gateway proof and supplies the public aggregate to Aave.
    /// @dev Checks-effects-interactions plus status transition prevents proof replay.
    function finalizeSettlement(
        uint256 settlementId,
        bytes calldata decryptionProof
    ) external returns (uint256 plaintextAmount) {
        Settlement storage pendingSettlement = settlements[settlementId];
        require(
            pendingSettlement.status == SettlementStatus.Pending,
            SettlementNotPending(settlementId)
        );

        uint256 balanceBefore = asset.balanceOf(address(this));
        confidentialAsset.finalizeUnwrap(
            pendingSettlement.encryptedAmount,
            decryptionProof
        );
        uint256 balanceAfter = asset.balanceOf(address(this));
        plaintextAmount = balanceAfter - balanceBefore;

        uint256 mintedShares = previewDepositAt(
            plaintextAmount,
            pendingSettlement.assetsSnapshot,
            pendingSettlement.sharesSnapshot
        );

        pendingSettlement.status = SettlementStatus.Finalized;
        pendingSettlement.plaintextAmount = plaintextAmount;
        pendingSettlement.mintedShares = mintedShares;
        totalShares += mintedShares;
        settlementInFlight = false;

        asset.safeTransfer(address(adapter), plaintextAmount);
        adapter.supply(plaintextAmount);

        emit SettlementFinalized(settlementId, plaintextAmount);
    }

    /// @notice Privately debits shares and authorizes only accepted shares for public decryption.
    /// @dev The input is share-denominated. An overdraw resolves to zero without
    /// revealing the user's encrypted balance; assets are priced at finalization.
    function requestWithdrawal(
        externalEuint256 externalAmount,
        bytes calldata inputProof,
        address recipient
    ) external returns (uint256 withdrawalId) {
        require(recipient != address(0), InvalidRecipient());
        require(Nox.isInitialized(encryptedShares[msg.sender]), BalanceNotInitialized());

        euint256 requestedAmount = Nox.fromExternal(externalAmount, inputProof);
        Nox.allowThis(requestedAmount);

        euint256 acceptedAmount = Nox.select(
            Nox.le(requestedAmount, encryptedShares[msg.sender]),
            requestedAmount,
            euint256.wrap(bytes32(0))
        );
        encryptedShares[msg.sender] = Nox.sub(
            encryptedShares[msg.sender],
            acceptedAmount
        );
        Nox.allowThis(encryptedShares[msg.sender]);
        Nox.allow(encryptedShares[msg.sender], msg.sender);
        Nox.allowPublicDecryption(acceptedAmount);

        withdrawalId = nextWithdrawalId++;
        withdrawals[withdrawalId] = Withdrawal({
            encryptedAmount: acceptedAmount,
            owner: msg.sender,
            recipient: recipient,
            status: SettlementStatus.Pending,
            plaintextAmount: 0
        });

        emit WithdrawalRequested(
            withdrawalId,
            msg.sender,
            recipient,
            euint256.unwrap(acceptedAmount)
        );
    }

    /// @notice Verifies a withdrawal proof and releases the corresponding Aave assets.
    function finalizeWithdrawal(
        uint256 withdrawalId,
        bytes calldata decryptionProof
    ) external returns (uint256 plaintextAmount) {
        Withdrawal storage pendingWithdrawal = withdrawals[withdrawalId];
        require(
            pendingWithdrawal.status == SettlementStatus.Pending,
            WithdrawalNotPending(withdrawalId)
        );

        uint256 redeemedShares = Nox.publicDecrypt(
            pendingWithdrawal.encryptedAmount,
            decryptionProof
        );
        uint256 managedAssets = adapter.totalManagedAssets();
        plaintextAmount = previewRedeem(redeemedShares, managedAssets, totalShares);

        pendingWithdrawal.status = SettlementStatus.Finalized;
        pendingWithdrawal.plaintextAmount = plaintextAmount;
        totalShares -= redeemedShares;

        if (plaintextAmount != 0) {
            uint256 withdrawn = adapter.withdraw(
                plaintextAmount,
                pendingWithdrawal.recipient
            );
            require(
                withdrawn == plaintextAmount,
                InsufficientLiquidity(plaintextAmount, withdrawn)
            );
        }
        emit WithdrawalFinalized(withdrawalId, plaintextAmount);
    }

    /// @notice Grants an auditor permanent access to the caller's current balance handle.
    /// @dev Nox persistent ACL grants are append-only. Future balance handles must be granted again.
    function grantAuditor(address auditor) external {
        require(auditor != address(0), InvalidRecipient());
        require(Nox.isInitialized(encryptedShares[msg.sender]), BalanceNotInitialized());
        auditors[msg.sender][auditor] = true;
        Nox.allow(encryptedShares[msg.sender], auditor);
        emit AuditorAccessGranted(msg.sender, auditor);
    }

    function encryptedShareHandle(address account) external view returns (bytes32) {
        return euint256.unwrap(encryptedShares[account]);
    }

    function withdrawal(
        uint256 withdrawalId
    ) external view returns (
        bytes32 handle,
        address owner,
        address recipient,
        SettlementStatus status,
        uint256 plaintextAmount
    ) {
        Withdrawal storage item = withdrawals[withdrawalId];
        return (
            euint256.unwrap(item.encryptedAmount),
            item.owner,
            item.recipient,
            item.status,
            item.plaintextAmount
        );
    }

    function pendingAggregateHandle() external view returns (bytes32) {
        return euint256.unwrap(encryptedPendingAggregate);
    }

    function totalAssets() external view returns (uint256) {
        return adapter.totalManagedAssets();
    }

    /// @notice Floor-rounded share quote. Rounding favors existing shareholders.
    function previewDeposit(uint256 assets) external view returns (uint256) {
        return previewDepositAt(assets, adapter.totalManagedAssets(), totalShares);
    }

    /// @notice Floor-rounded asset quote. Dust remains in the vault for shareholders.
    function previewRedeem(
        uint256 shares,
        uint256 managedAssets,
        uint256 shareSupply
    ) public pure returns (uint256) {
        if (shares == 0 || managedAssets == 0 || shareSupply == 0) return 0;
        return Math.mulDiv(shares, managedAssets, shareSupply);
    }

    function previewDepositAt(
        uint256 assets,
        uint256 managedAssets,
        uint256 shareSupply
    ) public pure returns (uint256) {
        if (assets == 0) return 0;
        if (managedAssets == 0 || shareSupply == 0) return assets;
        return Math.mulDiv(assets, shareSupply, managedAssets);
    }

    function settlement(
        uint256 settlementId
    ) external view returns (
        bytes32 handle,
        SettlementStatus status,
        uint256 plaintextAmount,
        uint256 assetsSnapshot,
        uint256 sharesSnapshot,
        uint256 mintedShares
    ) {
        Settlement storage item = settlements[settlementId];
        return (
            euint256.unwrap(item.encryptedAmount),
            item.status,
            item.plaintextAmount,
            item.assetsSnapshot,
            item.sharesSnapshot,
            item.mintedShares
        );
    }
}
