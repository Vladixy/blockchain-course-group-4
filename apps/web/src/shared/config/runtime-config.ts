import { shallowRef } from "vue";
import { API_PREFIX, API_ROUTES } from "@group4/shared";
import type { ConfigDto } from "@group4/shared";

// only source, nothing compiled into the build
export const runtimeConfig = shallowRef<ConfigDto | null>(null);

export async function loadRuntimeConfig(): Promise<ConfigDto> {
  const response = await fetch(`${API_PREFIX}${API_ROUTES.config}`, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error("The server did not return its configuration");
  // server builds it from ConfigDto
  const config = (await response.json()) as ConfigDto;
  runtimeConfig.value = config;
  return config;
}

export function requireConfig(): ConfigDto {
  if (runtimeConfig.value === null) throw new Error("The runtime configuration is not loaded yet");
  return runtimeConfig.value;
}
