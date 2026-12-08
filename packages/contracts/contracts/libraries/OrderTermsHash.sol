// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IFreelanceMarketplace} from "../interfaces/IFreelanceMarketplace.sol";

library OrderTermsHash {
    bytes32 internal constant TYPEHASH = keccak256(
        "OrderTerms(bytes32 deploymentId,bytes32 requestId,address buyer,address seller,bytes32 briefHash,bytes32 partyDetailsHash,uint8 licenceMode,bytes32 licenceTemplateHash,uint256 priceWei,uint64 deliveryDuration,uint64 reviewDuration,uint64 arbitrationDuration,uint64 offerCreatedAt,uint64 fundingExpiry,address arbitrator,address treasury,uint16 feeBps,uint16 disputeDepositBps)"
    );

    // all fields static, so abi.encode equals EIP-712 encodeData
    function structHash(
        IFreelanceMarketplace.OrderTerms calldata terms
    ) internal pure returns (bytes32) {
        return keccak256(abi.encode(TYPEHASH, terms));
    }
}
