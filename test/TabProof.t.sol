// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TabProof} from "../src/TabProof.sol";

contract TabProofTest is Test {
    TabProof tp;

    uint256 traderKey = 0xA11CE;
    address trader;
    address supplierA = makeAddr("supplierA");
    address supplierB = makeAddr("supplierB");
    address reporter = makeAddr("reporter");
    address constant BURN = 0x000000000000000000000000000000000000dEaD;

    uint64 constant WINDOW = 1 hours;
    uint256 constant BOND = 10 ether;
    uint256 tabId;

    function setUp() public {
        trader = vm.addr(traderKey);
        tp = new TabProof(WINDOW);
        vm.deal(trader, 100 ether);
        vm.prank(trader);
        tabId = tp.openTab{value: BOND}();
    }

    /// The test contract is the default `msg.sender`, so it can be paid a reporter bounty.
    receive() external payable {}

    // ----------------------------------------------------------- helpers

    function _voucher(address supplier, uint256 number, uint256 cumulative)
        internal
        view
        returns (TabProof.Voucher memory)
    {
        return TabProof.Voucher(tabId, supplier, number, cumulative);
    }

    function _sign(uint256 key, TabProof.Voucher memory v) internal view returns (bytes memory) {
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(key, tp.voucherDigest(v));
        return abi.encodePacked(r, s, vv);
    }

    function _redeem(address supplier, uint256 number, uint256 cumulative) internal {
        TabProof.Voucher memory v = _voucher(supplier, number, cumulative);
        tp.redeem(v, _sign(traderKey, v));
    }

    function _bond() internal view returns (uint256 b) {
        (,,, b) = tp.tabs(tabId);
    }

    function _status() internal view returns (TabProof.Status s) {
        (, s,,) = tp.tabs(tabId);
    }

    // -------------------------------------------------------- open / redeem

    function test_openTab_locksBond() public view {
        (address t, TabProof.Status s,, uint256 bond) = tp.tabs(tabId);
        assertEq(t, trader);
        assertEq(uint8(s), uint8(TabProof.Status.Open));
        assertEq(bond, BOND);
        assertEq(address(tp).balance, BOND);
    }

    function test_openTab_zeroBondReverts() public {
        vm.expectRevert(TabProof.NoBond.selector);
        tp.openTab();
    }

    function test_redeem_paysSupplier() public {
        _redeem(supplierA, 1, 1 ether);
        assertEq(supplierA.balance, 1 ether);
        assertEq(_bond(), BOND - 1 ether);
    }

    function test_redeem_cumulativePaysOnlyDelta() public {
        _redeem(supplierA, 1, 1 ether);
        _redeem(supplierA, 2, 3 ether);
        assertEq(supplierA.balance, 3 ether);
    }

    function test_redeem_skippingNumbersIsFine() public {
        _redeem(supplierA, 7, 2 ether);
        assertEq(supplierA.balance, 2 ether);
    }

    function test_redeem_anyoneCanSubmitSupplierGetsPaid() public {
        TabProof.Voucher memory v = _voucher(supplierA, 1, 1 ether);
        bytes memory sig = _sign(traderKey, v);
        vm.prank(reporter);
        tp.redeem(v, sig);
        assertEq(supplierA.balance, 1 ether);
        assertEq(reporter.balance, 0);
    }

    function test_redeem_sameVoucherTwiceReverts() public {
        TabProof.Voucher memory v = _voucher(supplierA, 1, 1 ether);
        bytes memory sig = _sign(traderKey, v);
        tp.redeem(v, sig);
        vm.expectRevert(TabProof.AlreadyRedeemed.selector);
        tp.redeem(v, sig);
        assertEq(supplierA.balance, 1 ether);
    }

    function test_redeem_staleNumberReverts() public {
        _redeem(supplierA, 5, 2 ether);
        TabProof.Voucher memory old = _voucher(supplierA, 3, 1 ether);
        bytes memory sig = _sign(traderKey, old);
        vm.expectRevert(TabProof.StaleNumber.selector);
        tp.redeem(old, sig);
    }

    function test_redeem_numberZeroReverts() public {
        TabProof.Voucher memory v = _voucher(supplierA, 0, 1 ether);
        bytes memory sig = _sign(traderKey, v);
        vm.expectRevert(TabProof.StaleNumber.selector);
        tp.redeem(v, sig);
    }

    function test_redeem_higherNumberNoHigherTotalReverts() public {
        _redeem(supplierA, 1, 2 ether);
        TabProof.Voucher memory v = _voucher(supplierA, 2, 2 ether);
        bytes memory sig = _sign(traderKey, v);
        vm.expectRevert(TabProof.NothingToPay.selector);
        tp.redeem(v, sig);
    }

    function test_redeem_wrongSignerReverts() public {
        TabProof.Voucher memory v = _voucher(supplierA, 1, 1 ether);
        bytes memory sig = _sign(0xBAD, v);
        vm.expectRevert(TabProof.BadSignature.selector);
        tp.redeem(v, sig);
    }

    function test_redeem_tamperedVoucherReverts() public {
        TabProof.Voucher memory v = _voucher(supplierA, 1, 1 ether);
        bytes memory sig = _sign(traderKey, v);
        v.cumulativeAmount = 9 ether; // supplier inflates the amount
        vm.expectRevert(TabProof.BadSignature.selector);
        tp.redeem(v, sig);
    }

    function test_redeem_cannotRedirectToAnotherSupplier() public {
        TabProof.Voucher memory v = _voucher(supplierA, 1, 1 ether);
        bytes memory sig = _sign(traderKey, v);
        v.supplier = supplierB;
        vm.expectRevert(TabProof.BadSignature.selector);
        tp.redeem(v, sig);
    }

    function test_redeem_malleatedSignatureRejected() public {
        TabProof.Voucher memory v = _voucher(supplierA, 1, 1 ether);
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(traderKey, tp.voucherDigest(v));
        uint256 n = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
        bytes32 highS = bytes32(n - uint256(s));
        uint8 flippedV = vv == 27 ? 28 : 27;
        vm.expectRevert(TabProof.BadSignature.selector);
        tp.redeem(v, abi.encodePacked(r, highS, flippedV));
    }

    function test_redeem_unknownTabReverts() public {
        TabProof.Voucher memory v = TabProof.Voucher(999, supplierA, 1, 1 ether);
        bytes memory sig = _sign(traderKey, v);
        vm.expectRevert(TabProof.UnknownTab.selector);
        tp.redeem(v, sig);
    }

    function test_redeem_cappedAtRemainingBond() public {
        _redeem(supplierA, 1, 8 ether);
        // Trader overcommitted: signs 5 ETH for B but only 2 remain.
        _redeem(supplierB, 1, 5 ether);
        assertEq(supplierB.balance, 2 ether);
        assertEq(_bond(), 0);
    }

    // ------------------------------------------------------- lanes / replay

    function test_lanes_supplierRedemptionDoesNotInvalidateAnother() public {
        // B's voucher has a lower number than A's. Redeeming A's first must not hurt B.
        _redeem(supplierA, 5, 1 ether);
        _redeem(supplierB, 3, 1 ether);
        assertEq(supplierB.balance, 1 ether);
    }

    function test_replay_voucherFromOneTabUselessOnAnother() public {
        TabProof.Voucher memory v = _voucher(supplierA, 1, 1 ether);
        bytes memory sig = _sign(traderKey, v);

        address other = makeAddr("otherTrader");
        vm.deal(other, 10 ether);
        vm.prank(other);
        uint256 otherTab = tp.openTab{value: 5 ether}();

        v.tabId = otherTab;
        vm.expectRevert(TabProof.BadSignature.selector);
        tp.redeem(v, sig);
    }

    function test_replay_voucherFromAnotherContractUseless() public {
        TabProof tp2 = new TabProof(WINDOW);
        vm.prank(trader);
        uint256 id2 = tp2.openTab{value: 1 ether}();
        assertEq(id2, tabId); // same tab id, same trader, different contract

        TabProof.Voucher memory v = _voucher(supplierA, 1, 1 ether);
        bytes memory sig = _sign(traderKey, v); // signed for `tp`
        vm.expectRevert(TabProof.BadSignature.selector);
        tp2.redeem(v, sig);
    }

    // ---------------------------------------------------------- equivocation

    function test_report_slashesTrader() public {
        TabProof.Voucher memory a = _voucher(supplierA, 4, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierA, 4, 2 ether);

        bytes memory sigA = _sign(traderKey, a);
        bytes memory sigB = _sign(traderKey, b);
        vm.prank(reporter);
        tp.reportEquivocation(a, sigA, b, sigB);

        assertEq(uint8(_status()), uint8(TabProof.Status.Slashed));
        assertEq(reporter.balance, 1 ether); // 10% bounty
        assertEq(_bond(), 9 ether); // pool for suppliers
    }

    function test_report_traderGetsNothingBack() public {
        uint256 before_ = trader.balance;
        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierA, 1, 2 ether);
        bytes memory sigA = _sign(traderKey, a);
        bytes memory sigB = _sign(traderKey, b);
        vm.prank(reporter);
        tp.reportEquivocation(a, sigA, b, sigB);

        vm.expectRevert(TabProof.NotOpen.selector);
        vm.prank(trader);
        tp.startClose(tabId);

        vm.warp(block.timestamp + WINDOW + 1);
        tp.burnSlashedPool(tabId);
        assertEq(trader.balance, before_);
        assertEq(BURN.balance, 9 ether);
    }

    function test_report_rugViaSelfEquivocationDoesNotCheatSuppliers() public {
        // Trader pays A honestly, then equivocates on purpose to run with the rest.
        TabProof.Voucher memory honest = _voucher(supplierB, 1, 6 ether);
        bytes memory honestSig = _sign(traderKey, honest);

        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierA, 1, 2 ether);
        vm.prank(trader);
        tp.reportEquivocation(a, _sign(traderKey, a), b, _sign(traderKey, b));

        // Honest supplier B still collects from the pool.
        tp.redeem(honest, honestSig);
        assertEq(supplierB.balance, 6 ether);
    }

    function test_report_equivocatedSupplierCanStillCollectOneVoucher() public {
        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierA, 1, 2 ether);
        bytes memory sigA = _sign(traderKey, a);
        bytes memory sigB = _sign(traderKey, b);
        vm.prank(reporter);
        tp.reportEquivocation(a, sigA, b, sigB);

        tp.redeem(b, sigB);
        assertEq(supplierA.balance, 2 ether);

        // The conflicting twin cannot then be redeemed as well.
        vm.expectRevert(TabProof.AlreadyRedeemed.selector);
        tp.redeem(a, sigA);
        assertEq(supplierA.balance, 2 ether);
    }

    function test_report_secondSlashReverts() public {
        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierA, 1, 2 ether);
        bytes memory sigA = _sign(traderKey, a);
        bytes memory sigB = _sign(traderKey, b);
        tp.reportEquivocation(a, sigA, b, sigB);
        vm.expectRevert(TabProof.TabNotActive.selector);
        tp.reportEquivocation(a, sigA, b, sigB);
    }

    function test_report_identicalVouchersNotEquivocation() public {
        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        bytes memory sig = _sign(traderKey, a);
        vm.expectRevert(TabProof.NotEquivocation.selector);
        tp.reportEquivocation(a, sig, a, sig);
    }

    function test_report_differentNumbersNotEquivocation() public {
        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierA, 2, 2 ether);
        bytes memory sigA = _sign(traderKey, a);
        bytes memory sigB = _sign(traderKey, b);
        vm.expectRevert(TabProof.NotEquivocation.selector);
        tp.reportEquivocation(a, sigA, b, sigB);
    }

    function test_report_differentSuppliersNotEquivocation() public {
        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierB, 1, 1 ether);
        bytes memory sigA = _sign(traderKey, a);
        bytes memory sigB = _sign(traderKey, b);
        vm.expectRevert(TabProof.NotEquivocation.selector);
        tp.reportEquivocation(a, sigA, b, sigB);
    }

    function test_report_forgedSecondVoucherCannotFrameTrader() public {
        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierA, 1, 2 ether);
        bytes memory sigA = _sign(traderKey, a);
        bytes memory forged = _sign(0xBAD, b);
        vm.expectRevert(TabProof.BadSignature.selector);
        tp.reportEquivocation(a, sigA, b, forged);
        assertEq(uint8(_status()), uint8(TabProof.Status.Open));
    }

    function test_autoSlash_redeemWithConflictingNumber() public {
        _redeem(supplierA, 3, 1 ether);

        TabProof.Voucher memory twin = _voucher(supplierA, 3, 4 ether);
        bytes memory sig = _sign(traderKey, twin);
        vm.prank(reporter);
        tp.redeem(twin, sig);

        assertEq(uint8(_status()), uint8(TabProof.Status.Slashed));
        assertEq(supplierA.balance, 1 ether); // twin paid nothing
        assertEq(reporter.balance, 0.9 ether); // 10% of remaining 9
    }

    function test_burnSlashedPool_beforeWindowReverts() public {
        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierA, 1, 2 ether);
        tp.reportEquivocation(a, _sign(traderKey, a), b, _sign(traderKey, b));
        vm.expectRevert(TabProof.ChallengeWindowOpen.selector);
        tp.burnSlashedPool(tabId);
    }

    // ---------------------------------------------------------------- close

    function test_close_refundsUnspentBond() public {
        _redeem(supplierA, 1, 3 ether);

        vm.prank(trader);
        tp.startClose(tabId);

        vm.expectRevert(TabProof.ChallengeWindowOpen.selector);
        tp.finalizeClose(tabId);

        uint256 before_ = trader.balance;
        vm.warp(block.timestamp + WINDOW);
        tp.finalizeClose(tabId);

        assertEq(trader.balance - before_, 7 ether);
        assertEq(uint8(_status()), uint8(TabProof.Status.Closed));
        assertEq(address(tp).balance, 0);
    }

    function test_close_supplierCanRedeemDuringWindow() public {
        TabProof.Voucher memory v = _voucher(supplierA, 1, 4 ether);
        bytes memory sig = _sign(traderKey, v);

        vm.prank(trader);
        tp.startClose(tabId);
        vm.warp(block.timestamp + WINDOW - 1);
        tp.redeem(v, sig);
        assertEq(supplierA.balance, 4 ether);

        vm.warp(block.timestamp + 1);
        uint256 before_ = trader.balance;
        tp.finalizeClose(tabId);
        assertEq(trader.balance - before_, 6 ether);
    }

    function test_close_fraudCaughtDuringWindowBlocksRefund() public {
        vm.prank(trader);
        tp.startClose(tabId);

        TabProof.Voucher memory a = _voucher(supplierA, 1, 1 ether);
        TabProof.Voucher memory b = _voucher(supplierA, 1, 2 ether);
        tp.reportEquivocation(a, _sign(traderKey, a), b, _sign(traderKey, b));

        vm.warp(block.timestamp + WINDOW);
        vm.expectRevert(TabProof.NotClosing.selector);
        tp.finalizeClose(tabId);
    }

    function test_close_redeemAfterClosedReverts() public {
        vm.prank(trader);
        tp.startClose(tabId);
        vm.warp(block.timestamp + WINDOW);
        tp.finalizeClose(tabId);

        TabProof.Voucher memory v = _voucher(supplierA, 1, 1 ether);
        bytes memory sig = _sign(traderKey, v);
        vm.expectRevert(TabProof.TabNotActive.selector);
        tp.redeem(v, sig);
    }

    function test_close_onlyTraderCanStart() public {
        vm.expectRevert(TabProof.NotTrader.selector);
        tp.startClose(tabId);
    }

    function test_topUp() public {
        vm.prank(trader);
        tp.topUp{value: 2 ether}(tabId);
        assertEq(_bond(), BOND + 2 ether);

        vm.expectRevert(TabProof.NotTrader.selector);
        tp.topUp{value: 1 ether}(tabId);
    }

    // ----------------------------------------------------------------- fuzz

    /// Total paid out to suppliers can never exceed the bond, whatever the trader signs.
    function testFuzz_neverPaysMoreThanBond(uint96 totalA, uint96 totalB, uint8 numA, uint8 numB) public {
        numA = uint8(bound(numA, 1, 200));
        numB = uint8(bound(numB, 1, 200));
        totalA = uint96(bound(totalA, 1, type(uint96).max));
        totalB = uint96(bound(totalB, 1, type(uint96).max));

        _redeem(supplierA, numA, totalA);
        _redeem(supplierB, numB, totalB);

        assertLe(supplierA.balance + supplierB.balance, BOND);
        assertEq(supplierA.balance + supplierB.balance + _bond(), BOND);
        assertEq(address(tp).balance, _bond());
    }

    /// A voucher with a number below the last redeemed one never pays.
    function testFuzz_numberMustRise(uint8 first, uint8 second) public {
        first = uint8(bound(first, 2, 255));
        second = uint8(bound(second, 1, first - 1));
        _redeem(supplierA, first, 1 ether);

        TabProof.Voucher memory v = _voucher(supplierA, second, 5 ether);
        bytes memory sig = _sign(traderKey, v);
        vm.expectRevert(TabProof.StaleNumber.selector);
        tp.redeem(v, sig);
    }
}
