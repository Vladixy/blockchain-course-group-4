// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {MarketplaceConfig} from "./modules/MarketplaceConfig.sol";
import {Disputes} from "./modules/Disputes.sol";
import {Products} from "./modules/Products.sol";

// no owner, not upgradeable; forced ETH is unrecoverable
contract FreelanceMarketplace is Disputes, Products {
    string private constant EIP712_NAME = "FreelanceMarketplace";
    string private constant EIP712_VERSION = "1";

    // 1-10 distinct arbitrators, fixed per deployment
    constructor(
        Config memory config,
        address[] memory arbitrators
    ) MarketplaceConfig(config, arbitrators) EIP712(EIP712_NAME, EIP712_VERSION) {}
}
