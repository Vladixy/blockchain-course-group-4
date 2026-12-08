<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue";
import { useRoute } from "vue-router";
import type { AgreementRecordDto } from "@group4/shared";
import { ApiError, errorMessage } from "@/shared/api/client";
import { AppButton, LoadingCursor, NoticeBox, PageLayout } from "@/shared/ui";
import { agreementRecordApi } from "../api/agreement-record-api";
import ChainVerification from "../components/ChainVerification.vue";
import RecordDocument from "../components/RecordDocument.vue";

const route = useRoute();
const id = computed(() => String(route.params["id"] ?? ""));
const record = shallowRef<AgreementRecordDto | null>(null);
const loading = ref(true);
const failure = ref<{ title: string; message: string } | null>(null);

async function load(): Promise<void> {
  loading.value = true;
  failure.value = null;
  try {
    record.value = await agreementRecordApi.get(id.value);
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      failure.value = {
        title: "No record yet",
        message: "The agreement record exists once both parties have signed the offer.",
      };
    } else if (error instanceof ApiError && error.status === 404) {
      failure.value = {
        title: "Not found",
        message: "There is no such order, or you are not one of its two parties.",
      };
    } else if (error instanceof ApiError && error.status === 503) {
      failure.value = {
        title: "The chain cannot be read",
        message:
          "The record is built from a direct chain read, and the node is not available. Try again later.",
      };
    } else {
      failure.value = { title: "The record could not be loaded", message: errorMessage(error) };
    }
  } finally {
    loading.value = false;
  }
}

onMounted(load);

function print(): void {
  window.print();
}
</script>

<template>
  <PageLayout
    title="Agreement record"
    hint="A printable record of what both parties signed and what the chain shows. Save it as a PDF to keep it."
    class="record-page"
  >
    <template #lead>
      <p class="no-print">
        <AppButton kind="text" :to="{ name: 'order', params: { id } }">back to the order</AppButton>
      </p>
    </template>
    <template v-if="record" #actions>
      <span class="no-print">
        <AppButton kind="primary" data-testid="print-record" @click="print"
          >Print / save as PDF</AppButton
        >
      </span>
    </template>

    <LoadingCursor v-if="loading" label="Loading the record" />
    <NoticeBox
      v-else-if="failure"
      :tone="failure.title === 'No record yet' ? 'warn' : 'danger'"
      :title="failure.title"
      data-testid="record-error"
    >
      <p>{{ failure.message }}</p>
    </NoticeBox>
    <template v-else-if="record">
      <RecordDocument :record="record" />
      <div class="no-print">
        <ChainVerification :record="record" />
      </div>
    </template>
  </PageLayout>
</template>

<style scoped>
@media print {
  .no-print {
    display: none;
  }

  .record-page :deep(h1),
  .record-page :deep(.page__slashes) {
    color: var(--color-print-text);
  }
}
</style>
