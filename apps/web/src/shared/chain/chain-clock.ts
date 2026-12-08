import { onBeforeUnmount, onMounted, ref } from "vue";
import { readProvider } from "./wallet";

// unix seconds, deadlines use this not local clock
export const chainClock = ref<{ time: number; block: number; reachable: boolean }>({
  time: 0,
  block: 0,
  reachable: true,
});

const POLL_MS = 2000;
let users = 0;
let timer: number | null = null;

async function poll(): Promise<void> {
  try {
    const block = await readProvider().getBlock("latest");
    if (block !== null)
      chainClock.value = { time: block.timestamp, block: block.number, reachable: true };
  } catch {
    chainClock.value = { ...chainClock.value, reachable: false };
  }
}

// polls while any caller is mounted
export function useChainClock() {
  onMounted(() => {
    users += 1;
    if (timer === null) {
      void poll();
      timer = window.setInterval(() => void poll(), POLL_MS);
    }
  });
  onBeforeUnmount(() => {
    users -= 1;
    if (users === 0 && timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  });
  return chainClock;
}

export async function refreshChainClock(): Promise<number> {
  await poll();
  return chainClock.value.time;
}
