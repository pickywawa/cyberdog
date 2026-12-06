<script setup lang="ts">
// A password with an eye to show it; it is hidden again each time the form changes (the field is created again).
import { ref } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'

defineProps<{ label: string; autocomplete: string; disabled: boolean }>()
const emit = defineEmits<{ enter: [] }>()
const value = defineModel<string>({ required: true })
const visible = ref(false)
</script>

<template>
  <label class="account-field"
    >{{ label }}
    <span class="password-wrap">
      <input
        v-model="value"
        :type="visible ? 'text' : 'password'"
        :autocomplete
        :placeholder="label"
        :aria-label="label"
        :disabled
        @keydown.enter.prevent="emit('enter')"
      />
      <button
        type="button"
        class="ib password-eye"
        :disabled
        :aria-pressed="visible"
        :aria-label="t(visible ? 'account.hide_password' : 'account.show_password')"
        :title="t(visible ? 'account.hide_password' : 'account.show_password')"
        @click="visible = !visible"
      >
        <AppIcon :name="visible ? 'eye-off' : 'eye'" />
      </button>
    </span>
  </label>
</template>
