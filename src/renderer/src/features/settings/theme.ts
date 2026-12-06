// Themes: their two colors (the swatch of the menu) and their application to the page.
import type { ThemeId } from '@shared/settings/types'

export const THEMES: Record<ThemeId, readonly [string, string]> = {
  system: ['#ffffff', '#16171d'],
  light: ['#4f6bff', '#19c3d6'],
  lavender: ['#7c5cff', '#c25cf0'],
  sand: ['#d2691e', '#e3a33a'],
  mint: ['#0e9f74', '#13b3c4'],
  dark: ['#6d8bff', '#22d3c5'],
  nebula: ['#a98bff', '#e3a1ff'],
  midnight: ['#3ea6ff', '#7c5cff'],
  dracula: ['#bd93f9', '#ff79c6'],
  forest: ['#34d399', '#a3e635'],
  sunset: ['#ff7a59', '#ffc46b'],
}

export const THEME_IDS = Object.keys(THEMES) as ThemeId[]

const darkScheme = matchMedia('(prefers-color-scheme: dark)')

/** The theme the page shows: 'system' follows the system's light or dark mode. */
export const shownTheme = (theme: string): string => {
  if (theme !== 'system') return theme
  return darkScheme.matches ? 'dark' : 'light'
}

export function applyTheme(theme: string): void {
  document.documentElement.dataset.theme = shownTheme(theme)
}

/** Calls back when the system switches between light and dark. */
export function onSystemSchemeChange(callback: () => void): void {
  darkScheme.addEventListener('change', callback)
}

/** The colors of the terminal, read from the theme's CSS variables. */
export function terminalColors(): {
  background: string
  foreground: string
  cursor: string
  selectionBackground: string
} {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string) => style.getPropertyValue(name).trim()
  return {
    background: read('--term-bg'),
    foreground: read('--term-fg'),
    cursor: read('--accent'),
    selectionBackground: read('--sel'),
  }
}
