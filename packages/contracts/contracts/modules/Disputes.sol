// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {OrderEscrow} from "./OrderEscrow.sol";
import {Fees} from "../libraries/Fees.sol";

abstract contract Disputes is OrderEscrow {
    function disputeDepositFor(bytes32 orderKey) public view returns (uint256) {
        return Fees.portion(_orders[orderKey].priceWei, disputeDepositBps);
    }

    // deposit held apart from escrow price
    function openDispute(bytes32 orderKey, bytes32 reasonHash) external payable {
        Order storage order = _orders[orderKey];
        _requireState(order, OrderState.SUBMITTED);
        if (msg.sender != order.buyer) revert NotBuyer();
        if (block.timestamp > order.reviewDeadline) revert DeadlinePassed();
        if (reasonHash == bytes32(0)) revert ZeroHash();
        uint256 deposit = disputeDepositFor(orderKey);
        if (msg.value != deposit) revert WrongValue(deposit, msg.value);

        uint64 nowTime = uint64(block.timestamp);
        order.state = OrderState.DISPUTED;
        order.reasonHash = reasonHash;
        // safe, fraction of a uint128 price
        order.disputeDepositWei = uint128(deposit);
        order.arbitrationDeadline = nowTime + order.arbitrationDuration;
        totalDepositsHeld += deposit;

        emit DisputeOpened(
            orderKey,
            order.buyer,
            order.arbitrator,
            reasonHash,
            deposit,
            nowTime,
            order.arbitrationDeadline
        );
    }

    // whole deposit goes to the arbitrator
    function resolveDispute(
        bytes32 orderKey,
        uint256 buyerRefundWei,
        bool grantLicence,
        bytes32 resolutionHash
    ) external {
        Order storage order = _orders[orderKey];
        _requireState(order, OrderState.DISPUTED);
        if (msg.sender != order.arbitrator) revert NotArbitrator();
        if (block.timestamp > order.arbitrationDeadline) revert DeadlinePassed();
        if (resolutionHash == bytes32(0)) revert ZeroHash();
        if (buyerRefundWei > order.priceWei) revert InvalidAllocation();
        if (grantLicence && buyerRefundWei == order.priceWei) revert InvalidAllocation();

        _settle(
            orderKey,
            order,
            Outcome.ARBITRATED,
            buyerRefundWei,
            grantLicence,
            resolutionHash,
            order.arbitrator
        );
    }

    // anyone may call; deposit back to buyer
    function claimArbitrationTimeout(bytes32 orderKey) external {
        Order storage order = _orders[orderKey];
        _requireState(order, OrderState.DISPUTED);
        if (block.timestamp <= order.arbitrationDeadline) revert DeadlineNotPassed();
        _settle(
            orderKey,
            order,
            Outcome.ARBITRATION_TIMEOUT,
            order.priceWei,
            false,
            bytes32(0),
            order.buyer
        );
    }
}
