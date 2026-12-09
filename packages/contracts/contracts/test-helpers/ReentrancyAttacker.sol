// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IFreelanceMarketplace} from "../interfaces/IFreelanceMarketplace.sol";
import {IMarketplaceForTests} from "./IMarketplaceForTests.sol";

/// @notice Test helper: earns credit as a product creator, then tries to withdraw twice
///         by re-entering from its receive function.
contract ReentrancyAttacker {
    IMarketplaceForTests public immutable marketplace;
    bool public reentered;
    bool public reentryFailed;

    constructor(IMarketplaceForTests marketplace_) {
        marketplace = marketplace_;
    }

    function publish(IFreelanceMarketplace.ProductTerms calldata terms) external {
        marketplace.publishReadyProduct(terms);
    }

    function attack() external {
        marketplace.withdrawTo(payable(address(this)));
    }

    // The attack itself is the point of this receive function, so it cannot be simple.
    // solhint-disable-next-line no-complex-fallback
    receive() external payable {
        if (reentered) return;
        reentered = true;
        // A second withdrawal succeeding would be the bug; the test reads reentryFailed.
        // solhint-disable-next-line no-empty-blocks
        try marketplace.withdrawTo(payable(address(this))) {} catch {
            reentryFailed = true;
        }
    }
}
