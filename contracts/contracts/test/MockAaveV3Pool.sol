// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IAaveV3Pool} from "../interfaces/IAaveV3Pool.sol";
import {MockUSDC} from "./MockUSDC.sol";

contract MockAaveV3Pool is IAaveV3Pool {
    using SafeERC20 for IERC20;

    MockUSDC public immutable aToken;
    mapping(address account => mapping(address asset => uint256 amount)) public supplied;

    constructor(MockUSDC aToken_) {
        aToken = aToken_;
    }

    function supply(
        address asset,
        uint256 amount,
        address onBehalfOf,
        uint16
    ) external {
        IERC20(asset).safeTransferFrom(msg.sender, address(this), amount);
        supplied[onBehalfOf][asset] += amount;
        aToken.mint(onBehalfOf, amount);
    }

    function withdraw(address asset, uint256 amount, address to) external returns (uint256) {
        uint256 available = supplied[msg.sender][asset];
        uint256 withdrawn = amount > available ? available : amount;
        supplied[msg.sender][asset] = available - withdrawn;
        aToken.burn(msg.sender, withdrawn);
        IERC20(asset).safeTransfer(to, withdrawn);
        return withdrawn;
    }
}
