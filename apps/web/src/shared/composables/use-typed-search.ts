import { onBeforeUnmount, watch } from "vue";
import type { Ref } from "vue";

// long enough to finish a word
const TYPING_PAUSE_MS = 300;

export interface TypedSearch {
  // for enter or a changed filter
  now: () => void;
}

// runs once typing pauses
export function useTypedSearch(text: Ref<string>, run: () => void): TypedSearch {
  let timer: number | undefined;

  function now(): void {
    window.clearTimeout(timer);
    run();
  }

  watch(text, () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, TYPING_PAUSE_MS);
  });
  onBeforeUnmount(() => window.clearTimeout(timer));

  return { now };
}
