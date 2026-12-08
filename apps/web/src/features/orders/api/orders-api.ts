import type {
  CreateOfferRequest,
  DeliveryDto,
  OrderDto,
  Page,
  SignatureResultDto,
  SigningPayloadDto,
  UploadDeliveryDto,
} from "@group4/shared";
import { PAGINATION } from "@group4/shared";
import { api } from "@/shared/api/client";

// wallet actions live in ../chain
export const ordersApi = {
  list: (cursor?: string) =>
    api.get<Page<OrderDto>>("orders", {}, { limit: PAGINATION.maxLimit, cursor }),
  get: (id: string) => api.get<OrderDto>("order", { id }),
  cancelRequest: (id: string, key: string) => api.post<OrderDto>("orderCancel", { id }, {}, key),
  rejectRequest: (id: string, reason: string, key: string) =>
    api.post<OrderDto>("orderReject", { id }, { reason }, key),
  createOffer: (id: string, offer: CreateOfferRequest, key: string) =>
    api.post<OrderDto>("orderOffers", { id }, offer, key),
  signingPayload: (id: string) => api.get<SigningPayloadDto>("orderSigningPayload", { id }),
  submitSignature: (id: string, offerHash: string, signature: string, key: string) =>
    api.post<SignatureResultDto>("orderSignatures", { id }, { offerHash, signature }, key),
  delivery: (id: string) => api.get<DeliveryDto>("orderDelivery", { id }),
  uploadDelivery: (id: string, final: File, preview: File | null, key: string) => {
    const form = new FormData();
    form.append("final", final, final.name);
    if (preview !== null) form.append("preview", preview, preview.name);
    return api.upload<UploadDeliveryDto>("orderDeliveries", { id }, form, key);
  },
  removeDraft: (id: string, deliveryId: string) =>
    api.remove("orderDeliveryDraft", { id, deliveryId }),
};

// used by other features
export function loadOrder(id: string): Promise<OrderDto> {
  return ordersApi.get(id);
}
