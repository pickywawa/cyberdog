<script setup lang="ts">
// The path of a pane: each folder is a button (go there, drop files on it, right-click for more). A click on an empty
// area, Cmd/Ctrl+L or the last folder turns it into a field to type a path. When the path is too long, the first
// folders fold into "…" (a menu lists them).
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { openMenu, openMenuAt } from '../../ui/menu/menu'
import { explorerHooks } from './explorer-hooks'
import { dragOverFolder, dropFiles, dropKey, dropTarget, leaveFolder } from './file-drag'
import { pathSteps } from './file-format'
import { crumbMenu } from './file-menu'
import { loadPane, setBox, toggleBox, type Pane } from './pane'

const props = defineProps<{ pane: Pane }>()

const crumbs = ref<HTMLElement>()
const input = ref<HTMLInputElement>()
const typed = ref('')
/** the folders folded into "…" (from the first) */
const folded = ref(0)
const tight = ref(false)

const steps = computed(() => (props.pane.path ? pathSteps(props.pane.path) : []))
const label = (path: string) => (path === '/' ? '/' : path.slice(path.lastIndexOf('/') + 1))
const go = (path: string) => loadPane(props.pane, path, { known: true })

/** the path becomes a field to type in (also from Cmd/Ctrl+L) */
const editPath = (): void => setBox(props.pane, 'editingPath', true)

async function showField(): Promise<void> {
  typed.value = props.pane.path
  await nextTick()
  input.value?.focus()
  input.value?.select()
}

function done(): void {
  setBox(props.pane, 'editingPath', false)
  input.value?.blur()
}

function submit(): void {
  void loadPane(props.pane, typed.value.trim())
  done()
}

const crumbClass = (path: string, last: boolean) => ({
  current: last,
  'drop-into': dropTarget.value === dropKey(props.pane, path),
})

/** go there (the last folder: type a path), its menu, files dropped on it */
const crumbEvents = (path: string, last: boolean) => ({
  click: (event: MouseEvent) => {
    event.stopPropagation()
    if (last) editPath()
    else void go(path)
  },
  contextmenu: (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    openMenu(event.clientX, event.clientY, crumbMenu(props.pane, path, editPath))
  },
  dragover: (event: DragEvent) => dragOverFolder(props.pane, event, path),
  dragleave: () => leaveFolder(props.pane, path),
  drop: (event: DragEvent) => dropFiles(props.pane, event, path),
})

function foldedMenu(event: MouseEvent): void {
  const items = steps.value
    .slice(1, folded.value + 1)
    .map(path => ({ label: path, icon: 'folder', run: () => void go(path) }))
  openMenuAt(event.currentTarget as Element, items)
}

const overflowing = () => !!crumbs.value && crumbs.value.scrollWidth > crumbs.value.clientWidth

/** folds the first folders until the path fits */
async function fit(): Promise<void> {
  folded.value = 0
  tight.value = false
  await nextTick()
  while (overflowing() && folded.value < steps.value.length - 2) {
    folded.value++
    await nextTick()
  }
  tight.value = overflowing()
}

const observer = new ResizeObserver(() => void fit())
onMounted(() => crumbs.value && observer.observe(crumbs.value))
onBeforeUnmount(() => observer.disconnect())
watch(() => props.pane.path, fit)
watch(
  () => props.pane.boxes.editingPath,
  editing => editing && void showField(),
)
</script>

<template>
  <div class="pathbox" :class="{ editing: pane.boxes.editingPath }">
    <div
      ref="crumbs"
      class="crumbs"
      :class="{ tight }"
      :title="t('crumbs.hint')"
      data-testid="path-crumbs"
      @click.self="editPath"
    >
      <template v-if="steps.length">
        <button
          type="button"
          class="crumb"
          :class="crumbClass(steps[0] ?? '/', steps.length === 1)"
          title="/"
          v-on="crumbEvents('/', steps.length === 1)"
        >
          /
        </button>
        <button v-show="folded" type="button" class="crumb more" :title="t('crumbs.more')" @click.stop="foldedMenu">
          …
        </button>
        <span v-for="(path, index) in steps.slice(1)" v-show="index >= folded" :key="path" class="crumb-group">
          <span class="crumb-sep">›</span>
          <button
            type="button"
            class="crumb"
            :class="crumbClass(path, index === steps.length - 2)"
            :title="path"
            v-on="crumbEvents(path, index === steps.length - 2)"
          >
            {{ label(path) }}
          </button>
        </span>
      </template>
    </div>
    <input
      ref="input"
      v-model="typed"
      class="path"
      spellcheck="false"
      data-testid="path-input"
      @keydown.enter="submit"
      @keydown.escape="done"
      @blur="setBox(pane, 'editingPath', false)"
    />
    <component :is="explorerHooks.pathBadge" v-if="explorerHooks.pathBadge" :pane="pane" />
    <button
      v-if="!pane.local"
      class="ib pbtn js-paths-btn"
      :class="{ on: pane.boxes.paths }"
      :title="t('paths.title')"
      @click="toggleBox(pane, 'paths')"
    >
      <AppIcon name="bookmark" />
    </button>
  </div>
</template>
