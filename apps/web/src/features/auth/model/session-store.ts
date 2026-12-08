import { computed, ref, shallowRef } from "vue";
import type { SessionDto } from "@group4/shared";
import { ApiError, onSessionEnded, setCsrfToken } from "@/shared/api/client";
import { connectWallet, ensureChain, resumePending, signMessage } from "@/shared/chain";
import { requireConfig } from "@/shared/config/runtime-config";
import { authApi } from "../api/auth-api";

// set only from the server's answer
export const session = shallowRef<SessionDto | null>(null);
// true once cookie restore was tried
export const sessionReady = ref(false);
// old login stays on screen meanwhile
export const switching = ref(false);

export const currentWallet = computed(() => session.value?.user.wallet ?? null);

export const roleLabel = computed(() => {
  const user = session.value?.user;
  if (user === undefined) return null;
  const roles: string[] = [];
  if (user.isModerator) roles.push("moderator");
  if (user.isArbitrator) roles.push("arbitrator");
  if (user.isTreasury) roles.push("treasury");
  return roles.length === 0 ? "member" : roles.join(" · ");
});

function adopt(next: SessionDto | null): void {
  session.value = next;
  setCsrfToken(next?.csrfToken ?? null);
  void resumePending(next?.user.wallet ?? null);
}

onSessionEnded(() => {
  if (session.value !== null) adopt(null);
});

// once at startup
export async function restoreSession(): Promise<void> {
  try {
    adopt(await authApi.session());
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    adopt(null);
  } finally {
    sessionReady.value = true;
  }
}

export async function refreshSession(): Promise<void> {
  if (session.value !== null) adopt(await authApi.session());
}

// sign-in with ethereum, one-time challenge
export async function login(): Promise<SessionDto> {
  const address = await connectWallet();
  await ensureChain();
  const challenge = await authApi.challenge(address, requireConfig().chainId);
  const signature = await signMessage(challenge.message);
  const next = await authApi.verify(challenge.challengeId, challenge.message, signature);
  adopt(next);
  return next;
}

// no "logged out" flash in between
export async function switchSession(select: () => void): Promise<SessionDto> {
  switching.value = true;
  try {
    if (session.value !== null) await authApi.logout();
    select();
    return await login();
  } catch (error) {
    // old session already gone on server
    adopt(null);
    throw error;
  } finally {
    switching.value = false;
  }
}

export async function logout(): Promise<void> {
  try {
    await authApi.logout();
  } finally {
    adopt(null);
  }
}
