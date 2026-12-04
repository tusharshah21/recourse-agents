// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, Vm} from "forge-std/Test.sol";
import {MockIdentityRegistry} from "../src/mocks/MockIdentityRegistry.sol";
import {MockReputationRegistry} from "../src/mocks/MockReputationRegistry.sol";

contract MockRegistriesTest is Test {
    MockIdentityRegistry internal identity;
    MockReputationRegistry internal reputation;
    address internal agentOwner = makeAddr("agentOwner");
    address internal reviewer = makeAddr("reviewer");

    function setUp() public {
        identity = new MockIdentityRegistry();
        reputation = new MockReputationRegistry(identity);
    }

    function test_register_assignsSequentialIdsFromZero() public {
        vm.prank(agentOwner);
        assertEq(identity.register("ipfs://a"), 0);
        vm.prank(agentOwner);
        assertEq(identity.register("ipfs://b"), 1);
        assertEq(identity.ownerOf(1), agentOwner);
    }

    function test_feedback_topicMatchesLiveRegistry() public {
        vm.prank(agentOwner);
        uint256 id = identity.register("ipfs://a");
        vm.recordLogs();
        vm.prank(reviewer);
        reputation.giveFeedback(id, 95, 0, "recourse:v1", "0xabc", "", "ipfs://r", keccak256("r"));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1);
        // topic0 read from the official ERC-8004 v2.0.0 Reputation registry's logs on Hedera testnet
        assertEq(logs[0].topics[0], 0x6a4a61743519c9d648a14e6493f47dbe3ff1aa29e7785c96c8326a205e58febc);
        assertEq(logs[0].topics.length, 4);
        assertEq(logs[0].topics[2], bytes32(uint256(uint160(reviewer))));
        assertEq(logs[0].topics[3], keccak256(bytes("recourse:v1")));
    }

    function test_feedback_ownerCannotReviewItselfButAnyoneElseCan() public {
        vm.prank(agentOwner);
        uint256 id = identity.register("ipfs://a");
        vm.prank(agentOwner);
        vm.expectRevert(MockReputationRegistry.SelfFeedback.selector);
        reputation.giveFeedback(id, 100, 0, "", "", "", "", bytes32(0));
        vm.prank(reviewer);
        reputation.giveFeedback(id, 100, 0, "", "", "", "", bytes32(0));
    }

    function test_agentWallet_defaultsToRegistrantAndIsOwnerOnly() public {
        vm.prank(agentOwner);
        uint256 id = identity.register("ipfs://a");
        assertEq(identity.getMetadata(id, "agentWallet"), abi.encodePacked(agentOwner));
        assertEq(identity.getMetadata(id, "other"), "");
        vm.prank(reviewer);
        vm.expectRevert(MockIdentityRegistry.NotAgentOwner.selector);
        identity.setAgentWallet(id, reviewer);
        vm.prank(agentOwner);
        identity.setAgentWallet(id, reviewer);
        assertEq(identity.getMetadata(id, "agentWallet"), abi.encodePacked(reviewer));
    }
}
