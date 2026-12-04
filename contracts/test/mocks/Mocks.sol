// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @dev Burns 1% on every transfer, to prove the escrow refuses fee-on-transfer tokens.
contract FeeOnTransferToken is ERC20 {
    constructor() ERC20("Fee", "FEE") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 burn = value / 100;
            super._update(from, address(0), burn);
            super._update(from, to, value - burn);
        } else {
            super._update(from, to, value);
        }
    }
}

/// @dev Stand-in for the Hedera HTS system contract at 0x167 (installed with vm.etch).
contract MockHTS {
    int64 public nextCode = 22;
    address public lastAccount;
    address public lastToken;

    function setNextCode(int64 code) external {
        nextCode = code;
    }

    function associateToken(address account, address token) external returns (int64) {
        lastAccount = account;
        lastToken = token;
        return nextCode;
    }
}

/// @dev ERC-20 with the HIP-719 associate() facade function.
contract MockHRC719Token is ERC20 {
    uint256 public nextCode = 22;
    mapping(address => bool) public associated;
    bool public shouldRevert;

    constructor() ERC20("HTS facade", "HTS") {}

    function setNextCode(uint256 code) external {
        nextCode = code;
    }

    function setShouldRevert(bool v) external {
        shouldRevert = v;
    }

    function associate() external returns (uint256) {
        require(!shouldRevert, "facade reverted");
        associated[msg.sender] = true;
        return nextCode;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
