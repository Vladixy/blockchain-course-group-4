<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage } from "@/shared/api/client";
import { isUserRejection, walletState } from "@/shared/chain";
import { runtimeConfig } from "@/shared/config/runtime-config";
import { AppButton, LogoMark, NoticeBox, PageLayout, UiPanel } from "@/shared/ui";
import DevAccountSwitcher from "../components/DevAccountSwitcher.vue";
import { login, session } from "../model/session-store";

const route = useRoute();
const router = useRouter();
const busy = ref(false);
const error = ref("");
const config = runtimeConfig;

const next = computed(() => {
  const target = route.query["next"];
  // in-app paths only, no open redirect
  return typeof target === "string" && target.startsWith("/") && !target.startsWith("//")
    ? target
    : "/orders";
});

async function goOn(): Promise<void> {
  await router.replace(next.value);
}

async function signIn(): Promise<void> {
  busy.value = true;
  error.value = "";
  try {
    await login();
    await goOn();
  } catch (caught) {
    error.value = isUserRejection(caught)
      ? "You declined the request in the wallet. Nothing was signed."
      : errorMessage(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <PageLayout
    title="Log in"
    hint="Your wallet is your account. Logging in signs one plain message and costs nothing."
  >
    <template #lead>
      <LogoMark size="large" />
    </template>

    <UiPanel label="Sign in with your wallet">
      <template v-if="!session && !config?.useDevWallet && walletState.available" #hint>
        <ol>
          <li>MetaMask asks which account to connect.</li>
          <li>
            It switches to the demo network (chain {{ config?.chainId }}), adding it if needed.
          </li>
          <li>You sign a login message that names this site, this chain, and a one-time code.</li>
        </ol>
      </template>
      <template v-if="session">
        <p>
          You are logged in as <span class="strong">{{ session.user.displayName }}</span>.
        </p>
        <AppButton kind="primary" @click="goOn">Continue</AppButton>
      </template>

      <template v-else-if="config?.useDevWallet">
        <p>Dev wallet: the demo accounts sign inside the browser, with no extension.</p>
        <DevAccountSwitcher @switched="goOn" />
      </template>

      <template v-else>
        <NoticeBox v-if="!walletState.available" tone="warn" title="MetaMask was not found">
          <p>Install MetaMask, import a demo account from the README, and reload.</p>
        </NoticeBox>
        <template v-else>
          <AppButton
            kind="primary"
            :disabled="busy"
            reason="Waiting for the wallet"
            data-testid="login"
            @click="signIn"
            >Connect wallet and sign in</AppButton
          >
        </template>
      </template>

      <NoticeBox v-if="error" tone="danger" title="Login failed" class="error"
        ><p>{{ error }}</p></NoticeBox
      >
    </UiPanel>
  </PageLayout>
</template>

<style scoped>
.error {
  margin-top: var(--space-4);
}
</style>
