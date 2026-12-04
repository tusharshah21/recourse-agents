// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IRecourseEscrow} from "./interfaces/IRecourseEscrow.sol";

/// @title RecourseEscrow
/// @notice ERC-20 only (never native coin), chain-agnostic, not upgradeable. The owner can only set the fee
/// (capped at 2%) and the fee recipient; it has no path to user funds.
contract RecourseEscrow is IRecourseEscrow, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant MAX_FEE_BPS = 200;
    uint16 internal constant BPS = 10_000;
    uint64 public constant MAX_JOB_DURATION = 30 days;
    uint32 public constant MAX_REVIEW_WINDOW = 30 days;

    uint16 public feeBps;
    address public feeRecipient;

    mapping(bytes32 jobId => Job) internal _jobs;

    constructor(address initialOwner, uint16 initialFeeBps, address initialFeeRecipient)
        Ownable(initialOwner)
    {
        _setFeeBps(initialFeeBps);
        _setFeeRecipient(initialFeeRecipient);
    }

    // ---------------------------------------------------------------- jobs

    /// @inheritdoc IRecourseEscrow
    function createJob(
        address seller,
        address token,
        uint128 amount,
        bytes32 specHash,
        uint64 deadline,
        uint32 reviewWindow,
        address evaluator,
        bytes32 clientNonce
    ) external nonReentrant returns (bytes32 jobId) {
        if (seller == address(0) || token == address(0) || evaluator == address(0)) {
            revert ZeroAddress();
        }
        // The evaluator can refund the buyer, so it must be neither party (D-004 of the pre-event log).
        if (seller == msg.sender || evaluator == msg.sender || evaluator == seller) revert InvalidParty();
        if (amount == 0) revert ZeroAmount();
        if (specHash == bytes32(0)) revert ZeroHash();
        if (deadline <= block.timestamp || deadline > block.timestamp + MAX_JOB_DURATION) {
            revert InvalidDeadline();
        }
        if (reviewWindow == 0 || reviewWindow > MAX_REVIEW_WINDOW) revert InvalidReviewWindow();

        jobId = jobIdFor(msg.sender, clientNonce);
        if (_jobs[jobId].status != Status.None) revert JobExists(jobId);

        uint16 jobFeeBps = feeBps;
        _jobs[jobId] = Job({
            buyer: msg.sender,
            deadline: deadline,
            reviewWindow: reviewWindow,
            seller: seller,
            deliveredAt: 0,
            feeBps: jobFeeBps,
            status: Status.Funded,
            token: token,
            evaluator: evaluator,
            amount: amount,
            specHash: specHash,
            responseHash: bytes32(0)
        });

        // Fee-on-transfer and rebasing tokens would break conservation; refuse them.
        IERC20 t = IERC20(token);
        uint256 before = t.balanceOf(address(this));
        t.safeTransferFrom(msg.sender, address(this), amount);
        // Exact equality is the point: anything else means the token skims or rebases.
        // forge-lint: disable-next-line(incorrect-strict-equality)
        if (t.balanceOf(address(this)) - before != amount) revert UnsupportedToken();

        emit JobCreated(
            jobId, msg.sender, seller, token, amount, specHash, deadline, evaluator, reviewWindow, jobFeeBps
        );
    }

    /// @inheritdoc IRecourseEscrow
    function submitDelivery(bytes32 jobId, bytes32 responseHash) external nonReentrant {
        Job storage job = _jobs[jobId];
        _requireStatus(jobId, job, Status.Funded);
        if (msg.sender != job.seller) revert NotSeller();
        if (block.timestamp > job.deadline) revert DeadlinePassed();
        if (responseHash == bytes32(0)) revert ZeroHash();

        job.status = Status.Delivered;
        // uint64 seconds last until the year 584 billion.
        // forge-lint: disable-next-line(unsafe-typecast)
        job.deliveredAt = uint64(block.timestamp);
        job.responseHash = responseHash;
        emit Delivered(jobId, responseHash);
    }

    /// @inheritdoc IRecourseEscrow
    /// @dev The buyer may release early (Funded or Delivered); the evaluator only after delivery.
    function release(bytes32 jobId) external nonReentrant {
        Job storage job = _jobs[jobId];
        if (msg.sender == job.buyer && job.status == Status.Funded) {
            _payout(jobId, job);
            return;
        }
        _requireStatus(jobId, job, Status.Delivered);
        if (msg.sender != job.buyer && msg.sender != job.evaluator) revert NotBuyerOrEvaluator();
        _payout(jobId, job);
    }

    /// @inheritdoc IRecourseEscrow
    function reject(bytes32 jobId, bytes32 reasonHash) external nonReentrant {
        Job storage job = _jobs[jobId];
        _requireStatus(jobId, job, Status.Delivered);
        if (msg.sender != job.evaluator) revert NotEvaluator();
        if (block.timestamp > uint256(job.deliveredAt) + job.reviewWindow) revert ReviewWindowClosed();

        emit Rejected(jobId, msg.sender, reasonHash);
        _refund(jobId, job, Outcome.RefundedRejected);
    }

    /// @inheritdoc IRecourseEscrow
    /// @dev Anyone may call; the funds can only go back to the buyer.
    function claimRefund(bytes32 jobId) external nonReentrant {
        Job storage job = _jobs[jobId];
        _requireStatus(jobId, job, Status.Funded);
        if (block.timestamp <= job.deadline) revert DeadlineNotPassed();
        _refund(jobId, job, Outcome.RefundedNoDelivery);
    }

    /// @inheritdoc IRecourseEscrow
    /// @dev Anyone may call; the funds can only go to the seller (minus the job's fee).
    function claimPayment(bytes32 jobId) external nonReentrant {
        Job storage job = _jobs[jobId];
        _requireStatus(jobId, job, Status.Delivered);
        if (block.timestamp <= uint256(job.deliveredAt) + job.reviewWindow) revert ReviewWindowOpen();
        _payout(jobId, job);
    }

    // ---------------------------------------------------------------- views

    function getJob(bytes32 jobId) external view returns (Job memory) {
        return _jobs[jobId];
    }

    function jobIdFor(address buyer, bytes32 clientNonce) public pure returns (bytes32) {
        return keccak256(abi.encode(buyer, clientNonce));
    }

    // ---------------------------------------------------------------- owner

    function setFeeBps(uint16 newFeeBps) external onlyOwner {
        _setFeeBps(newFeeBps);
    }

    function setFeeRecipient(address newFeeRecipient) external onlyOwner {
        _setFeeRecipient(newFeeRecipient);
    }

    // ---------------------------------------------------------------- internals

    function _requireStatus(bytes32 jobId, Job storage job, Status expected) private view {
        if (job.status != expected) revert WrongStatus(jobId, job.status);
    }

    function _payout(bytes32 jobId, Job storage job) private {
        job.status = Status.Released;
        uint256 amount = job.amount;
        uint256 fee = (amount * job.feeBps) / BPS;
        IERC20 t = IERC20(job.token);
        t.safeTransfer(job.seller, amount - fee);
        if (fee > 0) t.safeTransfer(feeRecipient, fee);
        _emitReceipt(jobId, job, fee, Outcome.Released);
    }

    function _refund(bytes32 jobId, Job storage job, Outcome outcome) private {
        job.status = Status.Refunded;
        IERC20(job.token).safeTransfer(job.buyer, job.amount);
        _emitReceipt(jobId, job, 0, outcome);
    }

    function _emitReceipt(bytes32 jobId, Job storage job, uint256 fee, Outcome outcome) private {
        emit Receipt(
            jobId, job.buyer, job.seller, job.token, job.amount, fee, outcome, job.specHash, job.responseHash
        );
    }

    function _setFeeBps(uint16 newFeeBps) private {
        if (newFeeBps > MAX_FEE_BPS) revert FeeTooHigh(newFeeBps);
        feeBps = newFeeBps;
        emit FeeBpsUpdated(newFeeBps);
    }

    function _setFeeRecipient(address newFeeRecipient) private {
        if (newFeeRecipient == address(0)) revert ZeroAddress();
        feeRecipient = newFeeRecipient;
        emit FeeRecipientUpdated(newFeeRecipient);
    }
}
