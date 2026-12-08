// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IFreelanceMarketplace} from "../interfaces/IFreelanceMarketplace.sol";
import {Fees} from "../libraries/Fees.sol";

abstract contract MarketplaceConfig is IFreelanceMarketplace {
    uint256 public constant MAX_ARBITRATORS = 10;

    // random, every signed offer must carry it
    bytes32 public immutable deploymentId;
    // credited with the platform fee
    address public immutable treasury;
    // bps of seller's gross allocation
    uint16 public immutable feeBps;
    // bps of order price
    uint16 public immutable disputeDepositBps;
    bytes32 public immutable exclusiveTemplateHash;
    bytes32 public immutable nonExclusiveTemplateHash;

    // set once in constructor
    mapping(address account => bool approved) public isApprovedArbitrator;
    address[] private _arbitrators;

    constructor(Config memory config, address[] memory arbitrators) {
        if (config.deploymentId == bytes32(0)) revert ZeroHash();
        if (config.treasury == address(0)) revert ZeroAddress();
        if (
            config.feeBps >= Fees.BPS_DENOMINATOR ||
            config.disputeDepositBps >= Fees.BPS_DENOMINATOR ||
            config.exclusiveTemplateHash == bytes32(0) ||
            config.nonExclusiveTemplateHash == bytes32(0) ||
            config.exclusiveTemplateHash == config.nonExclusiveTemplateHash
        ) revert InvalidConfig();
        if (arbitrators.length == 0 || arbitrators.length > MAX_ARBITRATORS) {
            revert InvalidArbitratorList();
        }

        deploymentId = config.deploymentId;
        treasury = config.treasury;
        feeBps = config.feeBps;
        disputeDepositBps = config.disputeDepositBps;
        exclusiveTemplateHash = config.exclusiveTemplateHash;
        nonExclusiveTemplateHash = config.nonExclusiveTemplateHash;

        for (uint256 i = 0; i < arbitrators.length; ++i) {
            address arbitrator = arbitrators[i];
            if (arbitrator == address(0)) revert ZeroAddress();
            if (isApprovedArbitrator[arbitrator]) revert InvalidArbitratorList();
            isApprovedArbitrator[arbitrator] = true;
            _arbitrators.push(arbitrator);
        }
    }

    function approvedArbitrators() external view returns (address[] memory) {
        return _arbitrators;
    }

    function getConfig() external view returns (Config memory) {
        return
            Config({
                deploymentId: deploymentId,
                treasury: treasury,
                feeBps: feeBps,
                disputeDepositBps: disputeDepositBps,
                exclusiveTemplateHash: exclusiveTemplateHash,
                nonExclusiveTemplateHash: nonExclusiveTemplateHash
            });
    }

    // reserved accounts may not trade
    function isReserved(address account) public view returns (bool) {
        return account == treasury || isApprovedArbitrator[account];
    }

    function _templateFor(LicenceMode mode) internal view returns (bytes32) {
        return mode == LicenceMode.EXCLUSIVE ? exclusiveTemplateHash : nonExclusiveTemplateHash;
    }
}
