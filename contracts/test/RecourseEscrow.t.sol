// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {RecourseEscrow} from "../src/RecourseEscrow.sol";
import {IRecourseEscrow} from "../src/interfaces/IRecourseEscrow.sol";
import {FeeOnTransferToken} from "./mocks/Mocks.sol";
import {EscrowBase} from "./EscrowBase.sol";

contract RecourseEscrowTest is EscrowBase {
    // ------------------------------------------------------------ constructor and owner

    function test_constructor_setsFeeAndRecipient() public view {
        assertEq(escrow.feeBps(), FEE_BPS);
        assertEq(escrow.feeRecipient(), feeRecipient);
        assertEq(escrow.owner(), owner);
    }

    function test_constructor_rejectsFeeAboveCap() public {
        vm.expectRevert(abi.encodeWithSelector(IRecourseEscrow.FeeTooHigh.selector, uint16(201)));
        new RecourseEscrow(owner, 201, feeRecipient);
    }

    function test_constructor_rejectsZeroFeeRecipient() public {
        vm.expectRevert(IRecourseEscrow.ZeroAddress.selector);
        new RecourseEscrow(owner, FEE_BPS, address(0));
    }

    function test_owner_setsFeeWithinCap() public {
        vm.prank(owner);
        escrow.setFeeBps(200);
        assertEq(escrow.feeBps(), 200);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(IRecourseEscrow.FeeTooHigh.selector, uint16(201)));
        escrow.setFeeBps(201);
    }

    function test_owner_onlyOwnerSetsFeeAndRecipient() public {
        vm.startPrank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        escrow.setFeeBps(10);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        escrow.setFeeRecipient(stranger);
        vm.stopPrank();
    }

    function test_owner_cannotSetZeroFeeRecipient() public {
        vm.prank(owner);
        vm.expectRevert(IRecourseEscrow.ZeroAddress.selector);
        escrow.setFeeRecipient(address(0));
    }

    function test_owner_transferIsTwoStep() public {
        vm.prank(owner);
        escrow.transferOwnership(stranger);
        assertEq(escrow.owner(), owner);
        vm.prank(stranger);
        escrow.acceptOwnership();
        assertEq(escrow.owner(), stranger);
    }

    // ------------------------------------------------------------ createJob

    function test_createJob_storesJobPullsFundsAndEmits() public {
        bytes32 expectedId = escrow.jobIdFor(buyer, NONCE);
        uint64 deadline = uint64(vm.getBlockTimestamp()) + DURATION;
        vm.expectEmit(address(escrow));
        emit IRecourseEscrow.JobCreated(
            expectedId, buyer, seller, address(usd), AMOUNT, SPEC, deadline, evaluator, WINDOW, FEE_BPS
        );
        bytes32 jobId = _create(NONCE);

        assertEq(jobId, expectedId);
        assertEq(jobId, keccak256(abi.encode(buyer, NONCE)));
        IRecourseEscrow.Job memory job = escrow.getJob(jobId);
        assertEq(job.buyer, buyer);
        assertEq(job.seller, seller);
        assertEq(job.token, address(usd));
        assertEq(job.evaluator, evaluator);
        assertEq(job.amount, AMOUNT);
        assertEq(job.deadline, deadline);
        assertEq(job.reviewWindow, WINDOW);
        assertEq(job.feeBps, FEE_BPS);
        assertEq(job.specHash, SPEC);
        assertEq(job.responseHash, bytes32(0));
        assertEq(uint8(job.status), uint8(IRecourseEscrow.Status.Funded));
        assertEq(usd.balanceOf(address(escrow)), AMOUNT);
    }

    function test_createJob_sameNonceTwiceReverts() public {
        bytes32 jobId = _create(NONCE);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(IRecourseEscrow.JobExists.selector, jobId));
        escrow.createJob(
            seller,
            address(usd),
            AMOUNT,
            SPEC,
            uint64(vm.getBlockTimestamp()) + DURATION,
            WINDOW,
            evaluator,
            NONCE
        );
        assertEq(usd.balanceOf(address(escrow)), AMOUNT, "second attempt must not pay");
    }

    function test_createJob_sameNonceAfterSettlementStillReverts() public {
        bytes32 jobId = _create(NONCE);
        vm.prank(buyer);
        escrow.release(jobId);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(IRecourseEscrow.JobExists.selector, jobId));
        escrow.createJob(
            seller,
            address(usd),
            AMOUNT,
            SPEC,
            uint64(vm.getBlockTimestamp()) + DURATION,
            WINDOW,
            evaluator,
            NONCE
        );
    }

    function test_createJob_sameNonceDifferentBuyersAreDistinct() public {
        usd.mint(stranger, AMOUNT);
        vm.prank(stranger);
        usd.approve(address(escrow), AMOUNT);
        bytes32 a = _create(NONCE);
        bytes32 b = _createAs(stranger, NONCE, AMOUNT);
        assertTrue(a != b);
    }

    function test_createJob_rejectsZeroAddresses() public {
        uint64 d = uint64(vm.getBlockTimestamp()) + DURATION;
        vm.startPrank(buyer);
        vm.expectRevert(IRecourseEscrow.ZeroAddress.selector);
        escrow.createJob(address(0), address(usd), AMOUNT, SPEC, d, WINDOW, evaluator, NONCE);
        vm.expectRevert(IRecourseEscrow.ZeroAddress.selector);
        escrow.createJob(seller, address(0), AMOUNT, SPEC, d, WINDOW, evaluator, NONCE);
        vm.expectRevert(IRecourseEscrow.ZeroAddress.selector);
        escrow.createJob(seller, address(usd), AMOUNT, SPEC, d, WINDOW, address(0), NONCE);
        vm.stopPrank();
    }

    function test_createJob_rejectsOverlappingParties() public {
        uint64 d = uint64(vm.getBlockTimestamp()) + DURATION;
        vm.startPrank(buyer);
        vm.expectRevert(IRecourseEscrow.InvalidParty.selector);
        escrow.createJob(buyer, address(usd), AMOUNT, SPEC, d, WINDOW, evaluator, NONCE); // seller == buyer
        vm.expectRevert(IRecourseEscrow.InvalidParty.selector);
        escrow.createJob(seller, address(usd), AMOUNT, SPEC, d, WINDOW, buyer, NONCE); // evaluator == buyer
        vm.expectRevert(IRecourseEscrow.InvalidParty.selector);
        escrow.createJob(seller, address(usd), AMOUNT, SPEC, d, WINDOW, seller, NONCE); // evaluator == seller
        vm.stopPrank();
    }

    function test_createJob_rejectsZeroAmountAndZeroSpec() public {
        uint64 d = uint64(vm.getBlockTimestamp()) + DURATION;
        vm.startPrank(buyer);
        vm.expectRevert(IRecourseEscrow.ZeroAmount.selector);
        escrow.createJob(seller, address(usd), 0, SPEC, d, WINDOW, evaluator, NONCE);
        vm.expectRevert(IRecourseEscrow.ZeroHash.selector);
        escrow.createJob(seller, address(usd), AMOUNT, bytes32(0), d, WINDOW, evaluator, NONCE);
        vm.stopPrank();
    }

    function test_createJob_deadlineBounds() public {
        uint64 nowTs = uint64(vm.getBlockTimestamp());
        uint64 max = escrow.MAX_JOB_DURATION();
        vm.startPrank(buyer);
        vm.expectRevert(IRecourseEscrow.InvalidDeadline.selector);
        escrow.createJob(seller, address(usd), AMOUNT, SPEC, nowTs, WINDOW, evaluator, NONCE);
        vm.expectRevert(IRecourseEscrow.InvalidDeadline.selector);
        escrow.createJob(seller, address(usd), AMOUNT, SPEC, nowTs + max + 1, WINDOW, evaluator, NONCE);
        escrow.createJob(seller, address(usd), AMOUNT, SPEC, nowTs + max, WINDOW, evaluator, NONCE);
        vm.stopPrank();
    }

    function test_createJob_reviewWindowBounds() public {
        uint64 d = uint64(vm.getBlockTimestamp()) + DURATION;
        uint32 max = escrow.MAX_REVIEW_WINDOW();
        vm.startPrank(buyer);
        vm.expectRevert(IRecourseEscrow.InvalidReviewWindow.selector);
        escrow.createJob(seller, address(usd), AMOUNT, SPEC, d, 0, evaluator, NONCE);
        vm.expectRevert(IRecourseEscrow.InvalidReviewWindow.selector);
        escrow.createJob(seller, address(usd), AMOUNT, SPEC, d, max + 1, evaluator, NONCE);
        escrow.createJob(seller, address(usd), AMOUNT, SPEC, d, max, evaluator, NONCE);
        vm.stopPrank();
    }

    function test_createJob_refusesFeeOnTransferToken() public {
        FeeOnTransferToken fot = new FeeOnTransferToken();
        fot.mint(buyer, 1_000_000);
        vm.startPrank(buyer);
        fot.approve(address(escrow), type(uint256).max);
        vm.expectRevert(IRecourseEscrow.UnsupportedToken.selector);
        escrow.createJob(
            seller,
            address(fot),
            100_000,
            SPEC,
            uint64(vm.getBlockTimestamp()) + DURATION,
            WINDOW,
            evaluator,
            NONCE
        );
        vm.stopPrank();
    }

    function test_createJob_withoutAllowanceReverts() public {
        vm.prank(buyer);
        usd.approve(address(escrow), 0);
        vm.prank(buyer);
        vm.expectRevert();
        escrow.createJob(
            seller,
            address(usd),
            AMOUNT,
            SPEC,
            uint64(vm.getBlockTimestamp()) + DURATION,
            WINDOW,
            evaluator,
            NONCE
        );
    }

    // ------------------------------------------------------------ submitDelivery

    function test_submitDelivery_recordsAndEmits() public {
        bytes32 jobId = _create(NONCE);
        vm.warp(vm.getBlockTimestamp() + 10);
        vm.expectEmit(address(escrow));
        emit IRecourseEscrow.Delivered(jobId, RESPONSE);
        _deliver(jobId);
        IRecourseEscrow.Job memory job = escrow.getJob(jobId);
        assertEq(uint8(job.status), uint8(IRecourseEscrow.Status.Delivered));
        assertEq(job.deliveredAt, vm.getBlockTimestamp());
        assertEq(job.responseHash, RESPONSE);
    }

    function test_submitDelivery_onlySeller() public {
        bytes32 jobId = _create(NONCE);
        vm.prank(buyer);
        vm.expectRevert(IRecourseEscrow.NotSeller.selector);
        escrow.submitDelivery(jobId, RESPONSE);
    }

    function test_submitDelivery_allowedAtDeadlineNotAfter() public {
        bytes32 a = _create(NONCE);
        bytes32 b = _create(keccak256("intent-2"));
        vm.warp(escrow.getJob(a).deadline);
        _deliver(a);
        vm.warp(vm.getBlockTimestamp() + 1);
        vm.prank(seller);
        vm.expectRevert(IRecourseEscrow.DeadlinePassed.selector);
        escrow.submitDelivery(b, RESPONSE);
    }

    function test_submitDelivery_rejectsZeroHashAndSecondDelivery() public {
        bytes32 jobId = _create(NONCE);
        vm.prank(seller);
        vm.expectRevert(IRecourseEscrow.ZeroHash.selector);
        escrow.submitDelivery(jobId, bytes32(0));
        _deliver(jobId);
        vm.prank(seller);
        vm.expectRevert(
            abi.encodeWithSelector(
                IRecourseEscrow.WrongStatus.selector, jobId, IRecourseEscrow.Status.Delivered
            )
        );
        escrow.submitDelivery(jobId, keccak256("other"));
    }

    function test_submitDelivery_unknownJobReverts() public {
        bytes32 unknown = keccak256("nope");
        vm.prank(seller);
        vm.expectRevert(
            abi.encodeWithSelector(IRecourseEscrow.WrongStatus.selector, unknown, IRecourseEscrow.Status.None)
        );
        escrow.submitDelivery(unknown, RESPONSE);
    }

    // ------------------------------------------------------------ release

    function test_release_byBuyerAfterDeliveryPaysSellerAndFee() public {
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        uint256 fee = _fee(AMOUNT);
        vm.expectEmit(address(escrow));
        emit IRecourseEscrow.Receipt(
            jobId, buyer, seller, address(usd), AMOUNT, fee, IRecourseEscrow.Outcome.Released, SPEC, RESPONSE
        );
        vm.prank(buyer);
        escrow.release(jobId);
        assertEq(usd.balanceOf(seller), AMOUNT - fee);
        assertEq(usd.balanceOf(feeRecipient), fee);
        assertEq(usd.balanceOf(address(escrow)), 0);
        assertEq(uint8(_status(jobId)), uint8(IRecourseEscrow.Status.Released));
    }

    function test_release_byBuyerBeforeDelivery() public {
        bytes32 jobId = _create(NONCE);
        vm.prank(buyer);
        escrow.release(jobId);
        assertEq(usd.balanceOf(seller), AMOUNT - _fee(AMOUNT));
    }

    function test_release_byEvaluatorOnlyAfterDelivery() public {
        bytes32 jobId = _create(NONCE);
        vm.prank(evaluator);
        vm.expectRevert(
            abi.encodeWithSelector(IRecourseEscrow.WrongStatus.selector, jobId, IRecourseEscrow.Status.Funded)
        );
        escrow.release(jobId);
        _deliver(jobId);
        vm.prank(evaluator);
        escrow.release(jobId);
        assertEq(uint8(_status(jobId)), uint8(IRecourseEscrow.Status.Released));
    }

    function test_release_bySellerOrStrangerReverts() public {
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        vm.prank(seller);
        vm.expectRevert(IRecourseEscrow.NotBuyerOrEvaluator.selector);
        escrow.release(jobId);
        vm.prank(stranger);
        vm.expectRevert(IRecourseEscrow.NotBuyerOrEvaluator.selector);
        escrow.release(jobId);
    }

    function test_release_usesFeeSnapshotFromCreation() public {
        bytes32 jobId = _create(NONCE);
        vm.prank(owner);
        escrow.setFeeBps(200);
        vm.prank(buyer);
        escrow.release(jobId);
        assertEq(usd.balanceOf(feeRecipient), _fee(AMOUNT), "old fee applies");
    }

    function test_release_zeroFeeSkipsFeeTransfer() public {
        vm.prank(owner);
        escrow.setFeeBps(0);
        bytes32 jobId = _create(NONCE);
        vm.prank(buyer);
        escrow.release(jobId);
        assertEq(usd.balanceOf(seller), AMOUNT);
        assertEq(usd.balanceOf(feeRecipient), 0);
    }

    // ------------------------------------------------------------ reject

    function test_reject_byEvaluatorRefundsInFullAndEmits() public {
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        uint256 before = usd.balanceOf(buyer);
        bytes32 reason = keccak256("schema mismatch");
        vm.expectEmit(address(escrow));
        emit IRecourseEscrow.Rejected(jobId, evaluator, reason);
        vm.expectEmit(address(escrow));
        emit IRecourseEscrow.Receipt(
            jobId,
            buyer,
            seller,
            address(usd),
            AMOUNT,
            0,
            IRecourseEscrow.Outcome.RefundedRejected,
            SPEC,
            RESPONSE
        );
        vm.prank(evaluator);
        escrow.reject(jobId, reason);
        assertEq(usd.balanceOf(buyer), before + AMOUNT);
        assertEq(usd.balanceOf(feeRecipient), 0, "no fee on refunds");
        assertEq(uint8(_status(jobId)), uint8(IRecourseEscrow.Status.Refunded));
    }

    function test_reject_onlyEvaluator() public {
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        vm.prank(buyer);
        vm.expectRevert(IRecourseEscrow.NotEvaluator.selector);
        escrow.reject(jobId, bytes32(0));
        vm.prank(seller);
        vm.expectRevert(IRecourseEscrow.NotEvaluator.selector);
        escrow.reject(jobId, bytes32(0));
    }

    function test_reject_onlyAfterDelivery() public {
        bytes32 jobId = _create(NONCE);
        vm.prank(evaluator);
        vm.expectRevert(
            abi.encodeWithSelector(IRecourseEscrow.WrongStatus.selector, jobId, IRecourseEscrow.Status.Funded)
        );
        escrow.reject(jobId, bytes32(0));
    }

    function test_reject_allowedAtLastSecondOfWindowNotAfter() public {
        bytes32 a = _create(NONCE);
        bytes32 b = _create(keccak256("intent-2"));
        _deliver(a);
        _deliver(b);
        vm.warp(vm.getBlockTimestamp() + WINDOW);
        vm.prank(evaluator);
        escrow.reject(a, bytes32(0));
        vm.warp(vm.getBlockTimestamp() + 1);
        vm.prank(evaluator);
        vm.expectRevert(IRecourseEscrow.ReviewWindowClosed.selector);
        escrow.reject(b, bytes32(0));
    }

    // ------------------------------------------------------------ claimRefund

    function test_claimRefund_byAnyoneAfterDeadline() public {
        bytes32 jobId = _create(NONCE);
        uint256 before = usd.balanceOf(buyer);
        vm.warp(escrow.getJob(jobId).deadline + 1);
        vm.expectEmit(address(escrow));
        emit IRecourseEscrow.Receipt(
            jobId,
            buyer,
            seller,
            address(usd),
            AMOUNT,
            0,
            IRecourseEscrow.Outcome.RefundedNoDelivery,
            SPEC,
            bytes32(0)
        );
        vm.prank(stranger);
        escrow.claimRefund(jobId);
        assertEq(usd.balanceOf(buyer), before + AMOUNT);
        assertEq(usd.balanceOf(stranger), 0);
    }

    function test_claimRefund_notAtDeadline() public {
        bytes32 jobId = _create(NONCE);
        vm.warp(escrow.getJob(jobId).deadline);
        vm.expectRevert(IRecourseEscrow.DeadlineNotPassed.selector);
        escrow.claimRefund(jobId);
    }

    function test_claimRefund_notAfterDelivery() public {
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        vm.warp(escrow.getJob(jobId).deadline + 1);
        vm.expectRevert(
            abi.encodeWithSelector(
                IRecourseEscrow.WrongStatus.selector, jobId, IRecourseEscrow.Status.Delivered
            )
        );
        escrow.claimRefund(jobId);
    }

    // ------------------------------------------------------------ claimPayment

    function test_claimPayment_byAnyoneAfterWindow() public {
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        vm.warp(vm.getBlockTimestamp() + WINDOW + 1);
        vm.prank(stranger);
        escrow.claimPayment(jobId);
        assertEq(usd.balanceOf(seller), AMOUNT - _fee(AMOUNT));
        assertEq(usd.balanceOf(feeRecipient), _fee(AMOUNT));
        assertEq(usd.balanceOf(stranger), 0);
    }

    function test_claimPayment_notWithinWindow() public {
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        vm.warp(vm.getBlockTimestamp() + WINDOW);
        vm.expectRevert(IRecourseEscrow.ReviewWindowOpen.selector);
        escrow.claimPayment(jobId);
    }

    function test_claimPayment_notBeforeDelivery() public {
        bytes32 jobId = _create(NONCE);
        vm.warp(vm.getBlockTimestamp() + DURATION + WINDOW + 1);
        vm.expectRevert(
            abi.encodeWithSelector(IRecourseEscrow.WrongStatus.selector, jobId, IRecourseEscrow.Status.Funded)
        );
        escrow.claimPayment(jobId);
    }

    // ------------------------------------------------------------ terminal states

    function test_terminal_releasedJobCannotMoveAgain() public {
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        vm.prank(buyer);
        escrow.release(jobId);
        _expectAllMovesRevert(jobId, IRecourseEscrow.Status.Released);
    }

    function test_terminal_refundedJobCannotMoveAgain() public {
        bytes32 jobId = _create(NONCE);
        _deliver(jobId);
        vm.prank(evaluator);
        escrow.reject(jobId, bytes32(0));
        _expectAllMovesRevert(jobId, IRecourseEscrow.Status.Refunded);
    }

    function _expectAllMovesRevert(bytes32 jobId, IRecourseEscrow.Status s) internal {
        bytes memory err = abi.encodeWithSelector(IRecourseEscrow.WrongStatus.selector, jobId, s);
        vm.warp(vm.getBlockTimestamp() + DURATION + WINDOW + 1);
        vm.prank(seller);
        vm.expectRevert(err);
        escrow.submitDelivery(jobId, RESPONSE);
        vm.prank(evaluator);
        vm.expectRevert(err);
        escrow.release(jobId);
        vm.prank(buyer);
        vm.expectRevert(err);
        escrow.release(jobId);
        vm.prank(evaluator);
        vm.expectRevert(err);
        escrow.reject(jobId, bytes32(0));
        vm.expectRevert(err);
        escrow.claimRefund(jobId);
        vm.expectRevert(err);
        escrow.claimPayment(jobId);
    }
}
