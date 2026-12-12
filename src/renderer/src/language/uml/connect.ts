import type { ModelDocument, ModelNode } from '../../model/types'
import type { ConnectVerdict } from '../types'
import {
  CONNECTOR,
  CREATE_MESSAGE,
  DELETE_MESSAGE,
  DEPLOY,
  EXTEND,
  INCLUDE,
  MESSAGE,
  TRANSITION,
  kindOf
} from './kinds'
import {
  ASSOCIATION,
  CLASS,
  DEPENDENCY,
  INTERFACE,
  NOTE,
  REALIZATION,
  canConnect as classRule,
  inferEdgeType as classSuggestion
} from './rules'
import { USE_CASE } from './shapes-more'

/**
 * Connection rules across all diagram types.
 *
 * Each type brings its own rules; where it is silent, those of the class
 * diagram apply. This deliberately lives in a file of its own: validation
 * needs the same decision as the canvas, and the two should not depend on
 * each other through the language pack.
 */
export function canConnect(
  doc: ModelDocument,
  source: ModelNode,
  target: ModelNode,
  edgeType: string
): ConnectVerdict {
  const own = kindOf(doc).connect?.(source, target, edgeType)
  return own ?? classRule(doc, source, target, edgeType)
}

/** Suggested connection type from both ends. */
export function inferEdgeType(doc: ModelDocument, source: ModelNode, target: ModelNode): string {
  if (source.type === NOTE || target.type === NOTE) return DEPENDENCY

  switch (kindOf(doc).key) {
    case 'sequence':
      // The common case is the synchronous call; reply, create and destroy are
      // chosen in the properties panel.
      return MESSAGE
    case 'state':
    case 'activity':
      return TRANSITION
    case 'usecase':
      // Between two use cases «include» is the most common case, otherwise the
      // plain association to the actor.
      return source.type === USE_CASE && target.type === USE_CASE ? INCLUDE : ASSOCIATION
    case 'component': {
      if (source.type === CLASS && target.type === INTERFACE) return REALIZATION
      return CONNECTOR
    }
    case 'deployment':
      return DEPLOY
    case 'object':
      return ASSOCIATION
    default:
      return classSuggestion(doc, source, target)
  }
}

/** Edges whose label is prefixed with a stereotype. */
export const STEREOTYPES: Record<string, string> = {
  [INCLUDE]: '«include»',
  [EXTEND]: '«extend»',
  [DEPLOY]: '«deploy»',
  [CREATE_MESSAGE]: '«create»',
  [DELETE_MESSAGE]: '«destroy»'
}
