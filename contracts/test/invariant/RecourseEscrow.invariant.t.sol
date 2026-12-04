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

    /// Coverage guard: a run that funded several jobs must also have settled some, or the
    /// invariants above would hold vacuously.
    function afterInvariant() public view {
        if (handler.jobCount() >= 5) assertGt(handler.settled(), 0, "no job was ever settled");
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
