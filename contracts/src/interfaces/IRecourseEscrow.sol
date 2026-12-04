// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Recourse escrow interface
/// @notice Pay-on-delivery escrow for agent-to-agent payments. Every job ends in exactly one Receipt.
interface IRecourseEscrow {
    enum Status {
        None,
        Funded,
        Delivered,
        Released,
        Refunded
    }

    enum Outcome {
        Released,
        RefundedNoDelivery,
        RefundedRejected
    }

    /// @dev Packed into 7 storage slots.
    struct Job {
        address buyer;
        uint64 deadline; // seller must deliver at or before this timestamp
        uint32 reviewWindow; // seconds after delivery during which the evaluator may reject
        address seller;
        uint64 deliveredAt;
        uint16 feeBps; // snapshot at creation; an owner fee change never touches funded jobs
        Status status;
        address token;
        address evaluator; // neutral verifier, never the buyer; the only party that can reject
        uint128 amount;
        bytes32 specHash; // hash of the request and terms
        bytes32 responseHash; // hash of the delivered response
    }

    event JobCreated(
        bytes32 indexed jobId,
        address indexed buyer,
        address indexed seller,
        address token,
        uint256 amount,
        bytes32 specHash,
        uint64 deadline,
        address evaluator,
        uint32 reviewWindow,
        uint16 feeBps
    );
    event Delivered(bytes32 indexed jobId, bytes32 responseHash);
    event Rejected(bytes32 indexed jobId, address indexed evaluator, bytes32 reasonHash);
    event Receipt(
        bytes32 indexed jobId,
        address indexed buyer,
        address indexed seller,
        address token,
        uint256 amount,
        uint256 fee,
        Outcome outcome,
        bytes32 specHash,
        bytes32 responseHash
    );
    event FeeBpsUpdated(uint16 feeBps);
    event FeeRecipientUpdated(address feeRecipient);

    error ZeroAddress();
    error ZeroAmount();
    error ZeroHash();
    error InvalidParty();
    error InvalidDeadline();
    error InvalidReviewWindow();
    error JobExists(bytes32 jobId);
    error UnsupportedToken();
    error WrongStatus(bytes32 jobId, Status status);
    error NotSeller();
    error NotBuyerOrEvaluator();
    error NotEvaluator();
    error DeadlinePassed();
    error DeadlineNotPassed();
    error ReviewWindowClosed();
    error ReviewWindowOpen();
    error FeeTooHigh(uint16 feeBps);

    /// @notice Fund a job. jobId = keccak256(abi.encode(msg.sender, clientNonce)); reusing a nonce reverts,
    /// so a retried purchase can never pay twice.
    function createJob(
        address seller,
        address token,
        uint128 amount,
        bytes32 specHash,
        uint64 deadline,
        uint32 reviewWindow,
        address evaluator,
        bytes32 clientNonce
    ) external returns (bytes32 jobId);

    function submitDelivery(bytes32 jobId, bytes32 responseHash) external;
    function release(bytes32 jobId) external;
    function reject(bytes32 jobId, bytes32 reasonHash) external;
    function claimRefund(bytes32 jobId) external;
    function claimPayment(bytes32 jobId) external;

    function getJob(bytes32 jobId) external view returns (Job memory);
    function jobIdFor(address buyer, bytes32 clientNonce) external pure returns (bytes32);
    function feeBps() external view returns (uint16);
    function feeRecipient() external view returns (address);
}
