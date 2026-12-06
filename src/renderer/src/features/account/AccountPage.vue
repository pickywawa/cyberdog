<script setup lang="ts">
// Settings › Account: sign in or create an account, enter the code e-mailed, then the teams of the user.
import { computed, onMounted, ref } from 'vue'
import { t } from '../../i18n'
import { confirmChoice } from '../../ui/dialogs/ask'
import { useAccount } from '../workspace/account-store'
import { signInErrorKey, teamErrorKey } from './account-errors'
import { deleteAccount, signOut } from './account-session'
import CodeForm from './CodeForm.vue'
import SignInForm from './SignInForm.vue'
import TeamsSection from './TeamsSection.vue'

const account = useAccount()
const state = computed(() => account.account)
const busy = ref(false)
const message = ref('')
const notice = ref('')

/** one request at a time; its error (or the notice given) is shown under the form */
async function run(work: () => Promise<void>, done = '', errorKey = signInErrorKey): Promise<void> {
  if (busy.value) return
  busy.value = true
  message.value = notice.value = ''
  try {
    await work()
    notice.value = done
  } catch (error) {
    message.value = t(errorKey(error))
  } finally {
    busy.value = false
  }
}

async function removeAccount(): Promise<void> {
  const text = t('account.delete_confirm', { email: state.value.email ?? '' })
  if (busy.value || !(await confirmChoice(t('account.delete'), text, t('account.delete'), t('btn.cancel')))) return
  await run(deleteAccount, t('account.deleted'), teamErrorKey)
}

onMounted(() => void account.load())
</script>

<template>
  <div class="account-settings">
    <div class="account-content">
      <template v-if="state.signedIn">
        <div class="account-identity" role="status">
          <strong>{{ t('account.signed_in') }}</strong>
          <span>{{ state.email }}</span>
          <button type="button" class="chip" :disabled="busy" @click="run(signOut)">{{ t('account.sign_out') }}</button>
          <button type="button" class="chip danger" :disabled="busy" @click="removeAccount">
            {{ t('account.delete') }}
          </button>
        </div>
        <TeamsSection />
      </template>
      <CodeForm
        v-else-if="state.pending"
        :busy
        :kind="state.pending.kind"
        :email="state.pending.email"
        @run="(work, done) => run(work, done)"
      />
      <SignInForm v-else :busy :configured="state.configured !== false" @run="work => run(work)" />
    </div>
    <p v-if="notice" class="dim" role="status">{{ notice }}</p>
    <p v-if="message" class="err" role="alert">{{ message }}</p>
  </div>
</template>
