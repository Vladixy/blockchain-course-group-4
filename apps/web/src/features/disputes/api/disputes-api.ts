import type {
  AgreementRecordDto,
  DeliveryDto,
  DisputeDraftDto,
  DisputeDto,
  OrderDto,
  Page,
  ResolutionPreparedDto,
  ResolutionRequest,
} from "@group4/shared";
import { api, ApiError } from "@/shared/api/client";

// hidden resources show as not found
async function orNull<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) return null;
    throw error;
  }
}

export const disputesApi = {
  list: (status: "active" | "terminal" | undefined, cursor?: string) =>
    api.get<Page<DisputeDto>>("disputes", {}, { status, cursor, limit: 50 }),
  get: (id: string) => orNull(api.get<DisputeDto>("dispute", { id })),
  order: (orderId: string) => orNull(api.get<OrderDto>("order", { id: orderId })),
  delivery: (orderId: string) => orNull(api.get<DeliveryDto>("orderDelivery", { id: orderId })),
  // other party's legal details once disputed
  agreementRecord: (orderId: string) =>
    orNull(
      api.getAs<AgreementRecordDto>("orderAgreementRecord", { id: orderId }, "application/json"),
    ),
  createDraft: (orderId: string, reason: string, key: string) =>
    api.post<DisputeDraftDto>("orderDisputes", { id: orderId }, { reason }, key),
  addEvidence: (id: string, text: string, file: File | null, key: string) => {
    const form = new FormData();
    form.set("text", text);
    if (file !== null) form.set("file", file, file.name);
    return api.upload<DisputeDto>("disputeEvidence", { id }, form, key);
  },
  prepareResolution: (id: string, body: ResolutionRequest, key: string) =>
    api.post<ResolutionPreparedDto>("disputeResolution", { id }, body, key),
};
