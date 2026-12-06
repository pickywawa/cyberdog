<script setup lang="ts">
// The SQL editor (or Redis commands): the database to run in, read only (on by default: writes are refused, and
// asked first when it is off), Run (⌘↵; the part selected runs alone), and the results below.
import type { DbInstance } from '@shared/ops/types'
import { computed, markRaw, onBeforeUnmount, onMounted, ref } from 'vue'
import { t } from '../../i18n'
import { databaseTools } from '../../services/shared-modules'
import AppIcon from '../../ui/AppIcon.vue'
import { loadMonaco, type CodeEditor } from '../editor/monaco'
import { useSettings } from '../settings/settings-store'
import type { ServerSession } from '../server-tab/server-session'
import { runScript } from './db-actions'
import { defaultDatabase } from './db-format'
import { setSqlOption, type InstanceState } from './db-store'
import DbResults from './DbResults.vue'

const props = defineProps<{ session: ServerSession; instance: DbInstance; state: InstanceState }>()

const sql = computed(() => props.state.sql)
const redis = computed(() => props.instance.engine === 'redis')
const host = ref<HTMLElement>()
/** Monaco could not load: a plain text field */
const plain = ref(false)
let editor: CodeEditor | null = null

const names = computed(() => props.state.databases.value?.results[0]?.rows.map(row => row[0] ?? '') ?? [])
const databases = computed((): string[] => {
  if (!redis.value) return [...(props.instance.engine === 'mysql' ? [''] : []), ...names.value]
  const info = props.state.overview.value?.info
  return [...new Set(['0', ...(info ? databaseTools.keyspace(info).map(space => space.name) : [])])]
})
const dbLabel = (name: string): string => {
  if (redis.value) return 'db' + name
  return name || t('db.no_database')
}

if (!sql.value.db) setSqlOption(props.state, { db: redis.value ? '0' : defaultDatabase(props.instance, names.value) })

function run(): void {
  const selection = editor?.getSelection()
  const model = editor?.getModel()
  const part = selection && model && !selection.isEmpty() ? model.getValueInRange(selection) : sql.value.text
  void runScript(props.session, part)
}

const starter = (): string =>
  redis.value ? `# ${t('db.redis_hint')}\nINFO keyspace\nSCAN 0 MATCH * COUNT 20\n` : t('db.sql_hint')

onMounted(async () => {
  try {
    const monaco = await loadMonaco()
    if (!host.value) return
    const language = { redis: 'plaintext', mysql: 'mysql', postgres: 'pgsql' }[props.instance.engine]
    const created = monaco.editor.create(host.value, {
      value: sql.value.text || starter(),
      language,
      theme: 'cyberdog',
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: useSettings().settings.editorFontSize || 13,
      scrollBeyondLastLine: false,
      fontFamily: 'Menlo, Consolas, "Cascadia Mono", monospace',
      lineNumbersMinChars: 3,
      fixedOverflowWidgets: true,
    })
    editor = markRaw(created)
    created.onDidChangeModelContent(() => setSqlOption(props.state, { text: created.getValue() }))
    created.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, run)
    setSqlOption(props.state, { text: created.getValue() })
  } catch {
    plain.value = true
  }
})
onBeforeUnmount(() => editor?.dispose())

const onText = (event: Event) => setSqlOption(props.state, { text: (event.target as HTMLTextAreaElement).value })
const onDb = (event: Event) => setSqlOption(props.state, { db: (event.target as HTMLSelectElement).value })
const onReadOnly = (event: Event) => setSqlOption(props.state, { readOnly: (event.target as HTMLInputElement).checked })
</script>

<template>
  <div class="db-editor">
    <div class="db-ed-tools">
      <select class="lsel" :title="t(redis ? 'db.redis_db' : 'db.database')" :value="sql.db" @change="onDb">
        <option v-for="name in databases" :key="name" :value="name">{{ dbLabel(name) }}</option>
      </select>
      <label class="check db-ro" :class="{ off: !sql.readOnly }">
        <input type="checkbox" :checked="sql.readOnly" @change="onReadOnly" />
        <span>{{ t('db.read_only') }}</span>
      </label>
      <span class="grow"></span>
      <button class="primary" :disabled="sql.running" :title="t('db.run_hint')" data-testid="db-run" @click="run">
        <AppIcon name="play" /><span>{{ t('db.run') }}</span>
      </button>
    </div>
    <div ref="host" class="db-ed-host">
      <textarea
        v-if="plain"
        class="db-ed-text"
        spellcheck="false"
        :value="sql.text"
        @input="onText"
        @keydown.meta.enter="run"
        @keydown.ctrl.enter="run"
      ></textarea>
    </div>
    <div class="db-results">
      <div v-if="sql.running" class="msg small">{{ t('db.executing') }}</div>
      <div v-else-if="sql.error" class="msg small err db-err">{{ sql.error }}</div>
      <DbResults v-else-if="sql.results" :result="sql.results" :redis="redis" />
      <div v-else class="msg small dim">{{ t(sql.readOnly ? 'db.ro_note' : 'db.rw_note') }}</div>
    </div>
  </div>
</template>
