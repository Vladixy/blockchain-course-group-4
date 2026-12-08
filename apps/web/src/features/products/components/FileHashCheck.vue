<script setup lang="ts">
import { ref, watch } from "vue";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { sha256OfFile } from "@/shared/format";
import { FileField, HashValue, NoticeBox } from "@/shared/ui";
import { sameHash } from "../model/product-view";

const props = withDefaults(defineProps<{ expectedHash: string; label?: string }>(), {
  label: "Check a downloaded file",
});

const file = ref<File | null>(null);
const actual = ref<string | null>(null);
const working = ref(false);
const failed = ref("");

watch(file, async (picked) => {
  actual.value = null;
  failed.value = "";
  if (picked === null) return;
  working.value = true;
  try {
    actual.value = await sha256OfFile(picked);
  } catch {
    failed.value = "This browser could not read the file.";
  } finally {
    working.value = false;
  }
});

// largest possible download
const maxBytes = runtimeConfig.value?.fileLimits.maxFinalFileBytes ?? Number.MAX_SAFE_INTEGER;
</script>

<template>
  <div class="check" data-testid="hash-check">
    <p class="expected">Recorded SHA-256: <HashValue :value="props.expectedHash" /></p>
    <FileField
      v-model="file"
      :label="label"
      :max-bytes="maxBytes"
      help="Pick the file you downloaded. It is hashed here and not sent anywhere."
      data-testid="hash-check-file"
    />
    <p v-if="working" class="muted">Hashing…</p>
    <NoticeBox v-if="failed" tone="danger" title="Not checked"
      ><p>{{ failed }}</p></NoticeBox
    >
    <template v-if="actual !== null">
      <NoticeBox
        v-if="sameHash(actual, expectedHash)"
        tone="ok"
        title="Match"
        data-testid="hash-check-result"
        data-match="true"
      >
        <p>This file is byte for byte the file recorded on-chain.</p>
      </NoticeBox>
      <NoticeBox
        v-else
        tone="danger"
        title="No match"
        data-testid="hash-check-result"
        data-match="false"
      >
        <p>
          This file differs from the recorded file. Its SHA-256 is <HashValue :value="actual" />.
        </p>
      </NoticeBox>
    </template>
  </div>
</template>

<style scoped>
.check {
  display: grid;
  gap: var(--space-3);
}

.expected {
  margin: 0;
}
</style>
