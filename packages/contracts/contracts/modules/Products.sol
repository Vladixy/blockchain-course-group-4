// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {OrderEscrow} from "./OrderEscrow.sol";
import {Fees} from "../libraries/Fees.sol";

abstract contract Products is OrderEscrow {
    mapping(bytes32 productKey => Product product) internal _products;
    mapping(bytes32 productKey => mapping(address wallet => bool licensed))
        private _productLicences;

    function computeProductKey(address creator, bytes32 productId) public view returns (bytes32) {
        return keccak256(abi.encode(deploymentId, creator, productId));
    }

    // zero creator = not found
    function getProduct(bytes32 productKey) external view returns (Product memory) {
        return _products[productKey];
    }

    function hasProductLicence(bytes32 productKey, address wallet) external view returns (bool) {
        return _productLicences[productKey][wallet];
    }

    function publishReadyProduct(ProductTerms calldata terms) external {
        if (terms.sourceOrderKey != bytes32(0)) revert SourceOrderNotAllowed();
        _publish(terms);
    }

    // once per source order
    function publishCommissionProduct(bytes32 orderKey, ProductTerms calldata terms) external {
        Order storage order = _orders[orderKey];
        if (order.seller != msg.sender) revert NotSeller();
        if (
            order.state != OrderState.SETTLED ||
            order.licenceMode != LicenceMode.RESALE_PERMITTED ||
            !order.licenceGranted
        ) revert SourceNotEligible();
        if (order.productPublished) revert SourceAlreadyPublished();
        if (
            terms.sourceOrderKey != orderKey ||
            terms.contentHash != order.contentHash ||
            terms.manifestHash != order.manifestHash
        ) revert SourceHashMismatch();

        order.productPublished = true;
        _publish(terms);
    }

    // future purchases only
    function setProductPrice(bytes32 productKey, uint256 newPriceWei) external {
        Product storage product = _creatorProduct(productKey);
        if (newPriceWei == 0 || newPriceWei > type(uint128).max) revert InvalidPrice();
        uint256 oldPriceWei = product.priceWei;
        product.priceWei = uint128(newPriceWei);
        emit ProductPriceChanged(productKey, oldPriceWei, newPriceWei);
    }

    // existing licences unaffected
    function setProductActive(bytes32 productKey, bool active) external {
        Product storage product = _creatorProduct(productKey);
        product.active = active;
        emit ProductActiveChanged(productKey, active);
    }

    // expectedPriceWei guards against price changes
    function buyProduct(bytes32 productKey, uint256 expectedPriceWei) external payable {
        Product storage product = _products[productKey];
        if (product.creator == address(0)) revert ProductNotFound();
        if (!product.active) revert ProductInactive();
        uint256 price = product.priceWei;
        if (expectedPriceWei != price) revert PriceMismatch(price, expectedPriceWei);
        if (msg.value != price) revert WrongValue(price, msg.value);
        if (msg.sender == product.creator) revert SelfPurchase();
        if (isReserved(msg.sender)) revert ReservedAccount();
        if (_productLicences[productKey][msg.sender]) revert AlreadyLicensed();

        uint256 fee = Fees.portion(price, feeBps);
        uint64 nowTime = uint64(block.timestamp);
        _productLicences[productKey][msg.sender] = true;
        _credit(product.creator, price - fee);
        _credit(treasury, fee);

        emit ProductPurchased(productKey, msg.sender, price, price - fee, fee, nowTime);
        emit LicenceGranted(
            productKey,
            msg.sender,
            LicenceKind.PRODUCT,
            product.licenceTemplateHash,
            nowTime
        );
    }

    function _creatorProduct(bytes32 productKey) private view returns (Product storage product) {
        product = _products[productKey];
        if (product.creator == address(0)) revert ProductNotFound();
        if (product.creator != msg.sender) revert NotCreator();
    }

    function _publish(ProductTerms calldata terms) private {
        if (terms.creator != msg.sender) revert NotCreator();
        if (isReserved(msg.sender)) revert ReservedAccount();
        if (
            terms.productId == bytes32(0) ||
            terms.contentHash == bytes32(0) ||
            terms.manifestHash == bytes32(0) ||
            terms.metadataHash == bytes32(0)
        ) revert ZeroHash();
        if (terms.licenceTemplateHash != nonExclusiveTemplateHash) revert LicenceTemplateMismatch();
        if (terms.priceWei == 0 || terms.priceWei > type(uint128).max) revert InvalidPrice();

        bytes32 productKey = computeProductKey(terms.creator, terms.productId);
        if (_products[productKey].creator != address(0)) revert ProductAlreadyExists();

        _products[productKey] = Product({
            creator: terms.creator,
            active: true,
            priceWei: uint128(terms.priceWei),
            contentHash: terms.contentHash,
            previewHash: terms.previewHash,
            manifestHash: terms.manifestHash,
            metadataHash: terms.metadataHash,
            sourceOrderKey: terms.sourceOrderKey,
            licenceTemplateHash: terms.licenceTemplateHash
        });

        emit ProductPublished(
            productKey,
            terms.productId,
            terms.creator,
            terms.sourceOrderKey,
            terms.contentHash,
            terms.previewHash,
            terms.manifestHash,
            terms.metadataHash,
            terms.licenceTemplateHash,
            terms.priceWei
        );
    }
}
