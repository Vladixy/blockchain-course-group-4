import type {
  CreateReportRequest,
  ModerationActionDto,
  ModerationActionRequest,
  Page,
  ReportDto,
} from "@group4/shared";
import { api } from "@/shared/api/client";

export const moderationApi = {
  report: (body: CreateReportRequest, key: string) =>
    api.post<{ id: string }>("reports", {}, body, key),
  reports: (cursor?: string) =>
    api.get<Page<ReportDto>>("moderationReports", {}, { cursor, limit: 50 }),
  act: (body: ModerationActionRequest, key: string) =>
    api.post<ModerationActionDto>("moderationActions", {}, body, key),
};
