import type { CreateReviewRequest, Page, ReviewDto } from "@group4/shared";
import { api } from "@/shared/api/client";

export const reviewsApi = {
  create: (orderId: string, body: CreateReviewRequest, key: string) =>
    api.post<ReviewDto>("orderReviews", { id: orderId }, body, key),
  // newest first
  ofSeller: (address: string, cursor?: string) =>
    api.get<Page<ReviewDto>>("profileReviews", { address }, { cursor, limit: 50 }),
};
