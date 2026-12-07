// The SSH keys found on this computer, the one chosen, and what Cyberdog knows of it.
import type { PrivateKeyInfo } from '@shared/ops/types'
import { computed, ref } from 'vue'
import { api } from '../../services/api'
import { errorText } from '../../ui/errors'
import { STORED_KEY, type EditorState } from './editor-state'
import { editorText } from './editor-texts'

export const BROWSE_KEY = '__browse__'

const keyTypeLabel = (type?: string): string =>
  String(type || 'SSH')
    .replace(/^ssh-/, '')
    .replace(/^ecdsa-sha2-.*/, 'ECDSA')
    .toUpperCase()

export function useKeys(state: EditorState, hasStoredKey: boolean, onError: (message: string) => void) {
  const keys = ref<PrivateKeyInfo[]>([])

  void api
    .invoke('keys:available')
    .then(list => (keys.value = list))
    .catch(() => {})

  const chosen = computed(() => keys.value.find(key => key.path === state.key))

  const options = computed(() => {
    const list = [{ value: '', label: editorText('chooseKey') }]
    if (hasStoredKey) list.push({ value: STORED_KEY, label: editorText('storedKey') })
    list.push(...keys.value.map(key => ({ value: key.path, label: key.label ?? key.path })))
    if (state.key && state.key !== STORED_KEY && !keys.value.some(key => key.path === state.key))
      list.push({ value: state.key, label: state.key })
    return [...list, { value: BROWSE_KEY, label: '＋ ' + editorText('browseKey') }]
  })

  /** null when there is nothing to say */
  const status = computed(() => {
    if (state.authMode !== 'key') return null
    if (state.key === STORED_KEY) return { warn: false, text: editorText('storedKey') }
    const key = chosen.value
    if (!key) return null
    const text = editorText(key.encrypted ? 'keyEncrypted' : 'keyValid').replace('{type}', keyTypeLabel(key.type))
    return { warn: !!key.encrypted, text }
  })

  async function browse(): Promise<void> {
    try {
      const key = await api.invoke('keys:choose')
      if (!key) return
      keys.value = [...keys.value.filter(k => k.path !== key.path), key]
      state.key = key.path
    } catch (error) {
      onError(errorText(error))
    }
  }

  /** the choice of the select: "Choose a file…" opens the system dialog and keeps the current key meanwhile */
  function select(value: string): void {
    if (value === BROWSE_KEY) void browse()
    else state.key = value
  }

  return { keys, chosen, options, status, browse, select }
}

export type Keys = ReturnType<typeof useKeys>
