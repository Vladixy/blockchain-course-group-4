import { ref, shallowRef } from "vue";
import type { Ref, ShallowRef } from "vue";
import { errorMessage } from "@/shared/api/client";

export interface Loader<T> {
  data: ShallowRef<T | null>;
  loading: Ref<boolean>;
  error: Ref<string>;
  // keeps old data until new arrives
  reload: () => Promise<T | null>;
}

export function useLoader<T>(load: () => Promise<T>, immediate = true): Loader<T> {
  const data = shallowRef<T | null>(null);
  const loading = ref(false);
  const error = ref("");
  let latest = 0;

  async function reload(): Promise<T | null> {
    const ticket = ++latest;
    loading.value = true;
    try {
      const value = await load();
      if (ticket !== latest) return data.value;
      data.value = value;
      error.value = "";
      return value;
    } catch (caught) {
      if (ticket === latest) error.value = errorMessage(caught);
      return null;
    } finally {
      if (ticket === latest) loading.value = false;
    }
  }

  if (immediate) void reload();
  return { data, loading, error, reload };
}
