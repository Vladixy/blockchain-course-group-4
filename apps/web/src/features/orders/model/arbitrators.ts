import { runtimeConfig } from "@/shared/config/runtime-config";

// from /config
export function arbitratorName(address: string): string {
  const match = runtimeConfig.value?.arbitrators.find(
    (entry) => entry.address.toLowerCase() === address.toLowerCase(),
  );
  return match?.displayName ?? "Unknown arbitrator";
}

// chain after funding, offer before
export function arbitratorOf(order: {
  chain: { arbitrator: string } | null;
  offer: { terms: { arbitrator: string } } | null;
}): string | null {
  return order.chain?.arbitrator ?? order.offer?.terms.arbitrator ?? null;
}
