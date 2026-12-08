<script setup lang="ts">
import { AppButton, EmptyState, PageLayout } from "@/shared/ui";
</script>

<template>
  <PageLayout title="Not found">
    <EmptyState>Nothing here, or it is not yours to see.</EmptyState>
    <AppButton :to="{ name: 'market' }">Back to the marketplace</AppButton>
  </PageLayout>
</template>
