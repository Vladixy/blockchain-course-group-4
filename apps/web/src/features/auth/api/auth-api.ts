import type { ChallengeDto, SessionDto } from "@group4/shared";
import { api } from "@/shared/api/client";

export const authApi = {
  challenge: (address: string, chainId: number) =>
    api.post<ChallengeDto>("authChallenges", {}, { address, chainId }),
  verify: (challengeId: string, message: string, signature: string) =>
    api.post<SessionDto>("authVerify", {}, { challengeId, message, signature }),
  session: () => api.get<SessionDto>("authSession"),
  logout: () => api.post<undefined>("authLogout"),
};
