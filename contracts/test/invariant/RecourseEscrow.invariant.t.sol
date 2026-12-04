// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {RecourseEscrow} from "../../src/RecourseEscrow.sol";
import {IRecourseEscrow} from "../../src/interfaces/IRecourseEscrow.sol";
import {TestUSD} from "../../src/mocks/TestUSD.sol";
import {EscrowHandler} from "./EscrowHandler.sol";

contract RecourseEscrowInvariantTest is Test {
    RecourseEscrow internal escrow;
    TestUSD internal usd;
    EscrowHandler internal handler;
    address internal feeRecipient = makeAddr("h-fee");

    function setUp() public {
        vm.warp(1_800_000_000);
        escrow = new RecourseEscrow(address(this), 100, feeRecipient);
        usd = new TestUSD(address(this));
        handler = new EscrowHandler(escrow, usd, feeRecipient);
        for (uint256 i = 0; i < 3; i++) {
            address b = handler.buyers(i);
            usd.mint(b, type(uint96).max);
            vm.prank(b);
            usd.approve(address(escrow), type(uint256).max);
        }
        targetContract(address(handler));
    }

    /// Funds are conserved: what the escrow holds is exactly what came in minus what left.
    function invariant_balanceMatchesGhostAccounting() public view {
        assertEq(
            usd.balanceOf(address(escrow)),
            handler.ghostDeposited() - handler.ghostPaidToSellers() - handler.ghostFees()
                - handler.ghostRefunded()
        );
    }

    /// Per job: open jobs have paid nothing out; settled jobs paid out exactly their amount, once.
    function invariant_perJobConservation() public view {
        uint256 n = handler.jobCount();
        uint256 openTotal;
        for (uint256 i = 0; i < n; i++) {
            bytes32 jobId = handler.jobIds(i);
            IRecourseEscrow.Job memory job = escrow.getJob(jobId);
            bool terminal = job.status == IRecourseEscrow.Status.Released
                || job.status == IRecourseEscrow.Status.Refunded;
            if (terminal) {
                assertEq(handler.paidOut(jobId), job.amount, "settled job paid out exactly its amount");
            } else {
                assertEq(handler.paidOut(jobId), 0, "open job paid nothing out");
                openTotal += job.amount;
            }
        }
        assertEq(usd.balanceOf(address(escrow)), openTotal, "escrow holds exactly the open jobs");
    }

    /// Coverage guard: the invariants above would hold vacuously if the handler's settle actions never succeeded, so
    /// each path (release, claimRefund, claimPayment, reject) must settle a job here. This replaces a per-run
    /// `afterInvariant` guard (jobs >= 5 implies settled > 0): one random create-only run broke it, and Foundry's
    /// shrinking then replayed it on every run, though no contract was wrong (D-013 session notes).
    function test_handlerCanSettleEveryWay() public {
        uint256 actorSeeds = 10; // more than the handler's actors, so every actor gets a turn
        // 1. release (buyer, or the evaluator after delivery)
        handler.create(0, 1e6, 1 days, 1 days);
        handler.deliver(0);
        for (uint256 a = 0; a < actorSeeds; a++) handler.release(0, a);
        assertEq(handler.settled(), 1, "release settles");
        // 2. claimRefund: no delivery, deadline passed (anyone)
        handler.create(1, 1e6, 1 hours, 1 days);
        handler.warp(2 hours);
        handler.claimRefund(1, 0);
        assertEq(handler.settled(), 2, "claimRefund settles");
        // 3. claimPayment: delivered, review window passed (anyone)
        handler.create(2, 1e6, 1 days, 1 hours);
        handler.deliver(2);
        handler.warp(2 hours);
        handler.claimPayment(2, 0);
        assertEq(handler.settled(), 3, "claimPayment settles");
        // 4. reject: delivered, inside the window (only the evaluator succeeds)
        handler.create(0, 1e6, 1 days, 1 days);
        handler.deliver(3);
        for (uint256 a = 0; a < actorSeeds; a++) handler.reject(3, a);
        assertEq(handler.settled(), 4, "reject settles");
        assertEq(handler.illegalReject(), 0, "only the evaluator rejected");
    }

    /// A terminal state never changes; fees are never charged on refunds; only legal transitions succeed.
    function invariant_noIllegalTransitions() public view {
        assertEq(handler.terminalChanged(), 0, "terminal state changed");
        assertEq(handler.feeOnRefund(), 0, "fee charged on a refund");
        assertEq(handler.illegalReject(), 0, "reject outside evaluator/delivered/window");
        assertEq(handler.illegalRefund(), 0, "refund before deadline or after delivery");
        assertEq(handler.illegalPayment(), 0, "payment claimed inside the window");
    }
}
