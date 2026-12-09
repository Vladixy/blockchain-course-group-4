// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IFreelanceMarketplace} from "../interfaces/IFreelanceMarketplace.sol";

/// @notice The two marketplace functions the test helper contracts call.
interface IMarketplaceForTests {
    function withdrawTo(address payable recipient) external;

    function publishReadyProduct(IFreelanceMarketplace.ProductTerms calldata terms) external;
}
