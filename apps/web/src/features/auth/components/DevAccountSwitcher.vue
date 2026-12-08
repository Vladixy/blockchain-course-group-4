<script setup lang="ts">
import { computed, ref } from "vue";
import { errorMessage } from "@/shared/api/client";
import { devAccounts, selectDevAccount, selectedDevAccount } from "@/shared/chain";
import { DropdownSelect } from "@/shared/ui";
import { session, switchSession } from "../model/session-store";

const emit = defineEmits<{ switched: [] }>();
const selected = ref<string>(selectedDevAccount() ?? "");
const busy = ref(false);
const error = ref("");
// empty when logged out, so it can be re-picked
const shown = computed(() =>
  session.value === null ? "" : (selectedDevAccount() ?? selected.value),
);
const options = computed(() =>
  devAccounts().map((account) => ({ value: account.key, label: account.label })),
);

async function change(value: string): Promise<void> {
  const key = devAccounts().find((account) => account.key === value)?.key;
  if (key === undefined || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await switchSession(() => {
      selectDevAccount(key);
      selected.value = key;
    });
    emit("switched");
  } catch (caught) {
    error.value = errorMessage(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="switcher">
    <span class="switcher__box">
      <DropdownSelect
        :model-value="shown"
        :options="options"
        label="Demo account"
        placeholder="choose demo account"
        size="compact"
        :disabled="busy"
        data-testid="dev-account"
        @update:model-value="change"
      />
    </span>
    <span v-if="error" class="switcher__error" role="alert">{{ error }}</span>
  </div>
</template>

<style scoped>
.switcher {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  max-width: 100%;
}

/* fits longest label */
.switcher__box {
  width: 26ch;
  max-width: 100%;
  font-size: var(--text-small);
}

.switcher__error {
  color: var(--color-danger);
  font-size: var(--text-small);
}
</style>
