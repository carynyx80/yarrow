// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20 {
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

/// @title Yarrow revenue splitter
/// @notice Pays for a marketplace order and splits the payment in the same transaction:
///         90% to the expert who published the agent, 10% to the Yarrow treasury.
/// @dev    The contract never holds funds: both transfers go straight from the payer.
///         It has no owner, no admin functions, no pause and no upgrade path.
///         The token, treasury and fee are fixed at deployment.
contract YarrowRevenueSplitter {
    /// @notice The payment token (USDG on Robinhood Chain).
    IERC20 public immutable token;
    /// @notice Receives the platform fee.
    address public immutable treasury;
    /// @notice Platform fee in basis points (1000 = 10%).
    uint256 public constant FEE_BPS = 1000;

    /// @notice Order ids that have been paid. An order can be paid once.
    mapping(bytes32 => bool) public paid;

    event OrderPaid(bytes32 indexed orderId, address indexed payer, address indexed expert, uint256 amount, uint256 fee);

    error AlreadyPaid();
    error ZeroAddress();
    error ZeroAmount();
    error TransferFailed();

    constructor(IERC20 token_, address treasury_) {
        if (address(token_) == address(0) || treasury_ == address(0)) revert ZeroAddress();
        token = token_;
        treasury = treasury_;
    }

    /// @notice Pay `amount` for `orderId`. The payer must have approved this contract for `amount`.
    /// @param orderId  The order id issued by the Yarrow server.
    /// @param expert   The expert's payout address for this order.
    /// @param amount   The full price in token base units.
    function pay(bytes32 orderId, address expert, uint256 amount) external {
        if (paid[orderId]) revert AlreadyPaid();
        if (expert == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        paid[orderId] = true;
        uint256 fee = (amount * FEE_BPS) / 10_000;
        _pull(msg.sender, expert, amount - fee);
        if (fee != 0) _pull(msg.sender, treasury, fee);
        emit OrderPaid(orderId, msg.sender, expert, amount, fee);
    }

    /// @dev transferFrom that also accepts tokens returning no value, and reverts on false.
    function _pull(address from, address to, uint256 value) private {
        (bool ok, bytes memory ret) = address(token).call(abi.encodeCall(IERC20.transferFrom, (from, to, value)));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }
}
