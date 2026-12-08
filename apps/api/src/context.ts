import type { ChainReader } from "./chain/reader.ts";
import type { AppConfig } from "./config/env.ts";
import type { DeploymentManifest } from "./config/manifest.ts";
import type { ModeSettings } from "./config/modes.ts";
import type { DbPool } from "./db/client.ts";
import type { SyncMonitor } from "./indexer/sync-monitor.ts";
import type { FileStorage } from "./storage/file-store.ts";

// built once at startup
export interface AppContext {
  config: AppConfig;
  mode: ModeSettings;
  manifest: DeploymentManifest;
  db: DbPool;
  chain: ChainReader;
  storage: FileStorage;
  sync: SyncMonitor;
}
