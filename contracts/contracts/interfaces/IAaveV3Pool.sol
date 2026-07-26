// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

/// @notice Minimal Aave V3 Pool surface used by GhostVault settlement.
interface IAaveV3Pool {
    function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode) external;

    function withdraw(address asset, uint256 amount, address to) external returns (uint256);
}
