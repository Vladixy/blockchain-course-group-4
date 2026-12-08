import type { BalanceDto } from "@group4/shared";
import { api } from "@/shared/api/client";

export const balanceApi = {
  get: () => api.get<BalanceDto>("myBalance"),
};
