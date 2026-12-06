<script setup lang="ts">
// A line of the release notes: text, bold, code, and links opened in the browser.
import { api } from '../../services/api'
import { toastError } from '../../ui/toast'
import type { TextPart } from './changelog-text'

defineProps<{ parts: TextPart[] }>()

const open = (url: string) => api.invoke('link:open', url).catch(toastError)
</script>

<template>
  <template v-for="(part, index) in parts" :key="index">
    <template v-if="part.kind === 'text'">{{ part.text }}</template>
    <b v-else-if="part.kind === 'bold'"><ReleaseText :parts="part.parts" /></b>
    <code v-else-if="part.kind === 'code'">{{ part.text }}</code>
    <a v-else :href="part.url" @click.prevent="open(part.url)">{{ part.text }}</a>
  </template>
</template>
