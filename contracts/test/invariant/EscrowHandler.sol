// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {RecourseEscrow} from "../../src/RecourseEscrow.sol";
import {IRecourseEscrow} from "../../src/interfaces/IRecourseEscrow.sol";
import {TestUSD} from "../../src/mocks/TestUSD.sol";

/// @dev Drives random sequences of escrow calls from random actors and keeps ghost accounting of every
/// token movement, measured from balances rather than trusted from the contract.
contract EscrowHandler is Test {
    RecourseEscrow public immutable escrow;
    TestUSD public immutable usd;
    address public immutable seller = makeAddr("h-seller");
    address public immutable evaluator = makeAddr("h-evaluator");
    address public immutable feeRecipient;

    address[] public buyers;
    address[] internal actors;
    bytes32[] public jobIds;
    uint256 internal nonceCounter;

    uint256 public ghostDeposited;
    uint256 public ghostPaidToSellers;
    uint256 public ghostFees;
    uint256 public ghostRefunded;
    mapping(bytes32 => uint256) public paidOut; // everything that left the escrow for this job
    uint256 public settled; // successful release, reject, claimRefund and claimPayment calls

    // Violations observed while running; the invariants assert these stay zero.
    uint256 public feeOnRefund;
    uint256 public illegalReject;
    uint256 public illegalRefund;
    uint256 public illegalPayment;
    uint256 public terminalChanged;
    mapping(bytes32 => IRecourseEscrow.Status) public terminalStatus;

    constructor(RecourseEscrow escrow_, TestUSD usd_, address feeRecipient_) {
        escrow = escrow_;
        usd = usd_;
        feeRecipient = feeRecipient_;
        for (uint256 i = 0; i < 3; i++) {
            address b = makeAddr(string.concat("h-buyer-", vm.toString(i)));
            buyers.push(b); // funded and approved by the test's setUp
            actors.push(b);
        }
        actors.push(seller);
        actors.push(evaluator);
        actors.push(makeAddr("h-stranger"));
    }

    function jobCount() external view returns (uint256) {
        return jobIds.length;
    }

    // ------------------------------------------------------------ actions

    function create(uint256 buyerSeed, uint128 amount, uint64 duration, uint32 window) external {
        address b = buyers[buyerSeed % buyers.length];
        amount = uint128(bound(amount, 1, 1e12));
        duration = uint64(bound(duration, 1, 7 days));
        window = uint32(bound(window, 1, 7 days));
        bytes32 nonce = bytes32(++nonceCounter);
        vm.prank(b);
        bytes32 jobId = escrow.createJob(
            seller,
            address(usd),
            amount,
            keccak256("spec"),
            uint64(vm.getBlockTimestamp()) + duration,
            window,
            evaluator,
            nonce
        );
        jobIds.push(jobId);
        ghostDeposited += amount;
    }

    function deliver(uint256 jobSeed) external {
        bytes32 jobId = _pick(jobSeed);
        if (jobId == bytes32(0)) return;
        vm.prank(seller);
        try escrow.submitDelivery(jobId, keccak256(abi.encode(jobId))) {} catch {}
        _checkTerminal(jobId);
    }

    function release(uint256 jobSeed, uint256 actorSeed) external {
        bytes32 jobId = _pick(jobSeed);
        if (jobId == bytes32(0)) return;
        address actor = actors[actorSeed % actors.length];
        _settle(jobId, actor, abi.encodeCall(escrow.release, (jobId)));
    }

    function reject(uint256 jobSeed, uint256 actorSeed) external {
        bytes32 jobId = _pick(jobSeed);
        if (jobId == bytes32(0)) return;
        address actor = actors[actorSeed % actors.length];
        IRecourseEscrow.Job memory before = escrow.getJob(jobId);
        bool ok = _settle(jobId, actor, abi.encodeCall(escrow.reject, (jobId, bytes32(0))));
        if (ok) {
            bool legal = actor == before.evaluator && before.status == IRecourseEscrow.Status.Delivered
                && vm.getBlockTimestamp() <= uint256(before.deliveredAt) + before.reviewWindow;
            if (!legal) illegalReject++;
        }
    }

    function claimRefund(uint256 jobSeed, uint256 actorSeed) external {
        bytes32 jobId = _pick(jobSeed);
        if (jobId == bytes32(0)) return;
        IRecourseEscrow.Job memory before = escrow.getJob(jobId);
        bool ok =
            _settle(jobId, actors[actorSeed % actors.length], abi.encodeCall(escrow.claimRefund, (jobId)));
        if (
            ok
                && !(before.status == IRecourseEscrow.Status.Funded
                    && vm.getBlockTimestamp() > before.deadline)
        ) {
            illegalRefund++;
        }
    }

    function claimPayment(uint256 jobSeed, uint256 actorSeed) external {
        bytes32 jobId = _pick(jobSeed);
        if (jobId == bytes32(0)) return;
        IRecourseEscrow.Job memory before = escrow.getJob(jobId);
        bool ok =
            _settle(jobId, actors[actorSeed % actors.length], abi.encodeCall(escrow.claimPayment, (jobId)));
        bool legal = before.status == IRecourseEscrow.Status.Delivered
            && vm.getBlockTimestamp() > uint256(before.deliveredAt) + before.reviewWindow;
        if (ok && !legal) illegalPayment++;
    }

    function warp(uint32 secs) external {
        vm.warp(vm.getBlockTimestamp() + bound(secs, 1, 3 days));
    }

    // ------------------------------------------------------------ helpers

    function _pick(uint256 seed) internal view returns (bytes32) {
        if (jobIds.length == 0) return bytes32(0);
        return jobIds[seed % jobIds.length];
    }

    /// @dev Calls the escrow as `actor` and books every balance change. Returns whether the call succeeded.
    function _settle(bytes32 jobId, address actor, bytes memory data) internal returns (bool ok) {
        IRecourseEscrow.Job memory job = escrow.getJob(jobId);
        uint256 sellerBefore = usd.balanceOf(seller);
        uint256 feeBefore = usd.balanceOf(feeRecipient);
        uint256 buyerBefore = usd.balanceOf(job.buyer);
        vm.prank(actor);
        (ok,) = address(escrow).call(data);
        uint256 toSeller = usd.balanceOf(seller) - sellerBefore;
        uint256 toFee = usd.balanceOf(feeRecipient) - feeBefore;
        uint256 toBuyer = usd.balanceOf(job.buyer) - buyerBefore;
        ghostPaidToSellers += toSeller;
        ghostFees += toFee;
        ghostRefunded += toBuyer;
        paidOut[jobId] += toSeller + toFee + toBuyer;
        if (toBuyer > 0 && toFee > 0) feeOnRefund++;
        if (ok) settled++;
        _checkTerminal(jobId);
    }

    function _checkTerminal(bytes32 jobId) internal {
        IRecourseEscrow.Status s = escrow.getJob(jobId).status;
        IRecourseEscrow.Status seen = terminalStatus[jobId];
        if (seen != IRecourseEscrow.Status.None && seen != s) terminalChanged++;
        if (s == IRecourseEscrow.Status.Released || s == IRecourseEscrow.Status.Refunded) {
            terminalStatus[jobId] = s;
        }
    }
}
