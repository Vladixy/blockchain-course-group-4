<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { legalIdentitySchema, patchProfileSchema, TEXT_LIMITS } from "@group4/shared";
import { currentWallet, refreshSession } from "@/features/auth";
import { errorMessage } from "@/shared/api/client";
import { useLoader } from "@/shared/composables";
import {
  AppButton,
  FormStack,
  LoadingCursor,
  NoticeBox,
  PageLayout,
  TextAreaField,
  TextField,
  UiPanel,
} from "@/shared/ui";
import { profilesApi } from "../api/profiles-api";

const route = useRoute();
const router = useRouter();

const next = computed(() => {
  const target = route.query["next"];
  // in-app paths only, no open redirect
  return typeof target === "string" && target.startsWith("/") && !target.startsWith("//") ? target : null;
});

const displayName = ref("");
const bio = ref("");
const legalName = ref("");
const country = ref("");
const contactEmail = ref("");
const hadIdentity = ref(false);

const loader = useLoader(async () => {
  const wallet = currentWallet.value;
  const [profile, legal] = await Promise.all([
    wallet === null ? Promise.resolve(null) : profilesApi.profile(wallet),
    profilesApi.legalIdentity(),
  ]);
  displayName.value = profile?.displayName ?? "";
  bio.value = profile?.bio ?? "";
  legalName.value = legal.identity?.legalName ?? "";
  country.value = legal.identity?.country ?? "";
  contactEmail.value = legal.identity?.contactEmail ?? "";
  hadIdentity.value = legal.identity !== null;
  return { profile, legal };
});

// two independent forms
const publicBusy = ref(false);
const publicError = ref("");
const publicSaved = ref(false);
const publicFieldError = ref({ displayName: "", bio: "" });

// saved and error notices change only when the attempt ends, so a retry does not collapse and reopen them
async function savePublic(): Promise<void> {
  const parsed = patchProfileSchema.safeParse({ displayName: displayName.value, bio: bio.value });
  const failed = new Set(
    parsed.success ? [] : parsed.error.issues.map((issue) => String(issue.path[0] ?? ""))
  );
  publicFieldError.value = {
    displayName: failed.has("displayName")
      ? `Enter a display name of up to ${TEXT_LIMITS.displayName} characters.`
      : "",
    bio: failed.has("bio") ? `Up to ${TEXT_LIMITS.bio} characters, without control characters.` : "",
  };
  if (!parsed.success) {
    publicSaved.value = false;
    publicError.value = "";
    return;
  }
  publicBusy.value = true;
  let stored = false;
  try {
    const sent = { displayName: displayName.value, bio: bio.value };
    const saved = await profilesApi.updateProfile(parsed.data);
    stored = true;
    // fields stay editable while saving: take the stored form only where nothing was typed since
    if (displayName.value === sent.displayName) displayName.value = saved.displayName;
    if (bio.value === sent.bio) bio.value = saved.bio;
    // wallet bar reads name from session
    await refreshSession();
    publicError.value = "";
  } catch (error) {
    publicError.value = errorMessage(error);
  } finally {
    publicSaved.value = stored;
    publicBusy.value = false;
  }
}

const legalBusy = ref(false);
const legalError = ref("");
const legalSaved = ref(false);
const legalFieldError = ref({ legalName: "", country: "", contactEmail: "" });

async function saveLegal(): Promise<void> {
  const parsed = legalIdentitySchema.safeParse({
    legalName: legalName.value,
    country: country.value,
    contactEmail: contactEmail.value.trim(),
  });
  if (!parsed.success) {
    const failed = new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "")));
    legalFieldError.value = {
      legalName: failed.has("legalName")
        ? `Enter your full legal name, 2 to ${TEXT_LIMITS.legalName} characters.`
        : "",
      country: failed.has("country") ? "Enter your country." : "",
      contactEmail: failed.has("contactEmail") ? "Enter a valid email address." : "",
    };
    legalSaved.value = false;
    legalError.value = "";
    return;
  }
  legalFieldError.value = { legalName: "", country: "", contactEmail: "" };
  legalBusy.value = true;
  let stored = false;
  try {
    await profilesApi.setLegalIdentity(parsed.data);
    stored = true;
    hadIdentity.value = true;
    await refreshSession();
    legalError.value = "";
    if (next.value !== null) await router.replace(next.value);
  } catch (error) {
    legalError.value = errorMessage(error);
  } finally {
    legalSaved.value = stored;
    legalBusy.value = false;
  }
}
</script>

<template>
  <PageLayout
    columns
    title="My profile"
    hint="Your public profile is visible to everyone. Your legal identity is private and used only for the agreement record of your orders."
  >
    <template v-if="currentWallet" #actions>
      <AppButton
        kind="text"
        :to="{ name: 'profile', params: { address: currentWallet } }"
        data-testid="view-public-profile"
        >view public profile</AppButton
      >
    </template>

    <NoticeBox v-if="next" tone="warn" title="Legal identity needed" data-testid="profile-next-notice">
      <p>Declare your legal identity below. After saving you return to the page you came from.</p>
      <AppButton kind="text" :to="next">go back without saving</AppButton>
    </NoticeBox>

    <LoadingCursor v-if="loader.loading.value && !loader.data.value" label="Loading your profile" />
    <NoticeBox v-else-if="loader.error.value" tone="danger" title="Not loaded"
      ><p>{{ loader.error.value }}</p></NoticeBox
    >

    <template v-else>
      <UiPanel label="Public profile" data-testid="public-profile-form">
        <FormStack @submit="savePublic">
          <TextField
            v-model="displayName"
            label="Display name"
            :maxlength="TEXT_LIMITS.displayName"
            :error="publicFieldError.displayName"
            autocomplete="nickname"
            data-testid="profile-display-name"
          />
          <TextAreaField
            v-model="bio"
            label="About you"
            optional
            :maxlength="TEXT_LIMITS.bio"
            :rows="4"
            :error="publicFieldError.bio"
            help="What you make, or how you work. Do not put personal contact details here."
            data-testid="profile-bio-input"
          />
          <NoticeBox v-if="publicError" tone="danger" title="Not saved"
            ><p>{{ publicError }}</p></NoticeBox
          >
          <NoticeBox v-if="publicSaved" tone="ok" title="Saved" data-testid="profile-saved"
            ><p>Your public profile is updated.</p></NoticeBox
          >
          <template #actions>
            <AppButton type="submit" kind="secondary" :busy="publicBusy" data-testid="save-profile"
              >Save public profile</AppButton
            >
          </template>
        </FormStack>
      </UiPanel>

      <UiPanel label="Private: declared legal identity" tone="raised" data-testid="legal-identity-form">
        <div class="private-note">
          <p class="strong">
            Private: never on your profile, never on-chain, not visible to moderators or arbitrators.
            Self-declared and not verified.
          </p>
          <details>
            <summary>How it is used</summary>
            <ul>
              <li>Needed before you send a commission request or make an offer.</li>
              <li>
                Each offer seals a snapshot of both parties' details under a hash that both of you sign.
              </li>
              <li>The other party can read your snapshot only if a dispute is opened on that order.</li>
              <li>Changes apply to future offers only.</li>
              <li>Deleted with the deployment at reset.</li>
            </ul>
          </details>
        </div>
        <FormStack @submit="saveLegal">
          <TextField
            v-model="legalName"
            label="Legal name"
            :maxlength="TEXT_LIMITS.legalName"
            :error="legalFieldError.legalName"
            autocomplete="name"
            data-testid="legal-name"
          />
          <TextField
            v-model="country"
            label="Country"
            :maxlength="TEXT_LIMITS.country"
            :error="legalFieldError.country"
            autocomplete="country-name"
            data-testid="legal-country"
          />
          <TextField
            v-model="contactEmail"
            label="Contact email"
            type="email"
            :maxlength="TEXT_LIMITS.email"
            :error="legalFieldError.contactEmail"
            autocomplete="email"
            data-testid="legal-email"
          />
          <NoticeBox v-if="legalError" tone="danger" title="Not saved"
            ><p>{{ legalError }}</p></NoticeBox
          >
          <NoticeBox v-if="legalSaved" tone="ok" title="Saved" data-testid="legal-saved"
            ><p>Your legal identity is stored. Future offers use it.</p></NoticeBox
          >
          <template #actions>
            <AppButton
              type="submit"
              :kind="next ? 'primary' : 'secondary'"
              :busy="legalBusy"
              data-testid="save-legal-identity"
            >
              {{ hadIdentity ? "Save legal identity" : "Declare legal identity" }}
            </AppButton>
          </template>
        </FormStack>
      </UiPanel>
    </template>
  </PageLayout>
</template>

<style scoped>
.private-note {
  margin-bottom: var(--space-6);
  max-width: var(--measure);
}

.private-note p {
  margin: 0 0 var(--space-2);
}

.private-note summary {
  cursor: pointer;
  color: var(--color-text-muted);
  font-size: var(--text-small);
}

.private-note ul {
  margin: var(--space-2) 0 0;
  padding-left: var(--space-6);
}
</style>
