// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {TabProof} from "../src/TabProof.sol";

/// forge script script/Deploy.s.sol --rpc-url fuji --private-key $DEPLOYER_KEY --broadcast
contract Deploy is Script {
    function run() external {
        // Short window so the demo can finish quickly; use hours or days in real life.
        uint64 window = uint64(vm.envOr("CHALLENGE_WINDOW", uint256(60)));
        vm.startBroadcast();
        TabProof tp = new TabProof(window);
        vm.stopBroadcast();
        console.log("TabProof deployed at", address(tp));
        console.log("challenge window (s)", window);
    }
}
