<script setup lang="ts">
import { OUTCOME_LABELS } from "@group4/shared";
import type { ReviewDto } from "@group4/shared";
import { formatTime } from "@/shared/format";
import { EmptyState, NavLink } from "@/shared/ui";

withDefaults(defineProps<{ reviews: ReviewDto[]; emptyText?: string }>(), {
  emptyText: "No reviews yet",
});
</script>

<template>
  <EmptyState v-if="reviews.length === 0">{{ emptyText }}</EmptyState>
  <ol v-else class="reviews" data-testid="review-list">
    <li v-for="review in reviews" :key="review.id" class="review" data-testid="review-item">
      <p class="head">
        <span
          class="rating strong"
          :aria-label="`Rating ${review.rating} of 5`"
          data-testid="review-rating"
          >{{ review.rating }} / 5</span
        >
        <span class="muted">
          by
          <NavLink :to="{ name: 'profile', params: { address: review.buyerWallet } }">{{
            review.buyerName
          }}</NavLink>
          · <span>{{ formatTime(review.createdAt) }}</span> ·
          {{ OUTCOME_LABELS[review.outcome] }}
        </span>
      </p>
      <p v-if="review.text" class="text">{{ review.text }}</p>
    </li>
  </ol>
</template>

<style scoped>
.reviews {
  list-style: none;
  margin: 0;
  padding: 0;
}

.review {
  padding: var(--space-3) 0;
  border-bottom: var(--border-width) solid var(--color-line);
}

.review:first-child {
  padding-top: 0;
}

.review:last-child {
  border-bottom: none;
}

.review p {
  margin: 0;
}

.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2) var(--space-3);
  font-size: var(--text-small);
}

.rating {
  font-size: var(--text-body);
}

.text {
  margin-top: var(--space-1);
  white-space: pre-wrap;
  max-width: var(--measure);
}
</style>
