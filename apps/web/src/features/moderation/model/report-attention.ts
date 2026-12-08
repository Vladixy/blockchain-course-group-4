import { computed } from "vue";
import { session } from "@/features/auth";
import { attentionList } from "@/shared/composables";
import { moderationApi } from "../api/moderation-api";

const list = attentionList(() =>
  session.value?.user.isModerator === true
    ? moderationApi.reports().then((page) => page.items)
    : null,
);

export const refreshReportAttention = list.refresh;
export const noteReports = list.note;

export const openReports = computed(
  () => list.items.value.filter((report) => report.status === "OPEN").length,
);
