<script setup lang="ts">
// The server type: cards for the main ones, the others in the menu of "Other". A saved server keeps its type.
import { computed, ref } from 'vue'
import AppIcon from '../../ui/AppIcon.vue'
import { editorText } from './editor-texts'
import { PRIMARY_SERVER_TYPES, SERVER_TYPE_ICONS, SHORT_TYPE_LABELS } from './server-types'
import { serverTypeOptions } from './storage-fields'

defineProps<{ locked: boolean }>()
const type = defineModel<string>({ required: true })
const menuOpen = ref(false)

const all = serverTypeOptions()
const primary = all.filter(([value]) => PRIMARY_SERVER_TYPES.includes(value))
const others = all.filter(([value]) => !PRIMARY_SERVER_TYPES.includes(value))
const otherChosen = computed(() => others.find(([value]) => value === type.value))

function choose(value: string): void {
  menuOpen.value = false
  type.value = value
}
</script>

<template>
  <div class="se-field">
    <span class="se-label">{{ editorText('serverType') }}</span>
    <div class="se-types" role="radiogroup" :aria-label="editorText('serverType')">
      <button
        v-for="[value, label] in primary"
        :key="value"
        type="button"
        class="se-type"
        role="radio"
        :title="label"
        :data-type="value"
        :aria-checked="type === value"
        :disabled="locked && type !== value"
        @click="locked || choose(value)"
      >
        <span class="se-type-ic"><AppIcon :name="SERVER_TYPE_ICONS[value] ?? 'server'" /></span>
        <span class="se-type-label">{{ SHORT_TYPE_LABELS[value] ?? label }}</span>
        <span class="se-type-check"><AppIcon name="check" /></span>
      </button>
      <div v-if="others.length" class="se-type-more">
        <button
          type="button"
          class="se-type se-type-other"
          role="radio"
          aria-haspopup="menu"
          :aria-checked="!!otherChosen"
          :disabled="locked && !otherChosen"
          @click="locked || (menuOpen = !menuOpen)"
        >
          <span class="se-type-ic"
            ><AppIcon :name="otherChosen ? (SERVER_TYPE_ICONS[type] ?? 'cloud') : 'more'"
          /></span>
          <span class="se-type-label">
            {{ otherChosen ? otherChosen[1] : editorText('otherType') }}
            <span v-if="!locked" class="se-chev"><AppIcon name="chevron-down" /></span>
          </span>
          <span class="se-type-check"><AppIcon name="check" /></span>
        </button>
        <div v-show="menuOpen" class="se-type-menu" role="menu">
          <button v-for="[value, label] in others" :key="value" type="button" role="menuitem" @click="choose(value)">
            <span><AppIcon :name="SERVER_TYPE_ICONS[value] ?? 'cloud'" /></span><span>{{ label }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
