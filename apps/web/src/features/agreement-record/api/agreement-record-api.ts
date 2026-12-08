import type { AgreementRecordDto } from "@group4/shared";
import { api } from "@/shared/api/client";

export const agreementRecordApi = {
  // same route serves html to browsers
  get: (orderId: string) =>
    api.getAs<AgreementRecordDto>("orderAgreementRecord", { id: orderId }, "application/json"),
};
