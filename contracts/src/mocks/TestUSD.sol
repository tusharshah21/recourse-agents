// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title TestUSD
/// @notice Test token for local chains, Tachi Signet and the Sybil demo. 6 decimals like USDC.
/// Only the owner (the deployer) mints; agents are funded by transfer, the way faucets fund them on testnet.
contract TestUSD is ERC20, Ownable {
    constructor(address initialOwner) ERC20("Recourse Test USD", "tUSD") Ownable(initialOwner) {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
