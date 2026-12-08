import type { LicenceMode, OrderDto, PurchaseDto } from "@group4/shared";
import { api } from "@/shared/api/client";

export interface PurchaseRow extends PurchaseDto {
  // null for products, always non-exclusive
  licenceMode: LicenceMode | null;
}

export interface PurchaseList {
  items: PurchaseRow[];
  indexedBlock: number;
}

async function commissionMode(orderId: string): Promise<LicenceMode | null> {
  try {
    return (await api.get<OrderDto>("order", { id: orderId })).licenceMode;
  } catch {
    // mode is optional for the list
    return null;
  }
}

export const purchasesApi = {
  list: async (): Promise<PurchaseList> => {
    const result = await api.get<{ items: PurchaseDto[]; indexedBlock: number }>("myPurchases");
    const items = await Promise.all(
      result.items.map(async (item): Promise<PurchaseRow> => {
        if (item.kind === "PRODUCT") return { ...item, licenceMode: null };
        return {
          ...item,
          licenceMode: item.resourceId === null ? null : await commissionMode(item.resourceId),
        };
      }),
    );
    return { items, indexedBlock: result.indexedBlock };
  },
};
