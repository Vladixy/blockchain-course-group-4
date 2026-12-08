<script setup lang="ts">
import { ref, watch } from "vue";
import { patchProductSchema, TEXT_LIMITS } from "@group4/shared";
import type { ProductDto } from "@group4/shared";
import { useSubmit } from "@/shared/composables";
import { AppButton, EthField, FormStack, NoticeBox, TextAreaField, TextField } from "@/shared/ui";
import { productsApi } from "../api/products-api";

const props = defineProps<{ product: ProductDto }>();
const emit = defineEmits<{ saved: [product: ProductDto] }>();

const title = ref(props.product.title);
const description = ref(props.product.description);
const priceWei = ref<string | null>(props.product.priceWei);
const formError = ref("");
const saved = ref(false);
const { submitting, error, submit } = useSubmit();

watch(
  () => props.product.version,
  () => {
    title.value = props.product.title;
    description.value = props.product.description;
    priceWei.value = props.product.priceWei;
  }
);

async function save(): Promise<void> {
  formError.value = "";
  const parsed = patchProductSchema.safeParse({
    title: title.value,
    description: description.value,
    priceWei: priceWei.value ?? "",
  });
  if (!parsed.success) {
    saved.value = false;
    formError.value = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "Form"}: ${issue.message}`)
      .join(" ");
    return;
  }
  const updated = await submit(() => productsApi.patch(props.product.id, parsed.data, props.product.version));
  // replaced when the attempt ends, so a retry does not collapse and reopen it
  saved.value = updated !== null;
  if (updated !== null) emit("saved", updated);
}
</script>

<template>
  <FormStack @submit="save">
    <TextField
      v-model="title"
      label="Title"
      :maxlength="TEXT_LIMITS.productTitle"
      data-testid="draft-title"
    />
    <TextAreaField
      v-model="description"
      label="Description"
      :maxlength="TEXT_LIMITS.productDescription"
      data-testid="draft-description"
    />
    <EthField
      v-model="priceWei"
      label="Price"
      help="The price the product is published with. After publication it changes only on-chain."
      data-testid="draft-price"
    />
    <NoticeBox v-if="formError || error" tone="danger" title="Not saved"
      ><p>{{ formError || error }}</p></NoticeBox
    >
    <NoticeBox v-else-if="saved" tone="ok" title="Saved"
      ><p>The draft was updated. Finalize it again before publishing.</p></NoticeBox
    >
    <template #actions>
      <AppButton type="submit" :busy="submitting" data-testid="save-draft">Save draft</AppButton>
    </template>
  </FormStack>
</template>
