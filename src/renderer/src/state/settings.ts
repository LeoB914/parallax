import { useCallback, useEffect, useState } from 'react'
import type { LanguageId } from './languages'

/**
 * UI settings.
 *
 * The main process is the store; this is only the view of it. On write the
 * complete state always goes across -- that saves merging in two places.
 */

export type ThemeSetting = 'system' | 'light' | 'dark'

export const TINTS = [
  { key: 'neutral', label: 'Neutral', css: 'var(--tint-neutral)' },
  { key: 'blue', label: 'Blue', css: 'var(--tint-blue)' },
  { key: 'green', label: 'Green', css: 'var(--tint-green)' },
  { key: 'yellow', label: 'Yellow', css: 'var(--tint-yellow)' },
  { key: 'red', label: 'Red', css: 'var(--tint-red)' },
  { key: 'purple', label: 'Purple', css: 'var(--tint-purple)' }
] as const

export type TintKey = (typeof TINTS)[number]['key']

export const BASE_SHAPES = [
  { key: 'rect', label: 'Rectangle' },
  { key: 'roundRect', label: 'Rounded' },
  { key: 'circle', label: 'Circle' },
  { key: 'diamond', label: 'Diamond' },
  { key: 'hexagon', label: 'Hexagon' }
] as const

export type BaseShape = (typeof BASE_SHAPES)[number]['key']

/**
 * A user-defined element.
 *
 * Meant for the case where a notation is extended in everyday use by a
 * symbol the specification does not know -- an in-house gateway type, for
 * example. Such elements are excluded from semantic validation: the tool
 * cannot know their meaning.
 */
export interface CustomElement {
  id: string
  language: LanguageId
  label: string
  base: BaseShape
  width: number
  height: number
  tint: TintKey
  labelPlacement: 'inside' | 'below'
}

export interface Settings {
  version: number
  theme: ThemeSetting
  grid: { visible: boolean; snap: boolean; size: number }
  /** Width of the two sidebars in pixels. */
  panels: { palette: number; inspector: number }
  customElements: CustomElement[]
  /** Has an AI program ever been connected? Then the setup belongs in the settings. */
  aiConnected: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  theme: 'system',
  grid: { visible: true, snap: true, size: 10 },
  panels: { palette: 232, inspector: 272 },
  customElements: [],
  aiConnected: false
}

export const GRID_SIZES = [5, 10, 20, 25] as const

/** Limits for the width of the sidebars. */
export const PANEL_LIMITS = {
  palette: { min: 180, max: 460, default: 232 },
  inspector: { min: 220, max: 520, default: 272 }
} as const

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let aborted = false
    void window.desktop?.readSettings().then((raw) => {
      if (aborted) return
      setSettings({ ...DEFAULT_SETTINGS, ...(raw as Partial<Settings>) })
      setLoaded(true)
    })
    return () => {
      aborted = true
    }
  }, [])

  const update = useCallback((partial: Partial<Settings>) => {
    setSettings((before) => {
      const fresh = { ...before, ...partial }
      // Save immediately: settings should not need a save step of their own.
      void window.desktop?.writeSettings(fresh)
      return fresh
    })
  }, [])

  return { settings, update, loaded }
}

/** Id for a new user-defined element. */
export function newCustomId(): string {
  return `c${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
}

export const CUSTOM_PREFIX = 'custom:'
export const isCustomType = (type: string): boolean => type.startsWith(CUSTOM_PREFIX)
