import type {
  LegalIdentity,
  LegalIdentityDto,
  ListingDto,
  Page,
  PatchProfileRequest,
  ProductDto,
  ProfileDto,
} from "@group4/shared";
import { api, ApiError } from "@/shared/api/client";

export const profilesApi = {
  // null when no member uses the wallet
  profile: async (address: string): Promise<ProfileDto | null> => {
    try {
      return await api.get<ProfileDto>("profile", { address });
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
      throw error;
    }
  },
  updateProfile: (body: PatchProfileRequest) => api.patch<ProfileDto>("myProfile", {}, body),
  legalIdentity: () => api.get<LegalIdentityDto>("myLegalIdentity"),
  setLegalIdentity: (body: LegalIdentity) => api.put<LegalIdentityDto>("myLegalIdentity", {}, body),
  // public, active only
  listingsOf: (creator: string) =>
    api.get<Page<ListingDto>>("listings", {}, { creator, limit: 50 }),
  productsOf: (creator: string) =>
    api.get<Page<ProductDto>>("products", {}, { creator, limit: 50 }),
};
