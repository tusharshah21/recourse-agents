// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {RecourseEscrowHedera} from "../src/hedera/RecourseEscrowHedera.sol";
import {IRecourseEscrow} from "../src/interfaces/IRecourseEscrow.sol";
import {MockHTS, MockHRC719Token} from "./mocks/Mocks.sol";

contract RecourseEscrowHederaTest is Test {
    RecourseEscrowHedera internal escrow;
    MockHRC719Token internal token;
    MockHTS internal hts = MockHTS(address(0x167));

    address internal owner = makeAddr("owner");
    address internal buyer = makeAddr("buyer");
    address internal seller = makeAddr("seller");
    address internal evaluator = makeAddr("evaluator");
    address internal feeRecipient = makeAddr("feeRecipient");

    function setUp() public {
        vm.warp(1_800_000_000);
        escrow = new RecourseEscrowHedera(owner, 100, feeRecipient);
        token = new MockHRC719Token();
        vm.etch(address(0x167), address(new MockHTS()).code);
        hts.setNextCode(22); // storage is not copied by etch
    }

    function test_precompile_associatesThisContract() public {
        vm.expectEmit(address(escrow));
        emit RecourseEscrowHedera.TokenAssociated(
            address(token), RecourseEscrowHedera.AssociationPath.Precompile, 22
        );
        vm.prank(owner);
        escrow.associate(address(token), RecourseEscrowHedera.AssociationPath.Precompile);
        assertEq(hts.lastAccount(), address(escrow));
        assertEq(hts.lastToken(), address(token));
    }

    function test_precompile_alreadyAssociatedIsAccepted() public {
        hts.setNextCode(194);
        vm.prank(owner);
        escrow.associate(address(token), RecourseEscrowHedera.AssociationPath.Precompile);
    }

    function test_precompile_failureCodeReverts() public {
        hts.setNextCode(184); // TOKEN_IS_PAUSED: any code other than 22 or 194
        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(
                RecourseEscrowHedera.AssociationFailed.selector,
                address(token),
                RecourseEscrowHedera.AssociationPath.Precompile,
                int64(184)
            )
        );
        escrow.associate(address(token), RecourseEscrowHedera.AssociationPath.Precompile);
    }

    function test_precompile_missingSystemContractReverts() public {
        vm.etch(address(0x167), "");
        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(
                RecourseEscrowHedera.AssociationFailed.selector,
                address(token),
                RecourseEscrowHedera.AssociationPath.Precompile,
                int64(21)
            )
        );
        escrow.associate(address(token), RecourseEscrowHedera.AssociationPath.Precompile);
    }

    function test_hrc719_associatesThroughTheFacade() public {
        vm.prank(owner);
        escrow.associate(address(token), RecourseEscrowHedera.AssociationPath.HRC719);
        assertTrue(token.associated(address(escrow)));
    }

    function test_hrc719_revertingFacadeReverts() public {
        token.setShouldRevert(true);
        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(
                RecourseEscrowHedera.AssociationFailed.selector,
                address(token),
                RecourseEscrowHedera.AssociationPath.HRC719,
                int64(21)
            )
        );
        escrow.associate(address(token), RecourseEscrowHedera.AssociationPath.HRC719);
    }

    function test_associate_onlyOwnerAndNonZeroToken() public {
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, buyer));
        escrow.associate(address(token), RecourseEscrowHedera.AssociationPath.HRC719);
        vm.prank(owner);
        vm.expectRevert(IRecourseEscrow.ZeroAddress.selector);
        escrow.associate(address(0), RecourseEscrowHedera.AssociationPath.HRC719);
    }

    function test_associate_touchesNoFundsOrJobs() public {
        bytes32 jobId = _fund();
        uint256 held = token.balanceOf(address(escrow));
        IRecourseEscrow.Job memory before = escrow.getJob(jobId);

        vm.startPrank(owner);
        escrow.associate(address(token), RecourseEscrowHedera.AssociationPath.HRC719);
        escrow.associate(address(token), RecourseEscrowHedera.AssociationPath.Precompile);
        vm.stopPrank();

        assertEq(token.balanceOf(address(escrow)), held);
        assertEq(token.allowance(address(escrow), owner), 0);
        assertEq(keccak256(abi.encode(escrow.getJob(jobId))), keccak256(abi.encode(before)));
    }

    function test_inherited_happyPathAndRefundUnchanged() public {
        bytes32 a = _fund();
        vm.prank(seller);
        escrow.submitDelivery(a, keccak256("r"));
        vm.prank(buyer);
        escrow.release(a);
        assertEq(token.balanceOf(seller), 99_000);
        assertEq(token.balanceOf(feeRecipient), 1_000);

        vm.prank(buyer);
        bytes32 b = escrow.createJob(
            seller,
            address(token),
            100_000,
            keccak256("s"),
            uint64(vm.getBlockTimestamp()) + 60,
            120,
            evaluator,
            keccak256("n2")
        );
        vm.warp(vm.getBlockTimestamp() + 61);
        escrow.claimRefund(b);
        assertEq(uint8(escrow.getJob(b).status), uint8(IRecourseEscrow.Status.Refunded));
        assertEq(token.balanceOf(address(escrow)), 0);
    }

    function _fund() internal returns (bytes32) {
        token.mint(buyer, 1_000_000);
        vm.startPrank(buyer);
        token.approve(address(escrow), type(uint256).max);
        bytes32 jobId = escrow.createJob(
            seller,
            address(token),
            100_000,
            keccak256("s"),
            uint64(vm.getBlockTimestamp()) + 60,
            120,
            evaluator,
            keccak256("n1")
        );
        vm.stopPrank();
        return jobId;
    }
}
