// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IFreelanceMarketplace {
    enum LicenceMode {
        EXCLUSIVE,
        RESALE_PERMITTED
    }

    // NONE = never funded
    enum OrderState {
        NONE,
        FUNDED,
        SUBMITTED,
        DISPUTED,
        SETTLED
    }

    enum Outcome {
        NONE,
        ACCEPTED,
        REVIEW_TIMEOUT,
        NON_DELIVERY_REFUND,
        ARBITRATED,
        ARBITRATION_TIMEOUT
    }

    enum LicenceKind {
        ORDER,
        PRODUCT
    }

    // fixed per deployment
    struct Config {
        bytes32 deploymentId;
        address treasury;
        uint16 feeBps;
        uint16 disputeDepositBps;
        bytes32 exclusiveTemplateHash;
        bytes32 nonExclusiveTemplateHash;
    }

    // field order must match OrderTermsHash, all static
    struct OrderTerms {
        bytes32 deploymentId;
        bytes32 requestId;
        address buyer;
        address seller;
        bytes32 briefHash;
        bytes32 partyDetailsHash;
        LicenceMode licenceMode;
        bytes32 licenceTemplateHash;
        uint256 priceWei;
        uint64 deliveryDuration;
        uint64 reviewDuration;
        uint64 arbitrationDuration;
        uint64 offerCreatedAt;
        uint64 fundingExpiry;
        address arbitrator;
        address treasury;
        uint16 feeBps;
        uint16 disputeDepositBps;
    }

    struct Order {
        address buyer;
        address seller;
        address arbitrator;
        LicenceMode licenceMode;
        OrderState state;
        Outcome outcome;
        bool licenceGranted;
        bool productPublished;
        uint128 priceWei;
        uint128 disputeDepositWei;
        uint128 buyerRefundWei;
        uint64 fundedAt;
        uint64 deliveryDeadline;
        uint64 reviewDuration;
        uint64 arbitrationDuration;
        uint64 reviewDeadline;
        uint64 arbitrationDeadline;
        uint64 settledAt;
        bytes32 contentHash;
        bytes32 manifestHash;
        bytes32 reasonHash;
        bytes32 resolutionHash;
    }

    // unsigned, caller is the creator
    struct ProductTerms {
        bytes32 productId;
        address creator;
        bytes32 contentHash;
        bytes32 previewHash;
        bytes32 manifestHash;
        bytes32 metadataHash;
        bytes32 sourceOrderKey;
        uint256 priceWei;
        bytes32 licenceTemplateHash;
    }

    // only price and active can change
    struct Product {
        address creator;
        bool active;
        uint128 priceWei;
        bytes32 contentHash;
        bytes32 previewHash;
        bytes32 manifestHash;
        bytes32 metadataHash;
        bytes32 sourceOrderKey;
        bytes32 licenceTemplateHash;
    }

    // unfunded key, permanent
    event OrderInvalidated(
        bytes32 indexed orderKey,
        bytes32 requestId,
        address indexed buyer,
        address indexed seller,
        address invalidatedBy
    );

    event OrderFunded(
        bytes32 indexed orderKey,
        bytes32 requestId,
        address indexed buyer,
        address indexed seller,
        address arbitrator,
        LicenceMode licenceMode,
        uint256 priceWei,
        bytes32 briefHash,
        bytes32 partyDetailsHash,
        bytes32 licenceTemplateHash,
        uint64 fundedAt,
        uint64 deliveryDeadline,
        uint64 reviewDuration,
        uint64 arbitrationDuration
    );

    // starts review period
    event DeliverySubmitted(
        bytes32 indexed orderKey,
        bytes32 contentHash,
        bytes32 manifestHash,
        uint64 submittedAt,
        uint64 reviewDeadline
    );

    // starts arbitration period
    event DisputeOpened(
        bytes32 indexed orderKey,
        address indexed buyer,
        address indexed arbitrator,
        bytes32 reasonHash,
        uint256 depositWei,
        uint64 openedAt,
        uint64 arbitrationDeadline
    );

    // depositRecipient zero if no deposit held
    event OrderSettled(
        bytes32 indexed orderKey,
        Outcome outcome,
        uint256 buyerRefundWei,
        uint256 sellerCreditWei,
        uint256 feeWei,
        bool licenceGranted,
        bytes32 resolutionHash,
        address depositRecipient,
        uint256 depositWei,
        uint64 settledAt
    );

    event LicenceGranted(
        bytes32 indexed resourceKey,
        address indexed licensee,
        LicenceKind kind,
        bytes32 licenceTemplateHash,
        uint64 grantedAt
    );

    event ProductPublished(
        bytes32 indexed productKey,
        bytes32 productId,
        address indexed creator,
        bytes32 indexed sourceOrderKey,
        bytes32 contentHash,
        bytes32 previewHash,
        bytes32 manifestHash,
        bytes32 metadataHash,
        bytes32 licenceTemplateHash,
        uint256 priceWei
    );

    event ProductPriceChanged(bytes32 indexed productKey, uint256 oldPriceWei, uint256 newPriceWei);

    event ProductActiveChanged(bytes32 indexed productKey, bool active);

    event ProductPurchased(
        bytes32 indexed productKey,
        address indexed purchaser,
        uint256 priceWei,
        uint256 sellerCreditWei,
        uint256 feeWei,
        uint64 purchasedAt
    );

    // whole credit at once
    event Withdrawal(address indexed account, address indexed recipient, uint256 amountWei);

    error ZeroAddress();
    error ZeroHash();
    error InvalidConfig();
    error InvalidArbitratorList();
    error DeploymentMismatch();
    error TermsConfigMismatch();
    error ArbitratorNotApproved();
    error LicenceTemplateMismatch();
    error DurationOutOfRange();
    error InvalidPrice();
    error InvalidParties();
    error ReservedAccount();
    error OfferNotYetValid();
    error OfferExpired();
    error InvalidFundingWindow();
    error OrderIsInvalidated();
    error OrderAlreadyFunded();
    error WrongValue(uint256 expected, uint256 actual);
    error InvalidBuyerSignature();
    error InvalidSellerSignature();
    error NotBuyer();
    error NotSeller();
    error NotOrderParty();
    error NotArbitrator();
    error NotCreator();
    error WrongOrderState(OrderState expected, OrderState actual);
    error DeadlinePassed();
    error DeadlineNotPassed();
    error InvalidAllocation();
    error NothingToWithdraw();
    error TransferFailed();
    error ProductAlreadyExists();
    error ProductNotFound();
    error ProductInactive();
    error PriceMismatch(uint256 expected, uint256 actual);
    error SelfPurchase();
    error AlreadyLicensed();
    error SourceOrderNotAllowed();
    error SourceNotEligible();
    error SourceAlreadyPublished();
    error SourceHashMismatch();
}
