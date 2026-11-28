// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title TabProof
/// @notice Bonded payment tabs. A trader locks a bond once, then pays suppliers by
///         signing numbered vouchers off-chain (free). Suppliers redeem vouchers on-chain
///         and are paid from the bond. A trader who signs two different vouchers with the
///         same number for the same supplier loses the bond: a bounty goes to whoever proves
///         it, the rest becomes a compensation pool that suppliers can still redeem against
///         during a window, and whatever is left is then burned. The trader gets nothing back
///         (bar a self-reported bounty), so equivocating on purpose is never a way to dodge
///         paying suppliers.
/// @dev    Prototype for Avalanche Fuji testnet. Not audited, not for real funds.
///
///         Voucher model:
///         - Numbers and running totals are scoped per (tab, supplier) "lane". A single
///           tab-wide number would let supplier B's redemption invalidate supplier A's
///           older-but-honest voucher.
///         - `cumulativeAmount` is the running total owed to that supplier, so redeeming
///           pays only the delta over what was already paid. Replays can never double-pay.
contract TabProof is EIP712, ReentrancyGuard {
    // ---------------------------------------------------------------- types

    struct Voucher {
        uint256 tabId;
        address supplier;
        uint256 number; // strictly increasing per (tab, supplier), starts at 1
        uint256 cumulativeAmount; // running total owed to `supplier` on this tab (wei)
    }

    enum Status {
        None,
        Open,
        Closing,
        Closed,
        Slashed
    }

    struct Tab {
        address trader;
        Status status;
        uint64 closeAt; // when finalizeClose becomes callable (Closing only)
        uint256 bond; // bond still held by the contract for this tab
    }

    struct Lane {
        uint256 lastNumber;
        uint256 paid; // total already paid to the supplier on this tab
        bytes32 lastDigest; // digest of the last redeemed voucher (for auto-detection)
    }

    // ------------------------------------------------------------ constants

    bytes32 public constant VOUCHER_TYPEHASH =
        keccak256("Voucher(uint256 tabId,address supplier,uint256 number,uint256 cumulativeAmount)");

    /// @notice Share of a slashed bond paid to whoever proves the fraud.
    uint256 public constant REPORTER_SHARE_BPS = 1_000;
    address public constant BURN_ADDRESS = 0x000000000000000000000000000000000000dEaD;

    /// @notice Seconds suppliers get to redeem after a trader starts closing.
    uint64 public immutable challengeWindow;

    // -------------------------------------------------------------- storage

    uint256 public nextTabId = 1;
    mapping(uint256 tabId => Tab) public tabs;
    mapping(uint256 tabId => mapping(address supplier => Lane)) public lanes;

    // --------------------------------------------------------------- events

    event TabOpened(uint256 indexed tabId, address indexed trader, uint256 bond);
    event BondToppedUp(uint256 indexed tabId, uint256 amount, uint256 newBond);
    event VoucherRedeemed(
        uint256 indexed tabId, address indexed supplier, uint256 number, uint256 amountPaid, uint256 totalPaid
    );
    event CloseStarted(uint256 indexed tabId, uint64 closeAt);
    event TabClosed(uint256 indexed tabId, uint256 refunded);
    event SlashedPoolBurned(uint256 indexed tabId, uint256 amount);
    event TraderSlashed(
        uint256 indexed tabId, address indexed supplier, uint256 number, address indexed reporter, uint256 slashed
    );

    // --------------------------------------------------------------- errors

    error NoBond();
    error UnknownTab();
    error NotTrader();
    error TabNotActive();
    error NotOpen();
    error NotClosing();
    error NotSlashed();
    error ChallengeWindowOpen();
    error BadSignature();
    error StaleNumber();
    error AlreadyRedeemed();
    error NothingToPay();
    error NotEquivocation();
    error TransferFailed();

    constructor(uint64 challengeWindow_) EIP712("TabProof", "1") {
        challengeWindow = challengeWindow_;
    }

    // ------------------------------------------------------------- trader

    /// @notice Open a tab by locking `msg.value` as the bond. The caller becomes the trader
    ///         whose signatures authorise payouts.
    function openTab() external payable returns (uint256 tabId) {
        if (msg.value == 0) revert NoBond();
        tabId = nextTabId++;
        tabs[tabId] = Tab({trader: msg.sender, status: Status.Open, closeAt: 0, bond: msg.value});
        emit TabOpened(tabId, msg.sender, msg.value);
    }

    /// @notice Add more bond to an open tab.
    function topUp(uint256 tabId) external payable {
        Tab storage tab = tabs[tabId];
        if (tab.trader != msg.sender) revert NotTrader();
        if (tab.status != Status.Open) revert NotOpen();
        tab.bond += msg.value;
        emit BondToppedUp(tabId, msg.value, tab.bond);
    }

    /// @notice Begin closing. The tab stops accepting top-ups, but suppliers can still
    ///         redeem and anyone can still report fraud until `finalizeClose`.
    function startClose(uint256 tabId) external {
        Tab storage tab = tabs[tabId];
        if (tab.trader != msg.sender) revert NotTrader();
        if (tab.status != Status.Open) revert NotOpen();
        tab.status = Status.Closing;
        tab.closeAt = uint64(block.timestamp) + challengeWindow;
        emit CloseStarted(tabId, tab.closeAt);
    }

    /// @notice After the challenge window, refund the unspent bond to the trader.
    function finalizeClose(uint256 tabId) external nonReentrant {
        Tab storage tab = tabs[tabId];
        if (tab.trader == address(0)) revert UnknownTab();
        if (tab.status != Status.Closing) revert NotClosing();
        if (block.timestamp < tab.closeAt) revert ChallengeWindowOpen();

        uint256 refund = tab.bond;
        tab.bond = 0;
        tab.status = Status.Closed;
        _send(tab.trader, refund);
        emit TabClosed(tabId, refund);
    }

    // ----------------------------------------------------------- supplier

    /// @notice Redeem a voucher. Pays `cumulativeAmount - alreadyPaid` to the voucher's
    ///         supplier (capped at the remaining bond), regardless of who submits it.
    /// @dev    If the voucher reuses the last redeemed number with different contents, the
    ///         trader provably equivocated, so the tab is slashed instead of paid.
    function redeem(Voucher calldata v, bytes calldata sig) external nonReentrant {
        Tab storage tab = _redeemableTab(v.tabId);
        bytes32 digest = _digest(v);
        if (!_signedByTrader(tab, digest, sig)) revert BadSignature();

        Lane storage lane = lanes[v.tabId][v.supplier];

        if (v.number == 0 || v.number < lane.lastNumber) revert StaleNumber();
        if (v.number == lane.lastNumber) {
            // Already slashed, or the very same voucher again: nothing more to learn.
            if (tab.status == Status.Slashed || digest == lane.lastDigest) revert AlreadyRedeemed();
            // Same number, different voucher, both signed by the trader: caught.
            _slash(v.tabId, tab, v.supplier, v.number);
            return;
        }
        if (v.cumulativeAmount <= lane.paid) revert NothingToPay();

        uint256 owed = v.cumulativeAmount - lane.paid;
        uint256 pay = owed > tab.bond ? tab.bond : owed;

        lane.lastNumber = v.number;
        lane.lastDigest = digest;
        lane.paid += pay;
        tab.bond -= pay;

        _send(v.supplier, pay);
        emit VoucherRedeemed(v.tabId, v.supplier, v.number, pay, lane.paid);
    }

    // ------------------------------------------------------------ slashing

    /// @notice Prove a trader signed two different vouchers with the same number for the
    ///         same supplier. Anyone can call this. The trader's remaining bond is slashed:
    ///         half to the caller, half burned.
    function reportEquivocation(Voucher calldata a, bytes calldata sigA, Voucher calldata b, bytes calldata sigB)
        external
        nonReentrant
    {
        if (a.tabId != b.tabId || a.supplier != b.supplier || a.number != b.number) revert NotEquivocation();
        bytes32 digestA = _digest(a);
        bytes32 digestB = _digest(b);
        if (digestA == digestB) revert NotEquivocation();

        Tab storage tab = _activeTab(a.tabId); // already-slashed tabs cannot be slashed twice
        if (!_signedByTrader(tab, digestA, sigA) || !_signedByTrader(tab, digestB, sigB)) revert BadSignature();

        _slash(a.tabId, tab, a.supplier, a.number);
    }

    // --------------------------------------------------------------- views

    function voucherDigest(Voucher calldata v) external view returns (bytes32) {
        return _digest(v);
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    // ------------------------------------------------------------ internal

    function _digest(Voucher calldata v) internal view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(VOUCHER_TYPEHASH, v.tabId, v.supplier, v.number, v.cumulativeAmount)));
    }

    /// @dev tryRecover rejects malleable signatures; a bad signature returns false instead
    ///      of reverting so callers can pick their own error.
    function _signedByTrader(Tab storage tab, bytes32 digest, bytes calldata sig) internal view returns (bool) {
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(digest, sig);
        return err == ECDSA.RecoverError.NoError && signer == tab.trader;
    }

    function _activeTab(uint256 tabId) internal view returns (Tab storage tab) {
        tab = tabs[tabId];
        if (tab.trader == address(0)) revert UnknownTab();
        if (tab.status != Status.Open && tab.status != Status.Closing) revert TabNotActive();
    }

    /// @dev A tab where suppliers may still redeem: open, closing, or slashed (compensation pool).
    function _redeemableTab(uint256 tabId) internal view returns (Tab storage tab) {
        tab = tabs[tabId];
        if (tab.trader == address(0)) revert UnknownTab();
        if (tab.status == Status.Closed) revert TabNotActive();
    }

    function _slash(uint256 tabId, Tab storage tab, address supplier, uint256 number) internal {
        uint256 amount = tab.bond;
        uint256 reward = (amount * REPORTER_SHARE_BPS) / 10_000;

        tab.status = Status.Slashed;
        tab.closeAt = uint64(block.timestamp) + challengeWindow; // pool stays claimable until then
        tab.bond = amount - reward;

        _send(msg.sender, reward);
        emit TraderSlashed(tabId, supplier, number, msg.sender, amount);
    }

    /// @notice After the pool window, burn whatever suppliers did not claim from a slashed tab.
    function burnSlashedPool(uint256 tabId) external nonReentrant {
        Tab storage tab = tabs[tabId];
        if (tab.status != Status.Slashed) revert NotSlashed();
        if (block.timestamp < tab.closeAt) revert ChallengeWindowOpen();
        uint256 amount = tab.bond;
        tab.bond = 0;
        tab.status = Status.Closed;
        _send(BURN_ADDRESS, amount);
        emit SlashedPoolBurned(tabId, amount);
    }

    function _send(address to, uint256 amount) internal {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
