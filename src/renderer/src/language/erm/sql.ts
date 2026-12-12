import type { ModelDocument, ModelEdge, ModelNode, NodeId } from '../../model/types'
import {
  ENTITY,
  PARTICIPATION,
  WEAK_ENTITY,
  WEAK_RELATIONSHIP,
  attributesOf,
  entitySideOf,
  isEntity,
  isRelationship,
  maxOf,
  minOf,
  participationsOf
} from './rules'

/**
 * Deriving a relational schema from the ERM.
 *
 * The classic translation as taught in every database course: entities
 * become tables, 1:n relationships become foreign keys, n:m relationships
 * become tables of their own, and so do multivalued attributes.
 *
 * Foreign keys are added afterwards instead of being written into the table
 * definition -- otherwise the order of the tables would have to be right,
 * and with mutual references there would be no valid one at all.
 */

export interface SqlExport {
  sql: string
  warnings: string[]
}

const UMLAUTS: Record<string, string> = {
  ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'ae', Ö: 'oe', Ü: 'ue', ß: 'ss'
}

/** Turns a display name into a usable SQL identifier. */
export function identifier(name: string, fallback = 'unnamed'): string {
  const replaced = name.replace(/[äöüÄÖÜß]/g, (z) => UMLAUTS[z] ?? z)
  const clean = replaced
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (clean === '') return fallback
  return /^[0-9]/.test(clean) ? `t_${clean}` : clean
}

function nameOf(node: ModelNode, fallback: string): string {
  const value = node.attrs['name']
  return typeof value === 'string' && value.trim() !== '' ? value : fallback
}

function datatypeOf(attr: ModelNode): string {
  const value = attr.attrs['datatype']
  return typeof value === 'string' && value.trim() !== '' ? value : 'VARCHAR(255)'
}

interface Table {
  name: string
  columns: string[]
  primary: string[]
}

interface ForeignKey {
  table: string
  columns: string[]
  targetTable: string
  targetColumns: string[]
  unique: boolean
}

export function documentToSql(doc: ModelDocument, title: string): SqlExport {
  const warnings: string[] = []
  const tables: Table[] = []
  const foreignKeys: ForeignKey[] = []
  const additions: string[] = []

  const entities = doc.nodeOrder.map((id) => doc.nodes[id]!).filter((n) => isEntity(n.type))
  if (entities.length === 0) {
    return { sql: `-- ${title}\n-- The model contains no entities.\n`, warnings }
  }

  const tableName = new Map<NodeId, string>()
  const assigned = new Set<string>()
  for (const e of entities) {
    let name = identifier(nameOf(e, 'entity'))
    // Identical names would otherwise silently overwrite each other.
    let n = 2
    while (assigned.has(name)) name = `${identifier(nameOf(e, 'entity'))}_${n++}`
    assigned.add(name)
    tableName.set(e.id, name)
  }

  /** Key columns of an entity -- without those of the owner. */
  const ownKeys = new Map<NodeId, { column: string; type: string }[]>()
  /**
   * Multivalued attributes only become tables afterwards: their foreign key
   * has to take over the *actual* key of the owner, and that is only fixed
   * once the owner's table is complete -- including an added technical column
   * if needed.
   */
  const multivaluedAttrs: { owner: NodeId; table: string; column: string; type: string; display: string }[] = []

  // --- Entity tables ---
  for (const e of entities) {
    const table = tableName.get(e.id)!
    const attribute = attributesOf(doc, e.id)
    const columns: string[] = []
    const primary: string[] = []
    const key: { column: string; type: string }[] = []

    for (const attr of attribute) {
      const column = identifier(nameOf(attr, 'attribute'), 'attribute')
      const type = datatypeOf(attr)

      if (attr.attrs['derived'] === true) {
        warnings.push(
          `“${nameOf(attr, column)}” is derived and is not created as a column — derived values belong in a view.`
        )
        continue
      }

      if (attr.attrs['multi'] === true) {
        // Multivalued attributes do not fit into a column; they get a table of
        // their own. It is created further down once the owner's key is fixed.
        multivaluedAttrs.push({ owner: e.id, table, column, type, display: nameOf(attr, column) })
        continue
      }

      const keyAttribute = attr.attrs['key'] === true
      columns.push(`  ${column} ${type}${keyAttribute ? ' NOT NULL' : ''}`)
      if (keyAttribute) {
        primary.push(column)
        key.push({ column, type })
      }
    }

    ownKeys.set(e.id, key)

    if (primary.length === 0) {
      // Without a key the table could not be addressed; a technical key is the
      // usual workaround -- but it is reported.
      columns.unshift(`  id INTEGER NOT NULL`)
      primary.push('id')
      ownKeys.set(e.id, [{ column: 'id', type: 'INTEGER' }])
      warnings.push(
        `“${nameOf(e, table)}” has no key attribute — a technical column “id” was added.`
      )
    }

    tables.push({ name: table, columns, primary })
  }

  // --- Multivalued attributes: own table with a real foreign key ---
  for (const m of multivaluedAttrs) {
    const key = ownKeys.get(m.owner) ?? []
    const name = `${m.table}_${m.column}`
    const refs = key.map((k) => ({ column: `${m.table}_${k.column}`, type: k.type }))
    const columns = [
      ...refs.map((v) => `  ${v.column} ${v.type} NOT NULL`),
      `  ${m.column} ${m.type} NOT NULL`
    ]
    tables.push({
      name,
      columns,
      primary: [...refs.map((v) => v.column), m.column]
    })
    foreignKeys.push({
      table: name,
      columns: refs.map((v) => v.column),
      targetTable: m.table,
      targetColumns: key.map((k) => k.column),
      unique: false
    })
  }

  // --- Weak entities inherit the key of their owner ---
  for (const e of entities) {
    if (e.type !== WEAK_ENTITY) continue
    const table = tableName.get(e.id)!
    const identifying = doc.edgeOrder
      .map((id) => doc.edges[id]!)
      .find(
        (edge) =>
          edge.type === PARTICIPATION &&
          (edge.source === e.id || edge.target === e.id) &&
          doc.nodes[edge.source === e.id ? edge.target : edge.source]?.type === WEAK_RELATIONSHIP
      )
    const relationship = identifying
      ? doc.nodes[identifying.source === e.id ? identifying.target : identifying.source]
      : undefined
    const owner = relationship
      ? participationsOf(doc, relationship.id)
          .map((k) => entitySideOf(doc, k))
          .find((n) => n && n.id !== e.id && n.type === ENTITY)
      : undefined

    if (!owner) {
      warnings.push(
        `“${nameOf(e, table)}” is weak but has no identifying relationship — the key stays incomplete.`
      )
      continue
    }

    const target = tableName.get(owner.id)!
    const tab = tables.find((t) => t.name === table)!
    const adopted = (ownKeys.get(owner.id) ?? []).map((k) => ({
      column: `${target}_${k.column}`,
      type: k.type
    }))
    for (const k of adopted) tab.columns.unshift(`  ${k.column} ${k.type} NOT NULL`)
    tab.primary = [...adopted.map((k) => k.column), ...tab.primary]
    foreignKeys.push({
      table,
      columns: adopted.map((k) => k.column),
      targetTable: target,
      targetColumns: (ownKeys.get(owner.id) ?? []).map((k) => k.column),
      unique: false
    })
  }

  // --- Relationships ---
  for (const id of doc.nodeOrder) {
    const relationship = doc.nodes[id]!
    if (!isRelationship(relationship.type)) continue
    // Identifying relationships have already been resolved above.
    if (relationship.type === WEAK_RELATIONSHIP) continue

    const participations = participationsOf(doc, relationship.id)
    const sides = participations
      .map((edge) => ({ edge, entity: entitySideOf(doc, edge) }))
      .filter((s): s is { edge: ModelEdge; entity: ModelNode } => s.entity !== undefined)

    if (sides.length < 2) {
      warnings.push(`The relationship “${nameOf(relationship, 'relationship')}” has fewer than two participants.`)
      continue
    }

    const relationshipAttributes = attributesOf(doc, relationship.id)
    const oneSides = sides.filter((s) => maxOf(s.edge) === 1)

    // 1:n -- the foreign key belongs on the side that takes part at most once.
    // The same holds for 1:1, additionally unique.
    if (sides.length === 2 && oneSides.length >= 1) {
      const host = oneSides[0]!
      const opposite = sides.find((s) => s !== host)!
      const table = tableName.get(host.entity.id)!
      const target = tableName.get(opposite.entity.id)!
      const targetKey = ownKeys.get(opposite.entity.id) ?? []
      const columns = targetKey.map((k) => `${target}_${k.column}`)
      const mandatory = minOf(host.edge) === 1

      const tab = tables.find((t) => t.name === table)!
      targetKey.forEach((k, i) => {
        tab.columns.push(`  ${columns[i]} ${k.type}${mandatory ? ' NOT NULL' : ''}`)
      })
      for (const attr of relationshipAttributes) {
        tab.columns.push(`  ${identifier(nameOf(attr, 'attribute'))} ${datatypeOf(attr)}`)
      }

      foreignKeys.push({
        table,
        columns,
        targetTable: target,
        targetColumns: targetKey.map((k) => k.column),
        unique: oneSides.length === 2
      })
      continue
    }

    // n:m and n-ary relationships get a table of their own.
    const name = identifier(nameOf(relationship, 'relationship'), 'relationship')
    const columns: string[] = []
    const primary: string[] = []
    for (const side of sides) {
      const target = tableName.get(side.entity.id)!
      for (const k of ownKeys.get(side.entity.id) ?? []) {
        const column = `${target}_${k.column}`
        columns.push(`  ${column} ${k.type} NOT NULL`)
        primary.push(column)
      }
      foreignKeys.push({
        table: name,
        columns: (ownKeys.get(side.entity.id) ?? []).map((k) => `${target}_${k.column}`),
        targetTable: target,
        targetColumns: (ownKeys.get(side.entity.id) ?? []).map((k) => k.column),
        unique: false
      })
    }
    for (const attr of relationshipAttributes) {
      columns.push(`  ${identifier(nameOf(attr, 'attribute'))} ${datatypeOf(attr)}`)
    }
    tables.push({ name, columns, primary })
  }

  // --- Output ----
  const parts: string[] = [
    `-- ${title}`,
    `-- Generated from the entity-relationship model.`,
    ''
  ]

  for (const t of tables) {
    const lines = [...t.columns]
    if (t.primary.length > 0) lines.push(`  PRIMARY KEY (${t.primary.join(', ')})`)
    parts.push(`CREATE TABLE ${t.name} (\n${lines.join(',\n')}\n);`, '')
  }

  for (const n of additions) parts.push(n, '')

  if (foreignKeys.length > 0) {
    parts.push('-- Foreign keys')
    for (const [i, fk] of foreignKeys.entries()) {
      if (fk.columns.length === 0) continue
      parts.push(
        `ALTER TABLE ${fk.table} ADD CONSTRAINT fk_${fk.table}_${i + 1} ` +
          `FOREIGN KEY (${fk.columns.join(', ')}) REFERENCES ${fk.targetTable} (${fk.targetColumns.join(', ')});`
      )
      if (fk.unique) {
        parts.push(`ALTER TABLE ${fk.table} ADD CONSTRAINT uq_${fk.table}_${i + 1} UNIQUE (${fk.columns.join(', ')});`)
      }
    }
    parts.push('')
  }

  return { sql: `${parts.join('\n').trimEnd()}\n`, warnings }
}
