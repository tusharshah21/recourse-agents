// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {console2} from "forge-std/console2.sol";
import {EscrowBase} from "./EscrowBase.sol";

/// @notice CI gate for brief 3.2: every path must stay under 600k gas (Tachi caps a transaction at 1M).
/// Storage is cooled before each measurement so the numbers are cold-access costs, plus a 30k allowance for
/// the intrinsic transaction cost and calldata that gasleft() does not see.
contract RecourseEscrowGasTest is EscrowBase {
    uint256 internal constant LIMIT = 600_000;
    uint256 internal constant INTRINSIC_ALLOWANCE = 30_000;

    function _cool() internal {
        vm.cool(address(escrow));
        vm.cool(address(usd));
    }

    function _check(string memory path, uint256 used) internal pure {
        console2.log(path, used);
        assertLt(used + INTRINSIC_ALLOWANCE, LIMIT, path);
    }

    function test_gas_everyPathUnderLimit() public {
        // createJob
        _cool();
        vm.prank(buyer);
        uint256 g = gasleft();
        bytes32 a = escrow.createJob(
            seller,
            address(usd),
            AMOUNT,
            SPEC,
            uint64(vm.getBlockTimestamp()) + DURATION,
            WINDOW,
            evaluator,
            NONCE
        );
        _check("createJob", g - gasleft());

        // submitDelivery
        _cool();
        vm.prank(seller);
        g = gasleft();
        escrow.submitDelivery(a, RESPONSE);
        _check("submitDelivery", g - gasleft());

        // release by buyer (seller and fee recipient receive for the first time: worst case)
        _cool();
        vm.prank(buyer);
        g = gasleft();
        escrow.release(a);
        _check("release (buyer)", g - gasleft());

        // release by evaluator
        bytes32 b = _create(keccak256("b"));
        _deliver(b);
        _cool();
        vm.prank(evaluator);
        g = gasleft();
        escrow.release(b);
        _check("release (evaluator)", g - gasleft());

        // reject
        bytes32 c = _create(keccak256("c"));
        _deliver(c);
        _cool();
        vm.prank(evaluator);
        g = gasleft();
        escrow.reject(c, keccak256("reason"));
        _check("reject", g - gasleft());

        // claimPayment
        bytes32 d = _create(keccak256("d"));
        _deliver(d);
        vm.warp(vm.getBlockTimestamp() + WINDOW + 1);
        _cool();
        g = gasleft();
        escrow.claimPayment(d);
        _check("claimPayment", g - gasleft());

        // claimRefund
        bytes32 e = _create(keccak256("e"));
        vm.warp(vm.getBlockTimestamp() + DURATION + 1);
        _cool();
        g = gasleft();
        escrow.claimRefund(e);
        _check("claimRefund", g - gasleft());
    }
}
