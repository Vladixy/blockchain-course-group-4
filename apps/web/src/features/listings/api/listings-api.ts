import type {
  CreateListingRequest,
  LicenceMode,
  ListingDto,
  ListingMediaDto,
  Page,
  PatchListingRequest,
  ProfileDto,
} from "@group4/shared";
import { api } from "@/shared/api/client";

export interface ListingFilter {
  q?: string;
  creator?: string;
  mode?: LicenceMode;
  cursor?: string;
}

export const listingsApi = {
  search: (filter: ListingFilter) => api.get<Page<ListingDto>>("listings", {}, { ...filter }),
  get: (id: string) => api.get<ListingDto>("listing", { id }),
  mine: () => api.get<{ items: ListingDto[] }>("myListings"),
  create: (body: CreateListingRequest, key: string) => api.post<ListingDto>("listings", {}, body, key),
  update: (id: string, body: PatchListingRequest, version: number) =>
    api.patch<ListingDto>("listing", { id }, body, version),
  remove: (id: string) => api.remove("listing", { id }),
  addMedia: (id: string, file: File, key: string) => {
    const form = new FormData();
    form.append("file", file, file.name);
    return api.upload<ListingMediaDto>("listingMedia", { id }, form, key);
  },
  setCover: (id: string, mediaId: string) =>
    api.patch<undefined>("listingMediaItem", { id, mediaId }, { cover: true }),
  removeMedia: (id: string, mediaId: string) => api.remove("listingMediaItem", { id, mediaId }),
  // for the review summary
  sellerProfile: (address: string) => api.get<ProfileDto>("profile", { address }),
};

// used by other features
export function fetchListing(id: string): Promise<ListingDto> {
  return listingsApi.get(id);
}
