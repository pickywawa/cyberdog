<script setup lang="ts">
// A question of a connection through a bastion: trust a host key, or answer its prompts (MFA codes).
import { onBeforeUnmount, reactive } from 'vue'
import { t } from '../../i18n'
import StandaloneDialog from '../../ui/dialogs/StandaloneDialog.vue'
import type { BastionChallenge } from './bastion-challenges'

const props = defineProps<{ challenge: BastionChallenge }>()
const emit = defineEmits<{ close: [answer?: { accept: boolean; responses?: string[] }] }>()

const responses = reactive(props.challenge.prompts?.map(() => '') ?? [])
const textOf = (text?: string): string => (text?.startsWith('bastion.') ? t(text) : (text ?? ''))
const trust = props.challenge.type === 'trust'

function answer(accept: boolean): void {
  emit('close', { accept, responses: accept ? [...responses] : undefined })
}

/** typed codes do not stay in memory */
onBeforeUnmount(() => responses.fill(''))
</script>

<template>
  <StandaloneDialog
    :title="t(trust ? 'bastion.trust_title' : 'bastion.auth_title')"
    cls="bastion-challenge-dialog"
    @close="answer(false)"
  >
    <div class="bastion-challenge">
      <p>{{ t('bastion.' + challenge.role) }} · {{ challenge.endpoint }}</p>
      <p class="note">
        {{ trust ? t('bastion.trust_note') : textOf(challenge.instructions) || t('bastion.mfa_note') }}
      </p>
      <code v-if="trust" class="bastion-fingerprint">{{ challenge.fingerprint }}</code>
      <template v-else>
        <label v-for="(prompt, index) in challenge.prompts ?? []" :key="index">
          {{ textOf(prompt.prompt) }}
          <input v-model="responses[index]" :type="prompt.echo ? 'text' : 'password'" autocomplete="off" />
        </label>
      </template>
      <p class="note">{{ t('bastion.expires') }}</p>
      <div class="btns">
        <button type="button" @click="answer(false)">{{ t('btn.cancel') }}</button>
        <button type="button" class="primary" @click="answer(true)">
          {{ t(trust ? 'bastion.trust_accept' : 'bastion.continue') }}
        </button>
      </div>
    </div>
  </StandaloneDialog>
</template>
