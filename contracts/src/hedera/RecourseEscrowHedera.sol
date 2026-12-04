// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {RecourseEscrow} from "../RecourseEscrow.sol";

/// @title RecourseEscrowHedera
/// @notice Hedera-only variant. On Hedera a contract must be associated with an HTS token before it can hold
/// it. This adds exactly one capability: the owner can associate the escrow with a token. It cannot transfer,
/// approve, or touch any job. RecourseEscrow itself stays chain-agnostic (Tachi, local chains).
contract RecourseEscrowHedera is RecourseEscrow {
    enum AssociationPath {
        HRC719, // token.associate() on the token's EVM facade (HIP-719); associates msg.sender, i.e. this contract
        Precompile // IHederaTokenService(0x167).associateToken(address(this), token)
    }

    address internal constant HTS_PRECOMPILE = address(0x167);
    int64 internal constant SUCCESS = 22;
    int64 internal constant TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT = 194;
    int64 internal constant NO_RESPONSE = 21; // UNKNOWN: the call failed or returned nothing

    event TokenAssociated(address indexed token, AssociationPath path, int64 responseCode);

    error AssociationFailed(address token, AssociationPath path, int64 responseCode);

    constructor(address initialOwner, uint16 initialFeeBps, address initialFeeRecipient)
        RecourseEscrow(initialOwner, initialFeeBps, initialFeeRecipient)
    {}

    /// @notice Associate this escrow with an HTS token. Owner only. Succeeds if already associated.
    function associate(address token, AssociationPath path) external onlyOwner {
        if (token == address(0)) revert ZeroAddress();
        // Low-level calls: system contracts and token facades do not always report code size like normal
        // contracts, and a revert or empty answer must turn into a clear AssociationFailed.
        bool ok;
        bytes memory ret;
        if (path == AssociationPath.HRC719) {
            (ok, ret) = token.call(abi.encodeWithSignature("associate()"));
        } else {
            (ok, ret) = HTS_PRECOMPILE.call(
                abi.encodeWithSignature("associateToken(address,address)", address(this), token)
            );
        }
        int64 code = ok && ret.length >= 32 ? _decodeCode(ret) : NO_RESPONSE;
        if (code != SUCCESS && code != TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT) {
            revert AssociationFailed(token, path, code);
        }
        // The event reports the outcome of the call, so it has to come after it. Owner only, and the call
        // can reach no job or balance state.
        // forge-lint: disable-next-line(reentrancy-events)
        emit TokenAssociated(token, path, code);
    }

    /// @dev HRC-719 returns uint256, the precompile int64; both ABI-encode as one 32-byte word.
    function _decodeCode(bytes memory ret) private pure returns (int64) {
        int256 word = abi.decode(ret, (int256));
        if (word < type(int64).min || word > type(int64).max) return NO_RESPONSE;
        // forge-lint: disable-next-line(unsafe-typecast)
        return int64(word); // range checked on the line above
    }
}
