// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
contract MockAgentBal {
    mapping(address => uint256) public balanceOf;
    function set(address a, uint256 n) external { balanceOf[a] = n; }
}
