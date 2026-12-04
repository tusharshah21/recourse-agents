// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title MockIdentityRegistry (LOCAL CHAINS ONLY)
/// @notice Stand-in for the ERC-8004 v2.0.0 Identity registry so the local demo runs the same scorer code path
/// as Hedera testnet, where the official registry is used (PE-D-007). Same event shape as the live contract
/// (`Registered` with agentId and owner indexed, checked against Hedera testnet logs). Simplified on purpose:
/// `setAgentWallet` is owner-only here; the real one needs the wallet's signature.
contract MockIdentityRegistry {
    event Registered(uint256 indexed agentId, string agentURI, address indexed owner);

    error NotAgentOwner();

    uint256 public nextAgentId;
    mapping(uint256 agentId => address) public ownerOf;
    mapping(uint256 agentId => address) internal _agentWallet;
    mapping(uint256 agentId => string) public tokenURI;

    function register(string calldata agentURI) external returns (uint256 agentId) {
        agentId = nextAgentId++;
        ownerOf[agentId] = msg.sender;
        tokenURI[agentId] = agentURI;
        emit Registered(agentId, agentURI, msg.sender);
    }

    function setAgentWallet(uint256 agentId, address wallet) external {
        if (msg.sender != ownerOf[agentId]) revert NotAgentOwner();
        _agentWallet[agentId] = wallet;
    }

    function getAgentWallet(uint256 agentId) external view returns (address) {
        return _agentWallet[agentId];
    }

    function getVersion() external pure returns (string memory) {
        return "mock-2.0.0";
    }
}
