import { ref } from "vue";
import { errorMessage, newIdempotencyKey } from "@/shared/api/client";

// one submission at a time
export function useSubmit() {
  const submitting = ref(false);
  const error = ref("");
  let key = newIdempotencyKey();

  async function submit<T>(work: (key: string) => Promise<T>): Promise<T | null> {
    if (submitting.value) return null;
    submitting.value = true;
    // the last error stays until this attempt ends, so a retry does not collapse and reopen it
    try {
      const result = await work(key);
      error.value = "";
      key = newIdempotencyKey();
      return result;
    } catch (caught) {
      error.value = errorMessage(caught);
      // key may be spent on another body
      key = newIdempotencyKey();
      return null;
    } finally {
      submitting.value = false;
    }
  }

  return { submitting, error, submit };
}
