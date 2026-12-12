import { beforeEach, describe, expect, it } from 'vitest'
import { execute } from '../../model/commands'
import { makeEdge, makeNode } from '../../model/edits'
import { resetIds } from '../../model/ids'
import { type Attrs, type ModelDocument, type ModelNode, emptyDocument } from '../../model/types'
import {
  ATTRIBUTE,
  ENTITY,
  HAS,
  PARTICIPATION,
  RELATIONSHIP,
  WEAK_ENTITY,
  WEAK_RELATIONSHIP,
  canConnect,
  cardinalityLabel,
  cardinalityMarkers,
  validate
} from './rules'
import { NOTATIONS } from './notations'
import { documentToSql, identifier } from './sql'

beforeEach(() => resetIds())

interface Builder {
  doc: ModelDocument
  add: (n: ModelNode) => ModelNode
  connect: (a: ModelNode, b: ModelNode, type: string, attrs?: Attrs) => void
}

function newBuilder(): Builder {
  const b: Builder = {
    doc: emptyDocument('erm'),
    add(n) {
      b.doc = execute(b.doc, { kind: 'createNode', node: n }).doc
      return n
    },
    connect(a, c, type, attrs) {
      b.doc = execute(b.doc, { kind: 'createEdge', edge: makeEdge(type, a.id, c.id, [], attrs ?? {}) }).doc
    }
  }
  return b
}

const node = (type: string, name: string, attrs: Attrs = {}): ModelNode =>
  makeNode({ type, x: 0, y: 0, width: 140, height: 60, attrs: { name, ...attrs } })

/** Department 1 —— n employee, with a relationship attribute and a multivalued attribute. */
function staffModel() {
  const b = newBuilder()
  const department = b.add(node(ENTITY, 'Department'))
  const employee = b.add(node(ENTITY, 'Employee'))
  const employs = b.add(node(RELATIONSHIP, 'employs'))

  const aNo = b.add(node(ATTRIBUTE, 'Department number', { key: true, datatype: 'INTEGER' }))
  const aName = b.add(node(ATTRIBUTE, 'Title'))
  const mNo = b.add(node(ATTRIBUTE, 'Employee number', { key: true, datatype: 'INTEGER' }))
  const mPhone = b.add(node(ATTRIBUTE, 'Phone', { multi: true, datatype: 'VARCHAR(50)' }))
  const mAlter = b.add(node(ATTRIBUTE, 'Age', { derived: true, datatype: 'INTEGER' }))
  const since = b.add(node(ATTRIBUTE, 'since', { datatype: 'DATE' }))

  b.connect(department, aNo, HAS)
  b.connect(department, aName, HAS)
  b.connect(employee, mNo, HAS)
  b.connect(employee, mPhone, HAS)
  b.connect(employee, mAlter, HAS)
  b.connect(employs, since, HAS)

  // Min-max reading: a department takes part in many relationships, an
  // employee in exactly one.
  b.connect(department, employs, PARTICIPATION, { min: 0, max: 'n' })
  b.connect(employee, employs, PARTICIPATION, { min: 1, max: 1 })

  return { ...b, department, employee, employs }
}

/** Student n —— m lecture. */
function lectureModel() {
  const b = newBuilder()
  const student = b.add(node(ENTITY, 'Student'))
  const lecture = b.add(node(ENTITY, 'Lecture'))
  const occupied = b.add(node(RELATIONSHIP, 'attends'))
  const sNo = b.add(node(ATTRIBUTE, 'Student number', { key: true, datatype: 'INTEGER' }))
  const vNo = b.add(node(ATTRIBUTE, 'Lecture number', { key: true, datatype: 'INTEGER' }))
  const note = b.add(node(ATTRIBUTE, 'Grade', { datatype: 'DECIMAL(10,2)' }))
  b.connect(student, sNo, HAS)
  b.connect(lecture, vNo, HAS)
  b.connect(occupied, note, HAS)
  b.connect(student, occupied, PARTICIPATION, { min: 0, max: 'n' })
  b.connect(lecture, occupied, PARTICIPATION, { min: 0, max: 'n' })
  return { ...b, student, lecture, occupied }
}

describe('connection rules', () => {
  it('connects entities only via a relationship', () => {
    const b = newBuilder()
    const a = b.add(node(ENTITY, 'A'))
    const c = b.add(node(ENTITY, 'B'))
    const verdict = canConnect(b.doc, a, c, PARTICIPATION)
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toMatch(/relationship/)
  })

  it('allows attributes on entities, relationships and other attributes', () => {
    const b = newBuilder()
    const e = b.add(node(ENTITY, 'E'))
    const r = b.add(node(RELATIONSHIP, 'R'))
    const a1 = b.add(node(ATTRIBUTE, 'A1'))
    const a2 = b.add(node(ATTRIBUTE, 'A2'))
    expect(canConnect(b.doc, e, a1, HAS).ok).toBe(true)
    expect(canConnect(b.doc, r, a1, HAS).ok).toBe(true)
    expect(canConnect(b.doc, a1, a2, HAS).ok).toBe(true)
  })
})

describe('three notations, one model', () => {
  // The heart of the matter: Chen reads "across", min-max reads "here".
  it('writes the own participation in min-max', () => {
    const m = staffModel()
    const edges = Object.values(m.doc.edges).filter((e) => e.type === PARTICIPATION)
    const atDepartment = edges.find((e) => e.source === m.department.id)!
    const atEmployee = edges.find((e) => e.source === m.employee.id)!
    expect(cardinalityLabel(m.doc, atDepartment, 'minmax')).toBe('(0,n)')
    expect(cardinalityLabel(m.doc, atEmployee, 'minmax')).toBe('(1,1)')
  })

  it('writes the opposite side in Chen — same value, other reading direction', () => {
    const m = staffModel()
    const edges = Object.values(m.doc.edges).filter((e) => e.type === PARTICIPATION)
    const atDepartment = edges.find((e) => e.source === m.department.id)!
    const atEmployee = edges.find((e) => e.source === m.employee.id)!
    // A department has n employees, an employee has 1 department.
    expect(cardinalityLabel(m.doc, atDepartment, 'chen')).toBe('1')
    expect(cardinalityLabel(m.doc, atEmployee, 'chen')).toBe('N')
  })

  it('writes the second side as M for n:m', () => {
    const m = lectureModel()
    const edges = Object.values(m.doc.edges).filter((e) => e.type === PARTICIPATION)
    expect(cardinalityLabel(m.doc, edges[0]!, 'chen')).toBe('N')
    expect(cardinalityLabel(m.doc, edges[1]!, 'chen')).toBe('M')
  })

  it('derives the crow’s foot symbols from the same value', () => {
    const m = staffModel()
    const edges = Object.values(m.doc.edges).filter((e) => e.type === PARTICIPATION)
    const atDepartment = edges.find((e) => e.source === m.department.id)!
    const atEmployee = edges.find((e) => e.source === m.employee.id)!
    // At the department: exactly one employee per relationship, mandatory.
    expect(cardinalityMarkers(m.doc, atDepartment, 'crowsfoot')).toEqual({ start: 'cf-one' })
    // At the employee: many, and the department takes part optionally.
    expect(cardinalityMarkers(m.doc, atEmployee, 'crowsfoot')).toEqual({ start: 'cf-many-opt' })
  })

  it('writes the same value as UML multiplicities', () => {
    const m = staffModel()
    const edges = Object.values(m.doc.edges).filter((e) => e.type === PARTICIPATION)
    const atDepartment = edges.find((e) => e.source === m.department.id)!
    const atEmployee = edges.find((e) => e.source === m.employee.id)!
    // A department has exactly one employee per relationship ...
    expect(cardinalityLabel(m.doc, atDepartment, 'uml')).toBe('1')
    // ... and an employee any number, at least none.
    expect(cardinalityLabel(m.doc, atEmployee, 'uml')).toBe('0..*')
  })

  it('the notation without cardinality leaves everything out', () => {
    const m = staffModel()
    const edge = Object.values(m.doc.edges).find((e) => e.type === PARTICIPATION)!
    expect(cardinalityLabel(m.doc, edge, 'none')).toBe('')
    expect(cardinalityMarkers(m.doc, edge, 'none')).toEqual({})
  })

  // The list is the actual point: another notation is an entry, not an
  // intervention in the canvas.
  it('answers both questions for every registered notation', () => {
    const m = staffModel()
    const edge = Object.values(m.doc.edges).find((e) => e.type === PARTICIPATION)!
    expect(NOTATIONS.length).toBeGreaterThanOrEqual(5)
    for (const n of NOTATIONS) {
      expect(typeof cardinalityLabel(m.doc, edge, n.key), n.key).toBe('string')
      expect(typeof cardinalityMarkers(m.doc, edge, n.key), n.key).toBe('object')
      expect(n.hint.length, n.key).toBeGreaterThan(10)
    }
  })

  it('falls back to the first notation for an unknown one instead of failing', () => {
    const m = staffModel()
    const edge = Object.values(m.doc.edges).find((e) => e.type === PARTICIPATION)!
    expect(cardinalityLabel(m.doc, edge, 'does-not-exist')).toBe(cardinalityLabel(m.doc, edge, 'chen'))
  })
})

describe('validation', () => {
  it('reports a relationship with only one participant', () => {
    const b = newBuilder()
    const e = b.add(node(ENTITY, 'E'))
    const r = b.add(node(RELATIONSHIP, 'R'))
    const a = b.add(node(ATTRIBUTE, 'A', { key: true }))
    b.connect(e, a, HAS)
    b.connect(e, r, PARTICIPATION)
    expect(validate(b.doc).some((p) => /at least two/.test(p.message))).toBe(true)
  })

  it('warns about entities without a key', () => {
    const b = newBuilder()
    const e = b.add(node(ENTITY, 'E'))
    const a = b.add(node(ATTRIBUTE, 'A'))
    b.connect(e, a, HAS)
    expect(validate(b.doc).some((p) => /key attribute/.test(p.message))).toBe(true)
  })

  it('requires an identifying relationship for weak entities', () => {
    const b = newBuilder()
    const strong = b.add(node(ENTITY, 'Building'))
    const weak = b.add(node(WEAK_ENTITY, 'Room'))
    const r = b.add(node(RELATIONSHIP, 'located in'))
    b.connect(strong, r, PARTICIPATION, { min: 1, max: 'n' })
    b.connect(weak, r, PARTICIPATION, { min: 1, max: 1 })
    expect(validate(b.doc).some((p) => /identifying relationship/.test(p.message))).toBe(true)

    // With an identifying relationship the error is gone.
    const b2 = newBuilder()
    const g = b2.add(node(ENTITY, 'Building'))
    const room = b2.add(node(WEAK_ENTITY, 'Room'))
    const weakRel = b2.add(node(WEAK_RELATIONSHIP, 'located in'))
    b2.connect(g, weakRel, PARTICIPATION, { min: 1, max: 'n' })
    b2.connect(room, weakRel, PARTICIPATION, { min: 1, max: 1 })
    expect(validate(b2.doc).some((p) => /identifying relationship/.test(p.message))).toBe(false)
  })

  it('accepts a clean model without errors', () => {
    expect(validate(staffModel().doc).filter((p) => p.severity === 'error')).toHaveLength(0)
  })
})

describe('SQL derivation', () => {
  it('turns entities into tables with a primary key', () => {
    const { sql } = documentToSql(staffModel().doc, 'Staff')
    expect(sql).toContain('CREATE TABLE department (')
    expect(sql).toContain('CREATE TABLE employee (')
    expect(sql).toContain('department_number INTEGER NOT NULL')
    expect(sql).toContain('PRIMARY KEY (department_number)')
  })

  it('puts the foreign key on the n side for 1:n', () => {
    const { sql } = documentToSql(staffModel().doc, 'Staff')
    // An employee belongs to exactly one department -> key goes there.
    expect(sql).toMatch(/ALTER TABLE employee ADD CONSTRAINT fk_\w+ FOREIGN KEY \(department_department_number\) REFERENCES department \(department_number\)/)
    expect(sql).not.toMatch(/ALTER TABLE department ADD CONSTRAINT fk_\w+ FOREIGN KEY/)
  })

  it('writes relationship attributes to the foreign key side', () => {
    const { sql } = documentToSql(staffModel().doc, 'Staff')
    const employee = sql.slice(sql.indexOf('CREATE TABLE employee'), sql.indexOf(');', sql.indexOf('CREATE TABLE employee')))
    expect(employee).toContain('since DATE')
  })

  it('gives multivalued attributes a table of their own with a real foreign key', () => {
    const { sql } = documentToSql(staffModel().doc, 'Staff')
    expect(sql).toContain('CREATE TABLE employee_phone (')
    // The reference has to carry the actual key, not an invented "id" --
    // otherwise the schema cannot even be created.
    expect(sql).toContain('employee_employee_number INTEGER NOT NULL')
    expect(sql).toContain('PRIMARY KEY (employee_employee_number, phone)')
    expect(sql).toMatch(/ALTER TABLE employee_phone ADD CONSTRAINT fk_\w+ FOREIGN KEY \(employee_employee_number\) REFERENCES employee \(employee_number\)/)
  })

  it('leaves out derived attributes and says why', () => {
    const { sql, warnings } = documentToSql(staffModel().doc, 'Staff')
    expect(sql).not.toContain('age INTEGER')
    expect(warnings.join(' ')).toMatch(/derived/)
  })

  it('turns n:m into a table of its own with a composite key', () => {
    const { sql } = documentToSql(lectureModel().doc, 'Lecture hall')
    expect(sql).toContain('CREATE TABLE attends (')
    expect(sql).toContain('PRIMARY KEY (student_student_number, lecture_lecture_number)')
    expect(sql).toContain('grade DECIMAL(10,2)')
    expect(sql).toMatch(/ALTER TABLE attends ADD CONSTRAINT fk_\w+ FOREIGN KEY \(student_student_number\)/)
  })

  it('adds a technical key and reports it', () => {
    const b = newBuilder()
    const e = b.add(node(ENTITY, 'Without key'))
    const a = b.add(node(ATTRIBUTE, 'Value'))
    b.connect(e, a, HAS)
    const { sql, warnings } = documentToSql(b.doc, 'X')
    expect(sql).toContain('id INTEGER NOT NULL')
    expect(warnings.join(' ')).toMatch(/technical column/)
  })

  it('weak entities inherit the owner’s key', () => {
    const b = newBuilder()
    const building = b.add(node(ENTITY, 'Building'))
    const room = b.add(node(WEAK_ENTITY, 'Room'))
    const weakRel = b.add(node(WEAK_RELATIONSHIP, 'located in'))
    const gNo = b.add(node(ATTRIBUTE, 'Building number', { key: true, datatype: 'INTEGER' }))
    const rNo = b.add(node(ATTRIBUTE, 'Room number', { key: true, datatype: 'INTEGER' }))
    b.connect(building, gNo, HAS)
    b.connect(room, rNo, HAS)
    b.connect(building, weakRel, PARTICIPATION, { min: 1, max: 'n' })
    b.connect(room, weakRel, PARTICIPATION, { min: 1, max: 1 })

    const { sql } = documentToSql(b.doc, 'Building')
    expect(sql).toContain('PRIMARY KEY (building_building_number, room_number)')
    expect(sql).toMatch(/ALTER TABLE room ADD CONSTRAINT fk_\w+ FOREIGN KEY \(building_building_number\)/)
  })
})

describe('identifiers', () => {
  it('turns umlauts and spaces into usable names', () => {
    expect(identifier('Jürgen Weiß')).toBe('juergen_weiss')
    expect(identifier('Ångström')).toBe('angstroem')
    expect(identifier('2. Address')).toBe('t_2_address')
    expect(identifier('   ')).toBe('unnamed')
  })
})
