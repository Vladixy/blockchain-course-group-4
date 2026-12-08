import type {
  CreateProductRequest,
  FinalizeProductDto,
  OrderDto,
  Page,
  PatchProductRequest,
  ProductArtifactsDto,
  ProductDto,
  ProductSourceType,
} from "@group4/shared";
import { api } from "@/shared/api/client";

export interface ProductSearchInput {
  q?: string;
  sourceType?: ProductSourceType;
  creator?: string;
  cursor?: string;
}

export const productsApi = {
  search: (input: ProductSearchInput) =>
    api.get<Page<ProductDto>>(
      "products",
      {},
      { q: input.q, sourceType: input.sourceType, creator: input.creator, cursor: input.cursor },
    ),
  get: (id: string) => api.get<ProductDto>("product", { id }),
  mine: () => api.get<{ items: ProductDto[]; indexedBlock: number }>("myProducts"),
  create: (body: CreateProductRequest, key: string) =>
    api.post<ProductDto>("products", {}, body, key),
  patch: (id: string, body: PatchProductRequest, version: number) =>
    api.patch<ProductDto>("product", { id }, body, version),
  uploadArtifacts: (id: string, final: File, preview: File | null, key: string) => {
    const form = new FormData();
    form.append("final", final, final.name);
    if (preview !== null) form.append("preview", preview, preview.name);
    return api.upload<ProductArtifactsDto>("productArtifacts", { id }, form, key);
  },
  finalize: (id: string, key: string) =>
    api.post<FinalizeProductDto>("productFinalize", { id }, {}, key),
  remove: (id: string) => api.remove("product", { id }),
  // source order of a commissioned resale
  sourceOrder: (id: string) => api.get<OrderDto>("order", { id }),
};
