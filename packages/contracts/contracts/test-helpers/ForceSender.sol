// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Test helper: forces ETH into a target without calling it.
contract ForceSender {
    // Only receives the ETH it will force onward.
    // solhint-disable-next-line no-empty-blocks
    constructor() payable {}

    function force(address payable target) external {
        selfdestruct(target);
    }
}
