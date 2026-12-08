import { runtimeConfig } from "@/shared/config/runtime-config";
import { shortHash } from "@/shared/format";

// from /config
export function arbitratorName(address: string): string {
  const wanted = address.toLowerCase();
  const entry = runtimeConfig.value?.arbitrators.find(
    (arbitrator) => arbitrator.address.toLowerCase() === wanted,
  );
  return entry?.displayName ?? shortHash(address);
}
