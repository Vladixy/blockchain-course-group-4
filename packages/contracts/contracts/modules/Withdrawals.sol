// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {MarketplaceConfig} from "./MarketplaceConfig.sol";

abstract contract Withdrawals is MarketplaceConfig, ReentrancyGuard {
    mapping(address account => uint256 amountWei) private _credits;

    // for the accounting invariant
    uint256 public totalCredits;

    function creditOf(address account) external view returns (uint256) {
        return _credits[account];
    }

    // checks-effects-interactions; failed transfer restores credit
    function withdrawTo(address payable recipient) external nonReentrant {
        if (recipient == address(0)) revert ZeroAddress();
        uint256 amount = _credits[msg.sender];
        if (amount == 0) revert NothingToWithdraw();

        _credits[msg.sender] = 0;
        totalCredits -= amount;
        emit Withdrawal(msg.sender, recipient, amount);

        (bool sent, ) = recipient.call{value: amount}("");
        if (!sent) revert TransferFailed();
    }

    function _credit(address account, uint256 amount) internal {
        if (amount == 0) return;
        _credits[account] += amount;
        totalCredits += amount;
    }
}
