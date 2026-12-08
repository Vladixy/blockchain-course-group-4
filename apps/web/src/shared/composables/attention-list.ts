import { onBeforeUnmount, onMounted, shallowRef, watch } from "vue";
import type { ShallowRef } from "vue";
import { useRoute } from "vue-router";

// list behind a nav count
export interface AttentionList<T> {
  items: Readonly<ShallowRef<readonly T[]>>;
  refresh(): Promise<void>;
  // pages that load the same items keep the count current
  note(list: readonly T[]): void;
}

// load returns null when nothing applies to this user
export function attentionList<T extends { id: string }>(
  load: () => Promise<readonly T[]> | null,
): AttentionList<T> {
  const items = shallowRef<readonly T[]>([]);
  let request = 0;

  async function refresh(): Promise<void> {
    const ticket = ++request;
    const pending = load();
    if (pending === null) {
      items.value = [];
      return;
    }
    try {
      const list = await pending;
      // a newer refresh or account switch wins
      if (ticket === request) items.value = list;
    } catch {
      // keep the last count
    }
  }

  function note(list: readonly T[]): void {
    const fresh = new Map(list.map((item) => [item.id, item]));
    const kept = items.value.map((item) => fresh.get(item.id) ?? item);
    const known = new Set(kept.map((item) => item.id));
    items.value = [...kept, ...list.filter((item) => !known.has(item.id))];
  }

  return { items, refresh, note };
}

// other parties act elsewhere
const POLL_MS = 30_000;

// once, in the app shell: account switch, navigation, slow poll
export function useAttentionRefresh(
  account: () => unknown,
  refreshers: readonly (() => Promise<void>)[],
): void {
  const route = useRoute();
  let timer: number | null = null;
  const refreshAll = () => refreshers.forEach((refresh) => void refresh());

  watch(account, refreshAll, { immediate: true });
  watch(
    () => route.name,
    () => {
      if (account() !== null) refreshAll();
    },
  );
  onMounted(() => {
    timer = window.setInterval(() => {
      if (account() !== null && !document.hidden) refreshAll();
    }, POLL_MS);
  });
  onBeforeUnmount(() => {
    if (timer !== null) window.clearInterval(timer);
  });
}
