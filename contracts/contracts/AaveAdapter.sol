// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IAaveV3Pool} from "./interfaces/IAaveV3Pool.sol";

/// @title AaveAdapter
/// @notice Isolates all Aave-specific logic. GhostVault holds no Aave knowledge
/// beyond this adapter, keeping the public protocol integration replaceable and
/// auditable. Only the configured vault may drive supply/withdraw.
contract AaveAdapter {
    using SafeERC20 for IERC20;

    IAaveV3Pool public immutable pool;
    IERC20 public immutable asset;
    IERC20 public immutable aToken;
    address public immutable initializer;
    address public vault;

    error OnlyVault(address caller);
    error OnlyInitializer(address caller);
    error VaultAlreadyInitialized();

    event VaultInitialized(address indexed vault);
    event Supplied(uint256 amount);
    event Withdrawn(uint256 amount, address indexed to);

    modifier onlyVault() {
        require(msg.sender == vault, OnlyVault(msg.sender));
        _;
    }

    constructor(IAaveV3Pool pool_, IERC20 asset_, IERC20 aToken_) {
        require(address(pool_) != address(0));
        require(address(asset_) != address(0));
        require(address(aToken_) != address(0));
        pool = pool_;
        asset = asset_;
        aToken = aToken_;
        initializer = msg.sender;
    }

    /// @notice One-time wiring step after GhostVault deployment.
    function initializeVault(address vault_) external {
        require(msg.sender == initializer, OnlyInitializer(msg.sender));
        require(vault == address(0), VaultAlreadyInitialized());
        require(vault_ != address(0));
        vault = vault_;
        emit VaultInitialized(vault_);
    }

    /// @notice Supplies a public aggregate amount to Aave under adapter custody.
    /// @dev The vault transfers the underlying to this adapter before calling.
    /// Aave mints aTokens to this adapter so its later withdraw call can burn them;
    /// the onlyVault guard keeps that position under GhostVault control.
    function supply(uint256 amount) external onlyVault {
        asset.forceApprove(address(pool), amount);
        pool.supply(address(asset), amount, address(this), 0);
        emit Supplied(amount);
    }

    /// @notice Returns the live Aave position, including accrued yield.
    function totalManagedAssets() external view returns (uint256) {
        return aToken.balanceOf(address(this));
    }

    /// @notice Withdraws a public aggregate amount from Aave to a recipient.
    function withdraw(uint256 amount, address to) external onlyVault returns (uint256) {
        uint256 withdrawn = pool.withdraw(address(asset), amount, to);
        emit Withdrawn(withdrawn, to);
        return withdrawn;
    }
}
