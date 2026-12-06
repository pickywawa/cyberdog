<script setup lang="ts">
// What the cyberdog: lines of an action's output do, and how an action asks for values.
import { t } from '../../i18n'
import * as actionCommands from '@shared/actions/action-commands'

const ARGUMENTS: Record<string, string> = {
  download: ' /path/file',
  open: ' /path',
  terminal: ' [/path]',
  notify: ' text',
  url: ' https://…',
}
const FORM_LINES: Array<[string, string]> = [
  ['title', ' Title'],
  ['select', ' VAR|Label'],
  ['option', ' VAR|value|Label'],
  ['input', ' VAR|Label|default'],
  ['buttons', ' VAR|Question|Yes=yes|No=no'],
]
const EXAMPLE = [
  'if [ -z "$FILE" ]; then',
  '  echo "cyberdog:select FILE|Backup"',
  '  for f in /var/backups/*.tar.gz; do',
  '    echo "cyberdog:option FILE|$f|$(basename "$f")"',
  '  done',
  '  exit 0',
  'fi',
  'echo "cyberdog:download $FILE"',
].join('\n')
</script>

<template>
  <div class="qa-help">
    <p>{{ t('qa.help_intro') }}</p>
    <dl>
      <template v-for="name in actionCommands.COMMANDS" :key="name">
        <dt>
          <code>cyberdog:{{ name }}{{ ARGUMENTS[name] ?? '' }}</code>
        </dt>
        <dd>{{ t('qa.help_' + name) }}</dd>
      </template>
    </dl>
    <p class="dim">{{ t('qa.help_note') }}</p>
    <p>{{ t('qa.help_form_intro') }}</p>
    <dl>
      <template v-for="[name, syntax] in FORM_LINES" :key="name">
        <dt>
          <code>cyberdog:{{ name }}{{ syntax }}</code>
        </dt>
        <dd>{{ t('qa.help_' + name) }}</dd>
      </template>
    </dl>
    <pre>{{ '# ' + t('qa.help_example') + '\n' + EXAMPLE }}</pre>
  </div>
</template>
