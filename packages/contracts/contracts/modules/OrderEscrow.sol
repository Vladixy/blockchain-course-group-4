// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Withdrawals} from "./Withdrawals.sol";
import {OrderTermsHash} from "../libraries/OrderTermsHash.sol";
import {Fees} from "../libraries/Fees.sol";

abstract contract OrderEscrow is Withdrawals, EIP712 {
    uint64 public constant MIN_DURATION = 5 minutes;
    uint64 public constant MAX_DELIVERY_DURATION = 30 days;
    uint64 public constant MAX_REVIEW_DURATION = 7 days;
    uint64 public constant MAX_ARBITRATION_DURATION = 7 days;
    uint64 public constant MAX_FUNDING_WINDOW = 7 days;

    mapping(bytes32 orderKey => Order order) internal _orders;

    mapping(bytes32 orderKey => bool invalidated) public isInvalidated;

    // prices of funded, unsettled orders
    uint256 public totalEscrowLocked;
    uint256 public totalDepositsHeld;

    function computeOrderKey(
        address buyer,
        address seller,
        bytes32 requestId
    ) public view returns (bytes32) {
        return keccak256(abi.encode(deploymentId, buyer, seller, requestId));
    }

    // what both parties sign
    function orderTermsDigest(OrderTerms calldata terms) public view returns (bytes32) {
        return _hashTypedDataV4(OrderTermsHash.structHash(terms));
    }

    function getOrder(bytes32 orderKey) external view returns (Order memory) {
        return _orders[orderKey];
    }

    function hasOrderLicence(bytes32 orderKey, address wallet) external view returns (bool) {
        Order storage order = _orders[orderKey];
        return order.licenceGranted && order.buyer == wallet;
    }

    // idempotent; key recomputed so only parties reach it
    function invalidateOrder(bytes32 requestId, address buyer, address seller) external {
        if (msg.sender != buyer && msg.sender != seller) revert NotOrderParty();
        bytes32 orderKey = computeOrderKey(buyer, seller, requestId);
        if (_orders[orderKey].state != OrderState.NONE) revert OrderAlreadyFunded();
        if (isInvalidated[orderKey]) return;

        isInvalidated[orderKey] = true;
        emit OrderInvalidated(orderKey, requestId, buyer, seller, msg.sender);
    }

    function fundOrder(
        OrderTerms calldata terms,
        bytes calldata buyerSignature,
        bytes calldata sellerSignature
    ) external payable {
        if (msg.sender != terms.buyer) revert NotBuyer();
        _validateTerms(terms);

        bytes32 orderKey = computeOrderKey(terms.buyer, terms.seller, terms.requestId);
        if (isInvalidated[orderKey]) revert OrderIsInvalidated();
        Order storage order = _orders[orderKey];
        if (order.state != OrderState.NONE) revert OrderAlreadyFunded();
        if (msg.value != terms.priceWei) revert WrongValue(terms.priceWei, msg.value);

        bytes32 digest = orderTermsDigest(terms);
        if (!_isSignedBy(digest, buyerSignature, terms.buyer)) revert InvalidBuyerSignature();
        if (!_isSignedBy(digest, sellerSignature, terms.seller)) revert InvalidSellerSignature();

        uint64 nowTime = uint64(block.timestamp);
        order.buyer = terms.buyer;
        order.seller = terms.seller;
        order.arbitrator = terms.arbitrator;
        order.licenceMode = terms.licenceMode;
        order.state = OrderState.FUNDED;
        // bounded to uint128 by _validateTerms
        order.priceWei = uint128(terms.priceWei);
        order.fundedAt = nowTime;
        order.deliveryDeadline = nowTime + terms.deliveryDuration;
        order.reviewDuration = terms.reviewDuration;
        order.arbitrationDuration = terms.arbitrationDuration;
        totalEscrowLocked += terms.priceWei;

        emit OrderFunded(
            orderKey,
            terms.requestId,
            terms.buyer,
            terms.seller,
            terms.arbitrator,
            terms.licenceMode,
            terms.priceWei,
            terms.briefHash,
            terms.partyDetailsHash,
            terms.licenceTemplateHash,
            nowTime,
            order.deliveryDeadline,
            terms.reviewDuration,
            terms.arbitrationDuration
        );
    }

    // contentHash sha-256, manifestHash keccak256; unverified
    function submitDelivery(bytes32 orderKey, bytes32 contentHash, bytes32 manifestHash) external {
        Order storage order = _orders[orderKey];
        _requireState(order, OrderState.FUNDED);
        if (msg.sender != order.seller) revert NotSeller();
        if (block.timestamp > order.deliveryDeadline) revert DeadlinePassed();
        if (contentHash == bytes32(0) || manifestHash == bytes32(0)) revert ZeroHash();

        uint64 nowTime = uint64(block.timestamp);
        order.state = OrderState.SUBMITTED;
        order.contentHash = contentHash;
        order.manifestHash = manifestHash;
        order.reviewDeadline = nowTime + order.reviewDuration;

        emit DeliverySubmitted(orderKey, contentHash, manifestHash, nowTime, order.reviewDeadline);
    }

    // anyone may call
    function claimNonDelivery(bytes32 orderKey) external {
        Order storage order = _orders[orderKey];
        _requireState(order, OrderState.FUNDED);
        if (block.timestamp <= order.deliveryDeadline) revert DeadlineNotPassed();
        _settle(
            orderKey,
            order,
            Outcome.NON_DELIVERY_REFUND,
            order.priceWei,
            false,
            bytes32(0),
            address(0)
        );
    }

    function acceptDelivery(bytes32 orderKey) external {
        Order storage order = _orders[orderKey];
        _requireState(order, OrderState.SUBMITTED);
        if (msg.sender != order.buyer) revert NotBuyer();
        if (block.timestamp > order.reviewDeadline) revert DeadlinePassed();
        _settle(orderKey, order, Outcome.ACCEPTED, 0, true, bytes32(0), address(0));
    }

    // anyone may call
    function settleAfterReview(bytes32 orderKey) external {
        Order storage order = _orders[orderKey];
        _requireState(order, OrderState.SUBMITTED);
        if (block.timestamp <= order.reviewDeadline) revert DeadlineNotPassed();
        _settle(orderKey, order, Outcome.REVIEW_TIMEOUT, 0, true, bytes32(0), address(0));
    }

    // only settlement path; state set before credits
    // depositRecipient nonzero iff DISPUTED
    function _settle(
        bytes32 orderKey,
        Order storage order,
        Outcome outcome,
        uint256 buyerRefundWei,
        bool grantLicence,
        bytes32 resolutionHash,
        address depositRecipient
    ) internal {
        uint256 price = order.priceWei;
        uint256 gross = price - buyerRefundWei;
        uint256 fee = Fees.portion(gross, feeBps);
        uint256 deposit = depositRecipient == address(0) ? 0 : order.disputeDepositWei;
        uint64 nowTime = uint64(block.timestamp);

        order.state = OrderState.SETTLED;
        order.outcome = outcome;
        // <= price, fits uint128
        order.buyerRefundWei = uint128(buyerRefundWei);
        order.licenceGranted = grantLicence;
        order.resolutionHash = resolutionHash;
        order.settledAt = nowTime;

        totalEscrowLocked -= price;
        _credit(order.buyer, buyerRefundWei);
        _credit(order.seller, gross - fee);
        _credit(treasury, fee);
        if (depositRecipient != address(0)) {
            totalDepositsHeld -= deposit;
            _credit(depositRecipient, deposit);
        }

        emit OrderSettled(
            orderKey,
            outcome,
            buyerRefundWei,
            gross - fee,
            fee,
            grantLicence,
            resolutionHash,
            depositRecipient,
            deposit,
            nowTime
        );
        if (grantLicence) _emitOrderLicence(orderKey, order, nowTime);
    }

    function _emitOrderLicence(bytes32 orderKey, Order storage order, uint64 nowTime) private {
        emit LicenceGranted(
            orderKey,
            order.buyer,
            LicenceKind.ORDER,
            _templateFor(order.licenceMode),
            nowTime
        );
    }

    function _requireState(Order storage order, OrderState expected) internal view {
        if (order.state != expected) revert WrongOrderState(expected, order.state);
    }

    function _isSignedBy(
        bytes32 digest,
        bytes calldata signature,
        address expected
    ) private pure returns (bool) {
        (address recovered, ECDSA.RecoverError error, ) = ECDSA.tryRecover(digest, signature);
        return error == ECDSA.RecoverError.NoError && recovered == expected;
    }

    function _validateTerms(OrderTerms calldata terms) private view {
        if (terms.deploymentId != deploymentId) revert DeploymentMismatch();
        if (
            terms.treasury != treasury ||
            terms.feeBps != feeBps ||
            terms.disputeDepositBps != disputeDepositBps
        ) revert TermsConfigMismatch();
        if (!isApprovedArbitrator[terms.arbitrator]) revert ArbitratorNotApproved();
        if (terms.licenceTemplateHash != _templateFor(terms.licenceMode)) {
            revert LicenceTemplateMismatch();
        }
        if (
            terms.deliveryDuration < MIN_DURATION ||
            terms.deliveryDuration > MAX_DELIVERY_DURATION ||
            terms.reviewDuration < MIN_DURATION ||
            terms.reviewDuration > MAX_REVIEW_DURATION ||
            terms.arbitrationDuration < MIN_DURATION ||
            terms.arbitrationDuration > MAX_ARBITRATION_DURATION
        ) revert DurationOutOfRange();
        if (
            terms.requestId == bytes32(0) ||
            terms.briefHash == bytes32(0) ||
            terms.partyDetailsHash == bytes32(0)
        ) revert ZeroHash();
        if (terms.priceWei == 0 || terms.priceWei > type(uint128).max) revert InvalidPrice();
        if (terms.buyer == address(0) || terms.seller == address(0) || terms.buyer == terms.seller)
            revert InvalidParties();
        if (isReserved(terms.buyer) || isReserved(terms.seller)) revert ReservedAccount();
        if (
            terms.fundingExpiry <= terms.offerCreatedAt ||
            terms.fundingExpiry > terms.offerCreatedAt + MAX_FUNDING_WINDOW
        ) revert InvalidFundingWindow();
        if (block.timestamp < terms.offerCreatedAt) revert OfferNotYetValid();
        if (block.timestamp > terms.fundingExpiry) revert OfferExpired();
    }
}
