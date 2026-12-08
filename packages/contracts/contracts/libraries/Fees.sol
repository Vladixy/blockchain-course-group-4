// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

library Fees {
    uint256 internal constant BPS_DENOMINATOR = 10_000;

    // rounded down, remainder stays with payer
    function portion(uint256 amount, uint256 bps) internal pure returns (uint256) {
        return (amount * bps) / BPS_DENOMINATOR;
    }
}
