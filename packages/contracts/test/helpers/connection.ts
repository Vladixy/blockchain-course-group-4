/**
 * One in-process network connection shared by every test file. Mocha loads all files in one
 * process, so the module cache gives each file the same chain and loadFixture snapshots work
 * across files.
 */
import { network } from "hardhat";

export const connection = await network.create();
export const { ethers, networkHelpers } = connection;

export type Signer = Awaited<ReturnType<typeof ethers.getSigners>>[number];
