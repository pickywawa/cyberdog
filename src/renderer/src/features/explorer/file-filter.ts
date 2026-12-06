// One filter for every explorer (names to hide, hidden files), remembered on this computer.
import { reactive, watch } from 'vue'
import * as fileTools from '@shared/files/file-tools'
import type { FileFilter } from '@shared/files/file-tools'

const KEY = 'cyberdog.filter'

function stored(): FileFilter {
  const fallback: FileFilter = { enabled: false, patterns: '', dotfiles: false }
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return fallback
  }
}

export const fileFilter = reactive<FileFilter>(stored())

watch(fileFilter, value => {
  try {
    localStorage.setItem(KEY, JSON.stringify(value))
  } catch {
    // a full storage only loses the filter
  }
})

/** the filter hides something */
export const filterActive = (): boolean => fileTools.active(fileFilter)

export const filtered = <T extends { name: string }>(entries: readonly T[]): T[] => fileTools.apply(entries, fileFilter)
