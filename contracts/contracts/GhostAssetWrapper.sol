// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ERC20ToERC7984Wrapper} from "@iexec-nox/nox-confidential-contracts/contracts/token/extensions/ERC20ToERC7984Wrapper.sol";

/// @title GhostAssetWrapper
/// @notice Canonical 1:1 public ERC-20 to confidential ERC-7984 wrapper for GhostVault.
/// @dev Custody, encrypted transfer, burn, and proof-backed unwrap behavior are inherited
/// unchanged from the audited Nox reference implementation pinned by this project.
contract GhostAssetWrapper is ERC20ToERC7984Wrapper {
    constructor(
        string memory name_,
        string memory symbol_,
        string memory contractURI_,
        IERC20 underlying_
    ) ERC20ToERC7984Wrapper(name_, symbol_, contractURI_, underlying_) {}
}
