// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IFreelanceMarketplace} from "../interfaces/IFreelanceMarketplace.sol";
import {IMarketplaceForTests} from "./IMarketplaceForTests.sol";

/// @notice Test helper: owns credit but rejects every ETH transfer.
contract RejectingReceiver {
    IMarketplaceForTests public immutable marketplace;

    error EthNotAccepted();

    constructor(IMarketplaceForTests marketplace_) {
        marketplace = marketplace_;
    }

    function publish(IFreelanceMarketplace.ProductTerms calldata terms) external {
        marketplace.publishReadyProduct(terms);
    }

    function withdrawToSelf() external {
        marketplace.withdrawTo(payable(address(this)));
    }

    function withdrawTo(address payable recipient) external {
        marketplace.withdrawTo(recipient);
    }

    receive() external payable {
        revert EthNotAccepted();
    }
}
