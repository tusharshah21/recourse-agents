// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IRecourseEscrow} from "../src/interfaces/IRecourseEscrow.sol";
import {EscrowBase} from "./EscrowBase.sol";

contract RecourseEscrowFuzzTest is EscrowBase {
    function testFuzz_release_conservesFunds(uint128 amount, uint16 feeBps, bool early) public {
        amount = uint128(bound(amount, 1, type(uint128).max / 2));
        feeBps = uint16(bound(feeBps, 0, escrow.MAX_FEE_BPS()));
        vm.prank(owner);
        escrow.setFeeBps(feeBps);
        usd.mint(buyer, amount);
        uint256 buyerBefore = usd.balanceOf(buyer);

        bytes32 jobId = _createAs(buyer, NONCE, amount);
        if (!early) _deliver(jobId);
        vm.prank(buyer);
        escrow.release(jobId);

        uint256 fee = (uint256(amount) * feeBps) / 10_000;
        assertEq(usd.balanceOf(seller), amount - fee);
        assertEq(usd.balanceOf(feeRecipient), fee);
        assertEq(usd.balanceOf(address(escrow)), 0);
        assertEq(buyerBefore - usd.balanceOf(buyer), amount);
        assertLe(fee, (uint256(amount) * escrow.MAX_FEE_BPS()) / 10_000, "fee never above the cap");
    }

    function testFuzz_refunds_returnEverythingAndChargeNoFee(uint128 amount, bool rejectPath) public {
        amount = uint128(bound(amount, 1, type(uint128).max / 2));
        usd.mint(buyer, amount);
        uint256 buyerBefore = usd.balanceOf(buyer);
        bytes32 jobId = _createAs(buyer, NONCE, amount);
        if (rejectPath) {
            _deliver(jobId);
            vm.prank(evaluator);
            escrow.reject(jobId, bytes32(0));
        } else {
            vm.warp(escrow.getJob(jobId).deadline + 1);
            escrow.claimRefund(jobId);
        }
        assertEq(usd.balanceOf(buyer), buyerBefore);
        assertEq(usd.balanceOf(feeRecipient), 0);
        assertEq(usd.balanceOf(seller), 0);
        assertEq(usd.balanceOf(address(escrow)), 0);
    }

    function testFuzz_delivery_allowedExactlyUpToDeadline(uint64 duration, uint64 delay) public {
        duration = uint64(bound(duration, 1, escrow.MAX_JOB_DURATION()));
        delay = uint64(bound(delay, 0, uint64(escrow.MAX_JOB_DURATION()) * 2));
        vm.prank(buyer);
        bytes32 jobId = escrow.createJob(
            seller,
            address(usd),
            AMOUNT,
            SPEC,
            uint64(vm.getBlockTimestamp()) + duration,
            WINDOW,
            evaluator,
            NONCE
        );
        vm.warp(vm.getBlockTimestamp() + delay);
        vm.prank(seller);
        if (delay <= duration) {
            escrow.submitDelivery(jobId, RESPONSE);
            assertEq(uint8(_status(jobId)), uint8(IRecourseEscrow.Status.Delivered));
        } else {
            vm.expectRevert(IRecourseEscrow.DeadlinePassed.selector);
            escrow.submitDelivery(jobId, RESPONSE);
            escrow.claimRefund(jobId);
            assertEq(uint8(_status(jobId)), uint8(IRecourseEscrow.Status.Refunded));
        }
    }

    function testFuzz_reviewWindow_splitsRejectAndClaimPayment(uint32 window, uint32 delay) public {
        window = uint32(bound(window, 1, escrow.MAX_REVIEW_WINDOW()));
        delay = uint32(bound(delay, 0, uint256(escrow.MAX_REVIEW_WINDOW()) * 2));
        vm.prank(buyer);
        bytes32 jobId = escrow.createJob(
            seller,
            address(usd),
            AMOUNT,
            SPEC,
            uint64(vm.getBlockTimestamp()) + DURATION,
            window,
            evaluator,
            NONCE
        );
        _deliver(jobId);
        vm.warp(vm.getBlockTimestamp() + delay);
        if (delay <= window) {
            vm.expectRevert(IRecourseEscrow.ReviewWindowOpen.selector);
            escrow.claimPayment(jobId);
            vm.prank(evaluator);
            escrow.reject(jobId, bytes32(0));
        } else {
            vm.prank(evaluator);
            vm.expectRevert(IRecourseEscrow.ReviewWindowClosed.selector);
            escrow.reject(jobId, bytes32(0));
            escrow.claimPayment(jobId);
        }
    }

    function testFuzz_onlyEvaluatorCanReject(address caller) public {
        vm.assume(caller != evaluator);
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        vm.prank(caller);
        vm.expectRevert(IRecourseEscrow.NotEvaluator.selector);
        escrow.reject(jobId, bytes32(0));
    }

    function testFuzz_jobIdIsDeterministicPerBuyerAndNonce(address who, bytes32 nonce) public view {
        assertEq(escrow.jobIdFor(who, nonce), keccak256(abi.encode(who, nonce)));
    }
}
