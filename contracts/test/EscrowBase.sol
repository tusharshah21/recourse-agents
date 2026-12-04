// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {RecourseEscrow} from "../src/RecourseEscrow.sol";
import {IRecourseEscrow} from "../src/interfaces/IRecourseEscrow.sol";
import {TestUSD} from "../src/mocks/TestUSD.sol";

abstract contract EscrowBase is Test {
    RecourseEscrow internal escrow;
    TestUSD internal usd;

    address internal owner = makeAddr("owner");
    address internal buyer = makeAddr("buyer");
    address internal seller = makeAddr("seller");
    address internal evaluator = makeAddr("evaluator");
    address internal feeRecipient = makeAddr("feeRecipient");
    address internal stranger = makeAddr("stranger");

    uint128 internal constant AMOUNT = 50_000; // 0.05 tUSD
    uint16 internal constant FEE_BPS = 100;
    uint64 internal constant DURATION = 600;
    uint32 internal constant WINDOW = 300;
    bytes32 internal constant SPEC = keccak256("spec");
    bytes32 internal constant RESPONSE = keccak256("response");
    bytes32 internal constant NONCE = keccak256("intent-1");

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        escrow = new RecourseEscrow(owner, FEE_BPS, feeRecipient);
        usd = new TestUSD(address(this));
        usd.mint(buyer, 1_000_000_000_000);
        vm.prank(buyer);
        usd.approve(address(escrow), type(uint256).max);
    }

    function _create(bytes32 nonce) internal returns (bytes32) {
        return _createAs(buyer, nonce, AMOUNT);
    }

    function _createAs(address who, bytes32 nonce, uint128 amount) internal returns (bytes32) {
        vm.prank(who);
        return escrow.createJob(
            seller,
            address(usd),
            amount,
            SPEC,
            uint64(vm.getBlockTimestamp()) + DURATION,
            WINDOW,
            evaluator,
            nonce
        );
    }

    function _deliver(bytes32 jobId) internal {
        vm.prank(seller);
        escrow.submitDelivery(jobId, RESPONSE);
    }

    function _status(bytes32 jobId) internal view returns (IRecourseEscrow.Status) {
        return escrow.getJob(jobId).status;
    }

    function _fee(uint256 amount) internal pure returns (uint256) {
        return (amount * FEE_BPS) / 10_000;
    }
}
