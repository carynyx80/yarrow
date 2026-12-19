// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {YarrowRevenueSplitter, IERC20} from "../src/YarrowRevenueSplitter.sol";

interface Vm {
    function prank(address) external;
    function expectRevert(bytes4) external;
    function expectEmit(bool, bool, bool, bool) external;
}

contract MockUSD {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    bool public returnFalse;
    function mint(address to, uint256 v) external { balanceOf[to] += v; }
    function approve(address s, uint256 v) external returns (bool) { allowance[msg.sender][s] = v; return true; }
    function setReturnFalse(bool b) external { returnFalse = b; }
    function transferFrom(address f, address t, uint256 v) external returns (bool) {
        if (returnFalse) return false;
        require(allowance[f][msg.sender] >= v, "allowance");
        require(balanceOf[f] >= v, "balance");
        allowance[f][msg.sender] -= v; balanceOf[f] -= v; balanceOf[t] += v;
        return true;
    }
}

contract YarrowRevenueSplitterTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    event OrderPaid(bytes32 indexed orderId, address indexed payer, address indexed expert, uint256 amount, uint256 fee);

    MockUSD usd;
    YarrowRevenueSplitter s;
    address treasury = address(0x7EA5);
    address expert = address(0xE4);
    address buyer = address(0xB0);

    function setUp() public {
        usd = new MockUSD();
        s = new YarrowRevenueSplitter(IERC20(address(usd)), treasury);
        usd.mint(buyer, 1_000_000_000);
        vm.prank(buyer);
        usd.approve(address(s), type(uint256).max);
    }

    function test_splits_90_10() public {
        vm.expectEmit(true, true, true, true);
        emit OrderPaid(bytes32("o1"), buyer, expert, 25_000_000, 2_500_000);
        vm.prank(buyer);
        s.pay(bytes32("o1"), expert, 25_000_000);
        require(usd.balanceOf(expert) == 22_500_000, "expert 90%");
        require(usd.balanceOf(treasury) == 2_500_000, "treasury 10%");
        require(usd.balanceOf(address(s)) == 0, "holds nothing");
        require(s.paid(bytes32("o1")), "marked paid");
    }

    function test_rounding_favours_expert() public {
        vm.prank(buyer);
        s.pay(bytes32("o2"), expert, 9);
        require(usd.balanceOf(expert) == 9 && usd.balanceOf(treasury) == 0, "tiny amount all to expert");
        vm.prank(buyer);
        s.pay(bytes32("o3"), expert, 19);
        require(usd.balanceOf(expert) == 9 + 18 && usd.balanceOf(treasury) == 1, "floor fee");
    }

    function test_order_paid_once() public {
        vm.prank(buyer);
        s.pay(bytes32("o4"), expert, 100);
        vm.expectRevert(YarrowRevenueSplitter.AlreadyPaid.selector);
        vm.prank(buyer);
        s.pay(bytes32("o4"), expert, 100);
    }

    function test_rejects_zero_amount_and_expert() public {
        vm.expectRevert(YarrowRevenueSplitter.ZeroAmount.selector);
        vm.prank(buyer);
        s.pay(bytes32("o5"), expert, 0);
        vm.expectRevert(YarrowRevenueSplitter.ZeroAddress.selector);
        vm.prank(buyer);
        s.pay(bytes32("o6"), address(0), 100);
    }

    function test_reverts_when_token_returns_false() public {
        usd.setReturnFalse(true);
        vm.expectRevert(YarrowRevenueSplitter.TransferFailed.selector);
        vm.prank(buyer);
        s.pay(bytes32("o7"), expert, 100);
        require(!s.paid(bytes32("o7")), "not marked paid");
    }

    function test_fixed_configuration() public view {
        require(address(s.token()) == address(usd), "token");
        require(s.treasury() == treasury, "treasury");
        require(s.FEE_BPS() == 1000, "fee");
    }

    function test_constructor_rejects_zero() public {
        vm.expectRevert(YarrowRevenueSplitter.ZeroAddress.selector);
        new YarrowRevenueSplitter(IERC20(address(0)), treasury);
    }
}
