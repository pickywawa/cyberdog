<script setup lang="ts">
// The second step: the 6-digit code e-mailed after a sign-up or a sign-in. The server decides whether it is right.
import { ref } from 'vue'
import { t } from '../../i18n'
import { cancelPending, codeDigits, resendCode, verifyCode } from './account-session'

const props = defineProps<{ busy: boolean; kind: string; email?: string }>()
const emit = defineEmits<{ run: [work: () => Promise<void>, notice?: string] }>()

const code = ref('')

function verify(): void {
  if (props.busy) return
  emit('run', async () => {
    await verifyCode(code.value)
    code.value = ''
  })
}

/** only digits: the input is corrected even when the code itself stays the same */
function typeCode(event: Event): void {
  const input = event.target as HTMLInputElement
  input.value = code.value = codeDigits(input.value)
}

const resend = (): void => emit('run', resendCode, t('account.code_resent'))

function cancel(): void {
  code.value = ''
  emit('run', cancelPending)
}
</script>

<template>
  <p class="dim">{{ t(kind === 'signup' ? 'account.code_signup' : 'account.code_login') }}</p>
  <strong>{{ email }}</strong>
  <label class="account-field"
    >{{ t('account.code') }}
    <input
      :value="code"
      type="text"
      inputmode="numeric"
      autocomplete="one-time-code"
      maxlength="6"
      pattern="[0-9]{6}"
      placeholder="000000"
      :aria-label="t('account.code')"
      :disabled="busy"
      @input="typeCode"
      @keydown.enter.prevent="verify"
    />
  </label>
  <div class="chips">
    <button type="button" class="primary" :disabled="busy" @click="verify">{{ t('account.verify') }}</button>
    <button type="button" class="chip" :disabled="busy" @click="resend">{{ t('account.resend') }}</button>
    <button type="button" class="chip" :disabled="busy" @click="cancel">{{ t('btn.cancel') }}</button>
  </div>
</template>
