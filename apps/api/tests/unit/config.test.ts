import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FILE_LIMITS } from "@group4/shared";
import { ConfigError, loadConfig } from "../../src/config/env.ts";
import type { EnvSource } from "../../src/config/env.ts";
import { modeSettings } from "../../src/config/modes.ts";

const load = (env: EnvSource, platform = "linux") => loadConfig(env, platform);
const refuses = (env: EnvSource, message: RegExp, platform = "linux") => {
  expect(() => load(env, platform)).toThrow(ConfigError);
  expect(() => load(env, platform)).toThrow(message);
};

describe("loadConfig", () => {
  it("has local defaults on the fixed loopback ports", () => {
    const config = load({});
    expect(config).toMatchObject({
      deployed: false,
      publicOrigin: "http://localhost:3000",
      chainId: 31337,
      port: 3000,
      nodePort: 8545,
      dbPort: 54329,
      rpcUrl: "http://127.0.0.1:8545",
      useDevWallet: false,
      useSoftDelete: true,
      malwareScanner: "none",
      maxFinalFileBytes: FILE_LIMITS.defaultMaxFinalFileBytes,
      storageQuotaBytes: FILE_LIMITS.defaultStorageQuotaBytes,
      apiRateLimit: 600,
    });
    expect(config.localDir).toBe(join(config.repoRoot, ".local"));
  });

  it("reads the API rate limit as a positive integer", () => {
    expect(load({ API_RATE_LIMIT: "5000" }).apiRateLimit).toBe(5000);
    for (const bad of ["0", "-1", "1.5", "lots"]) refuses({ API_RATE_LIMIT: bad }, /API_RATE_LIMIT/);
  });

  it("derives the RPC URL and default origin from overridden ports", () => {
    const config = load({ PORT: "3100", NODE_RPC_PORT: "8645", DB_PORT: "54429" });
    expect(config.publicOrigin).toBe("http://localhost:3100");
    expect(config.rpcUrl).toBe("http://127.0.0.1:8645");
    expect(config.dbPort).toBe(54429);
  });

  it("bounds the final file size by the 80 MiB hard cap and requires a positive integer", () => {
    expect(load({ MAX_FINAL_FILE_BYTES: String(FILE_LIMITS.hardCapFinalFileBytes) }).maxFinalFileBytes).toBe(
      FILE_LIMITS.hardCapFinalFileBytes
    );
    refuses(
      { MAX_FINAL_FILE_BYTES: String(FILE_LIMITS.hardCapFinalFileBytes + 1) },
      /MAX_FINAL_FILE_BYTES may not exceed/
    );
    for (const bad of ["0", "-5", "1.5", "1e6", "abc", "0x10", "99999999999999999999"]) {
      refuses({ MAX_FINAL_FILE_BYTES: bad }, /MAX_FINAL_FILE_BYTES/);
    }
    refuses({ STORAGE_QUOTA_BYTES: "0" }, /STORAGE_QUOTA_BYTES/);
  });

  it("validates ports and booleans", () => {
    refuses({ PORT: "70000" }, /PORT must be a port number/);
    refuses({ DB_PORT: "abc" }, /DB_PORT/);
    refuses({ APP_DEPLOYED: "yes" }, /APP_DEPLOYED/);
    refuses({ USE_SOFT_DELETE: "1" }, /USE_SOFT_DELETE/);
    expect(load({ USE_SOFT_DELETE: "false" }).useSoftDelete).toBe(false);
    // An empty value means "not set".
    expect(load({ PORT: "" }).port).toBe(3000);
  });

  it("requires an https public origin in deployed mode and a bare origin always", () => {
    refuses({ APP_DEPLOYED: "true" }, /PUBLIC_ORIGIN is required/);
    refuses({ APP_DEPLOYED: "true", PUBLIC_ORIGIN: "http://demo.example.test" }, /must be an https:\/\/ URL/);
    refuses({ PUBLIC_ORIGIN: "https://demo.example.test/" }, /bare origin/);
    refuses({ PUBLIC_ORIGIN: "https://demo.example.test/app" }, /bare origin/);
    refuses({ PUBLIC_ORIGIN: "not a url" }, /not a URL/);
    const deployed = load({ APP_DEPLOYED: "true", PUBLIC_ORIGIN: "https://demo.example.test" });
    expect(deployed.deployed).toBe(true);
    expect(deployed.chainId).toBe(31338);
    expect(deployed.publicOrigin).toBe("https://demo.example.test");
  });

  it("allows the development wallet in local and deployed mode", () => {
    expect(
      load({ APP_DEPLOYED: "true", PUBLIC_ORIGIN: "https://demo.example.test", USE_DEV_WALLET: "true" })
        .useDevWallet
    ).toBe(true);
    expect(load({ USE_DEV_WALLET: "true" }).useDevWallet).toBe(true);
  });

  it("keeps LOCAL_DIR inside the repository's .local folder", () => {
    expect(load({ LOCAL_DIR: ".local/test-boot" }).localDir).toBe(
      join(load({}).repoRoot, ".local", "test-boot")
    );
    refuses({ LOCAL_DIR: "." }, /LOCAL_DIR must stay inside/);
    refuses({ LOCAL_DIR: ".local/../outside" }, /LOCAL_DIR must stay inside/);
    refuses({ LOCAL_DIR: ".localevil" }, /LOCAL_DIR must stay inside/);
    refuses({ LOCAL_DIR: "C:/Windows/Temp" }, /LOCAL_DIR must stay inside/);
  });

  it("chooses the malware scanner by platform and requires a path for ClamAV", () => {
    expect(load({}, "linux").malwareScanner).toBe("none");
    const windows = load({ ProgramFiles: "D:\\Programs" }, "win32");
    expect(windows.malwareScanner).toBe("defender");
    expect(windows.malwareScannerPath).toBe(join("D:\\Programs", "Windows Defender", "MpCmdRun.exe"));
    expect(load({ MALWARE_SCANNER: "none" }, "win32").malwareScanner).toBe("none");
    refuses({ MALWARE_SCANNER: "clamav" }, /MALWARE_SCANNER_PATH is required/);
    expect(
      load({ MALWARE_SCANNER: "clamav", MALWARE_SCANNER_PATH: "/usr/bin/clamdscan" }).malwareScannerPath
    ).toBe("/usr/bin/clamdscan");
    refuses({ MALWARE_SCANNER: "mcafee" }, /MALWARE_SCANNER/);
  });
});

describe("modeSettings", () => {
  it("keeps local mode on loopback with no gateway and no Secure cookies", () => {
    const mode = modeSettings(load({ NODE_RPC_PORT: "8645" }));
    expect(mode).toEqual({
      name: "local",
      cookieSecure: false,
      trustProxy: false,
      clientAddressHeader: null,
      rpcGatewayEnabled: false,
      advertisedRpcUrl: "http://127.0.0.1:8645",
    });
  });

  it("puts deployed mode behind the gateway with Secure cookies and the proxy's client address", () => {
    const mode = modeSettings(load({ APP_DEPLOYED: "true", PUBLIC_ORIGIN: "https://demo.example.test" }));
    expect(mode).toEqual({
      name: "deployed",
      cookieSecure: true,
      trustProxy: true,
      clientAddressHeader: "cf-connecting-ip",
      rpcGatewayEnabled: true,
      advertisedRpcUrl: "https://demo.example.test/rpc",
    });
  });
});
