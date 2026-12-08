const POLL_MS = 400;
const TIMEOUT_MS = 30_000;

// returns last value even on timeout
export async function waitForIndexed<T extends { indexedBlock: number }>(
  blockNumber: number,
  refetch: () => Promise<T | null>,
): Promise<T | null> {
  const deadline = Date.now() + TIMEOUT_MS;
  let latest = await refetch();
  while ((latest === null || latest.indexedBlock < blockNumber) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    latest = await refetch();
  }
  return latest;
}
