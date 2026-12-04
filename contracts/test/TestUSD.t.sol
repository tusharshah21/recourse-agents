// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {TestUSD} from "../src/mocks/TestUSD.sol";

contract TestUSDTest is Test {
    TestUSD internal usd;
    address internal owner = makeAddr("owner");
    address internal other = makeAddr("other");

    function setUp() public {
        usd = new TestUSD(owner);
    }

    function test_metadata() public view {
        assertEq(usd.decimals(), 6);
        assertEq(usd.symbol(), "tUSD");
    }

    function test_onlyOwnerMints() public {
        vm.prank(owner);
        usd.mint(other, 5_000_000);
        assertEq(usd.balanceOf(other), 5_000_000);
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, other));
        usd.mint(other, 1);
    }
}
