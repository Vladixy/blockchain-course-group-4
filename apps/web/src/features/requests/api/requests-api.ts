import type { CreateOrderRequest, OrderDto } from "@group4/shared";
import { api } from "@/shared/api/client";

export const requestsApi = {
  // returns the order in REQUESTED
  create: (body: CreateOrderRequest, key: string) => api.post<OrderDto>("orders", {}, body, key),
};
