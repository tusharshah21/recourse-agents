// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MockIdentityRegistry} from "./MockIdentityRegistry.sol";

/// @title MockReputationRegistry (LOCAL CHAINS ONLY)
/// @notice Stand-in for the ERC-8004 v2.0.0 Reputation registry. Emits the exact `NewFeedback` event of the live
/// contract (topic0 0x6a4a6174...58febc; agentId, clientAddress and tag1 indexed, checked against Hedera testnet
/// logs), so the scorer parses local and testnet logs with one code path. Like the real registry it asks for no
/// payment proof and only blocks the agent's owner from reviewing itself: anyone else may post, which is the
/// Sybil attack the demo shows.
contract MockReputationRegistry {
    event NewFeedback(
        uint256 indexed agentId,
        address indexed clientAddress,
        uint64 feedbackIndex,
        int128 value,
        uint8 valueDecimals,
        string indexed indexedTag1,
        string tag1,
        string tag2,
        string endpoint,
        string feedbackURI,
        bytes32 feedbackHash
    );

    error SelfFeedback();
    error UnknownAgent();

    MockIdentityRegistry public immutable identity;
    mapping(uint256 agentId => mapping(address client => uint64)) public lastIndex;

    constructor(MockIdentityRegistry identity_) {
        identity = identity_;
    }

    function getIdentityRegistry() external view returns (address) {
        return address(identity);
    }

    function giveFeedback(
        uint256 agentId,
        int128 value,
        uint8 valueDecimals,
        string memory tag1,
        string memory tag2,
        string memory endpoint,
        string memory feedbackURI,
        bytes32 feedbackHash
    ) external {
        // memory strings take one stack slot each; calldata strings take two and overflow the 11-field event.
        uint64 index = _nextIndex(agentId);
        emit NewFeedback(
            agentId,
            msg.sender,
            index,
            value,
            valueDecimals,
            tag1,
            tag1,
            tag2,
            endpoint,
            feedbackURI,
            feedbackHash
        );
    }

    function _nextIndex(uint256 agentId) private returns (uint64) {
        address owner = identity.ownerOf(agentId);
        if (owner == address(0)) revert UnknownAgent();
        if (msg.sender == owner) revert SelfFeedback();
        return ++lastIndex[agentId][msg.sender];
    }
}
