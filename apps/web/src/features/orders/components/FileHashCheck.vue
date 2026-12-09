<script setup lang="ts">
import { ref, watch } from "vue";
import { FILE_LIMITS } from "@group4/shared";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { sha256OfFile } from "@/shared/format";
import { FileField, HashValue, NoticeBox } from "@/shared/ui";

// hashed locally, never uploaded
// against: what the expected hash is, in the result text
const props = withDefaults(defineProps<{ expected: string; label?: string; against?: string }>(), {
  label: undefined,
  against: "the content hash on-chain",
});
const file = ref<File | null>(null);
const computing = ref(false);
const actual = ref<string | null>(null);

// delivered files never exceed this
const maxBytes = runtimeConfig.value?.fileLimits.maxFinalFileBytes ?? FILE_LIMITS.hardCapFinalFileBytes;

watch(file, async (picked) => {
  actual.value = null;
  if (picked === null) return;
  computing.value = true;
  try {
    actual.value = await sha256OfFile(picked);
  } finally {
    computing.value = false;
  }
});
</script>

<template>
  <div class="check" data-testid="verify-file">
    <FileField
      v-model="file"
      :label="label ?? 'Check a downloaded file'"
      :max-bytes="maxBytes"
      :help="`Pick the file; its SHA-256 is computed here and compared with ${against}.`"
    />
    <p v-if="computing" class="muted">Computing SHA-256…</p>
    <template v-else-if="actual">
      <NoticeBox
        v-if="actual === props.expected.toLowerCase()"
        tone="ok"
        title="[ MATCH ] This is the delivered file"
        data-testid="verify-result"
        data-result="match"
      >
        <p>SHA-256 <HashValue :value="actual" /> equals {{ against }}.</p>
      </NoticeBox>
      <NoticeBox
        v-else
        tone="danger"
        title="[ MISMATCH ] This is not the delivered file"
        data-testid="verify-result"
        data-result="mismatch"
      >
        <p>
          SHA-256 <HashValue :value="actual" /> differs from {{ against }} <HashValue :value="expected" />.
        </p>
      </NoticeBox>
    </template>
  </div>
</template>

<style scoped>
.check {
  margin-top: var(--space-4);
}
</style>
