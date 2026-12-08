import { defineConfig } from "hardhat/config";
import hardhatToolboxMochaEthers from "@nomicfoundation/hardhat-toolbox-mocha-ethers";

// 31337 local, 31338 deployed
const nodeChainId = Number(process.env.NODE_CHAIN_ID ?? "31337");

export default defineConfig({
  plugins: [hardhatToolboxMochaEthers],
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      viaIR: true,
      evmVersion: "cancun",
    },
  },
  networks: {
    node: {
      type: "edr-simulated",
      chainType: "l1",
      chainId: nodeChainId,
      mining: { auto: true, interval: 1000 },
    },
  },
  test: { mocha: { timeout: 120_000 } },
});
