/** ⌘ on a Mac, Ctrl elsewhere: the key held to drag a selection on the player. */
export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')
export const QUOTE_KEY = IS_MAC ? '⌘' : 'Ctrl'

/** Unified connections are available in both desktop distributions. */
export const UNIFIED_AGENTS = true

export function platformShortcut(text: string, isMac = IS_MAC): string {
  if (isMac) return text
  return text.replace(/⌘V (?:或 |\/ )Ctrl\+V/g, 'Ctrl+V').replace(/Ctrl\/Cmd/g, 'Ctrl').replace(/⌘|\bCmd\b/g, 'Ctrl').replace(/⌥/g, 'Alt').replace(/⇧/g, 'Shift+')
}
export const deploymentAgentHint = (windows = typeof navigator !== 'undefined' && /Win/.test(navigator.platform || navigator.userAgent || '')) => windows ? 'Codex 等智能体' : 'Codex 或 Claude Code'
