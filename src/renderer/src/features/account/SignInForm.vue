<script setup lang="ts">
// Sign in, or create an account (the password typed twice). The passwords are emptied once sent.
import { reactive, ref } from 'vue'
import { t } from '../../i18n'
import { submitCredentials, type SignInMode } from './account-session'
import PasswordField from './PasswordField.vue'

const props = defineProps<{ busy: boolean; configured: boolean }>()
const emit = defineEmits<{ run: [work: () => Promise<void>] }>()

const mode = ref<SignInMode>('signin')
const form = reactive({ email: '', password: '', confirm: '' })

function submit(): void {
  if (props.busy) return
  emit('run', async () => {
    await submitCredentials(mode.value, form)
    Object.assign(form, { password: '', confirm: '' })
  })
}

function switchMode(): void {
  mode.value = mode.value === 'signup' ? 'signin' : 'signup'
  Object.assign(form, { password: '', confirm: '' })
}
</script>

<template>
  <p class="dim">{{ t('account.intro') }}</p>
  <label class="account-field"
    >{{ t('account.email') }}
    <input
      v-model="form.email"
      type="email"
      autocomplete="email"
      :placeholder="t('account.email')"
      :aria-label="t('account.email')"
      :disabled="busy"
      data-testid="account-email"
      @keydown.enter.prevent="submit"
    />
  </label>
  <PasswordField
    :key="mode + '-password'"
    v-model="form.password"
    :label="t(mode === 'signup' ? 'account.password_new' : 'account.password')"
    :autocomplete="mode === 'signup' ? 'new-password' : 'current-password'"
    :disabled="busy"
    @enter="submit"
  />
  <PasswordField
    v-if="mode === 'signup'"
    v-model="form.confirm"
    :label="t('account.password_confirm')"
    autocomplete="new-password"
    :disabled="busy"
    @enter="submit"
  />
  <div class="chips">
    <button type="button" class="primary" :disabled="busy || !configured" @click="submit">
      {{ t(mode === 'signup' ? 'account.sign_up' : 'account.sign_in') }}
    </button>
    <button type="button" class="chip" :disabled="busy" @click="switchMode">
      {{ t(mode === 'signup' ? 'account.have_account' : 'account.no_account') }}
    </button>
  </div>
  <small class="dim">{{ t('account.privacy') }}</small>
</template>
