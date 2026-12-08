import { ref } from "vue";
import type { Ref } from "vue";

// which action runs, one at a time: its button gets busy, the rest disabled
// covers the whole action, wallet through indexing, so the result replaces the wait
export function useRunning<K extends string>() {
  const running = ref(null) as Ref<K | null>;

  async function run<T>(key: K, work: () => Promise<T>): Promise<T | null> {
    if (running.value !== null) return null;
    running.value = key;
    try {
      return await work();
    } finally {
      running.value = null;
    }
  }

  return { running, run };
}
