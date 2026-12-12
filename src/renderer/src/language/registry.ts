import type { LanguageId } from '../state/languages'
import { bpmnPack } from './bpmn/index'
import { epcPack } from './epc/index'
import { ermPack } from './erm/index'
import { petriPack } from './petri/index'
import { umlPack } from './uml/index'
import type { LanguagePack } from './types'

/**
 * Registry of the available language packs.
 *
 * Adding another language means: write a pack and register it here. Nothing
 * changes in the core, the canvas or the UI for that.
 */
const PACKS: Partial<Record<LanguageId, LanguagePack>> = {
  bpmn: bpmnPack,
  epc: epcPack,
  petri: petriPack,
  erm: ermPack,
  uml: umlPack
}

export function packFor(language: LanguageId): LanguagePack {
  const pack = PACKS[language]
  if (!pack) throw new Error(`There is no language pack for ${language} yet`)
  return pack
}
