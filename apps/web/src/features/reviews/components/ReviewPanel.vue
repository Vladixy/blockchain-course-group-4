<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { createReviewSchema, OUTCOME_LABELS, TEXT_LIMITS } from "@group4/shared";
import type { OrderDto, ReviewDto } from "@group4/shared";
import { errorMessage } from "@/shared/api/client";
import { useSubmit } from "@/shared/composables";
import {
  AppButton,
  FormStack,
  LoadingCursor,
  NoticeBox,
  SelectField,
  TextAreaField,
  UiPanel,
} from "@/shared/ui";
import { reviewsApi } from "../api/reviews-api";
import ReviewList from "./ReviewList.vue";

const props = defineProps<{ order: OrderDto }>();
const emit = defineEmits<{ changed: [] }>();

const RATINGS = [
  { value: "", label: "Choose a rating", disabled: true },
  { value: "5", label: "5 (excellent)" },
  { value: "4", label: "4 (good)" },
  { value: "3", label: "3 (acceptable)" },
  { value: "2", label: "2 (poor)" },
  { value: "1", label: "1 (very poor)" },
];

const rating = ref("");
const text = ref("");
const formError = ref("");
const { submitting, error, submit } = useSubmit();

const reviews = ref<ReviewDto[]>([]);
const loading = ref(false);
const loadError = ref("");

const settled = computed(() => props.order.chain?.state === "SETTLED");
const canReview = computed(
  () =>
    props.order.role === "BUYER" &&
    props.order.allowedActions.includes("REVIEW") &&
    !props.order.hasReview,
);

// reviews lack order id, match buyer and outcome
async function loadReviews(): Promise<void> {
  if (!settled.value || !props.order.hasReview) return;
  loading.value = true;
  loadError.value = "";
  try {
    const page = await reviewsApi.ofSeller(props.order.sellerWallet);
    const outcome = props.order.chain?.outcome ?? null;
    reviews.value = page.items.filter(
      (review) =>
        review.buyerWallet === props.order.buyerWallet &&
        (outcome === null || review.outcome === outcome),
    );
  } catch (caught) {
    loadError.value = errorMessage(caught);
  } finally {
    loading.value = false;
  }
}
watch(
  () => [props.order.id, props.order.hasReview, settled.value],
  () => void loadReviews(),
  { immediate: true },
);

async function send(): Promise<void> {
  formError.value = "";
  const parsed = createReviewSchema.safeParse({ rating: Number(rating.value), text: text.value });
  if (!parsed.success) {
    formError.value =
      rating.value === ""
        ? "Choose a rating."
        : `The text may be up to ${TEXT_LIMITS.reviewText} characters.`;
    return;
  }
  const created = await submit((key) => reviewsApi.create(props.order.id, parsed.data, key));
  if (created === null) return;
  reviews.value = [created, ...reviews.value.filter((review) => review.id !== created.id)];
  emit("changed");
}
</script>

<template>
  <UiPanel v-if="settled" label="Review" data-testid="review-panel">
    <template v-if="canReview">
      <p class="muted intro">
        Public on the seller's profile with the outcome "{{
          order.chain?.outcome ? OUTCOME_LABELS[order.chain.outcome] : ""
        }}". It cannot be changed later.
      </p>
      <FormStack @submit="send">
        <SelectField
          v-model="rating"
          label="Rating"
          :options="RATINGS"
          :disabled="submitting"
          data-testid="review-rating-input"
        />
        <TextAreaField
          v-model="text"
          label="Review"
          optional
          :maxlength="TEXT_LIMITS.reviewText"
          :rows="4"
          :disabled="submitting"
          help="Do not include personal data."
          data-testid="review-text"
        />
        <NoticeBox v-if="formError || error" tone="danger" title="Not sent"
          ><p>{{ formError || error }}</p></NoticeBox
        >
        <template #actions>
          <AppButton
            type="submit"
            kind="secondary"
            :disabled="submitting"
            reason="Sending"
            data-testid="submit-review"
            >Publish review</AppButton
          >
        </template>
      </FormStack>
    </template>

    <h3 v-if="canReview" class="sub">Published</h3>
    <LoadingCursor v-if="loading" label="Loading reviews" />
    <NoticeBox v-else-if="loadError" tone="warn"
      ><p>{{ loadError }}</p></NoticeBox
    >
    <ReviewList
      v-else
      :reviews="reviews"
      :empty-text="
        order.role === 'BUYER'
          ? 'You have not reviewed this order'
          : 'The buyer has not reviewed this order'
      "
    />
  </UiPanel>
</template>

<style scoped>
.intro {
  margin: 0 0 var(--space-4);
  max-width: var(--measure);
}

.sub {
  margin: var(--space-6) 0 var(--space-3);
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  color: var(--color-text-muted);
}
</style>
