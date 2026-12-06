<script setup lang="ts">
// At the right of the tabs: "Sign in", or "Account" once signed in (the e-mail in its tooltip).
import { computed } from 'vue'
import { t } from '../../i18n'
import { openSettings } from '../settings/open-settings'
import { useAccount } from '../workspace/account-store'

const account = useAccount()
const signedIn = computed(() => account.account.signedIn)
</script>

<template>
  <button
    id="btn-account"
    type="button"
    class="menu-account"
    :class="{ 'signed-in': signedIn }"
    :title="account.account.email || t('account.connect')"
    data-testid="account-button"
    @click="openSettings('account')"
  >
    {{ t(signedIn ? 'account.button' : 'account.connect') }}
  </button>
</template>
