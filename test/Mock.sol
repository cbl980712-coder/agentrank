// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
contract MockAgentID {
    mapping(uint256 => address) private _o;
    function set(uint256 id, address o) external { _o[id] = o; }
    function ownerOf(uint256 id) external view returns (address) { address o = _o[id]; require(o != address(0), "no"); return o; }
}
