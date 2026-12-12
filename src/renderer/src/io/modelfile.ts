import type { ModelDocument } from '../model/types'
import { LANGUAGES, type LanguageId } from '../state/languages'

/**
 * Our own file format.
 *
 * Plain JSON with a version number -- readable, versionable and openable
 * without a library. Important for a tool that keeps study and research
 * work: whoever opens the file in ten years should understand its content
 * even without this program.
 *
 * Exchange with other tools does not go through this but through BPMN 2.0
 * XML (see io/bpmn.ts).
 */

export const FILE_FORMAT = 'parallax'
/** Name and extension from before the rename -- such files still open. */
const LEGACY_FORMAT = 'modelling-suite'
export const LEGACY_EXTENSION = 'msuite'
export const FILE_VERSION = 1
export const FILE_EXTENSION = 'parallax'

export interface ModelFile {
  format: string
  version: number
  title: string
  language: LanguageId
  savedAt: string
  document: ModelDocument
}

export class FileFormatError extends Error {}

export function serialize(title: string, doc: ModelDocument, now = new Date()): string {
  const file: ModelFile = {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    title,
    language: doc.language,
    savedAt: now.toISOString(),
    document: doc
  }
  return `${JSON.stringify(file, null, 2)}\n`
}

const KNOWN_LANGUAGES = new Set(LANGUAGES.map((l) => l.id))

export function parse(text: string): { title: string; document: ModelDocument } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new FileFormatError('The file does not contain valid JSON')
  }

  if (typeof raw !== 'object' || raw === null) {
    throw new FileFormatError('The file does not contain a model')
  }
  const file = raw as Partial<ModelFile>

  if (file.format !== FILE_FORMAT && file.format !== LEGACY_FORMAT) {
    throw new FileFormatError('The file was not created by Parallax')
  }
  if (typeof file.version !== 'number' || file.version > FILE_VERSION) {
    throw new FileFormatError(
      `The file was created by a newer version of Parallax (format ${String(file.version)})`
    )
  }
  if (typeof file.language !== 'string' || !KNOWN_LANGUAGES.has(file.language as LanguageId)) {
    throw new FileFormatError(`Unknown modelling language: ${String(file.language)}`)
  }

  const doc = file.document
  if (
    typeof doc !== 'object' ||
    doc === null ||
    typeof doc.nodes !== 'object' ||
    typeof doc.edges !== 'object' ||
    !Array.isArray(doc.nodeOrder) ||
    !Array.isArray(doc.edgeOrder)
  ) {
    throw new FileFormatError('The model in the file is incomplete')
  }

  // Silently accepting orphaned references would be worse than a clear error
  // -- they later lead to edges pointing into nothing.
  for (const id of doc.edgeOrder) {
    const edge = doc.edges[id]
    if (!edge) throw new FileFormatError(`Edge ${id} is missing from the model`)
    if (!doc.nodes[edge.source] || !doc.nodes[edge.target]) {
      throw new FileFormatError(`Edge ${id} refers to a missing element`)
    }
  }
  for (const id of doc.nodeOrder) {
    if (!doc.nodes[id]) throw new FileFormatError(`Node ${id} is missing from the model`)
  }

  return {
    title: typeof file.title === 'string' && file.title.trim() !== '' ? file.title : 'Model',
    document: {
      ...doc,
      language: file.language as LanguageId,
      // Model properties -- ERM notation, UML diagram type. Older files do not
      // have them yet; without this line the field would be missing entirely.
      attrs: typeof doc.attrs === 'object' && doc.attrs !== null ? doc.attrs : {}
    }
  }
}

/** File name without invalid characters. */
export function safeFileName(title: string, extension: string): string {
  const clean = title.replace(/[/\\:*?"<>|]/g, '-').trim() || 'Model'
  return `${clean}.${extension}`
}
