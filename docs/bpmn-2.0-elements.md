# BPMN 2.0 — complete element catalogue

Basis: the machine-readable OMG metamodel from `bpmn-moddle`
(`resources/bpmn/json/bpmn.json`, 137 types), checked against the
notation table of the specification.

This document is the blueprint for stage M2 and explains how the document
model was cut in M1.

---

## 1. Events — the largest part

The specification knows only **6 concrete event classes**:

`StartEvent` · `IntermediateCatchEvent` · `IntermediateThrowEvent` ·
`BoundaryEvent` · `EndEvent` · `ImplicitThrowEvent` (invisible)

and **10 concrete event definitions**:

`Message` · `Timer` · `Error` · `Escalation` · `Cancel` · `Compensate` ·
`Conditional` · `Link` · `Signal` · `Terminate`

### Key point: the appearance comes from a combination

An event is **not a flat type**. Its appearance follows from four
independent properties:

| Property | Origin in the metamodel | Effect on the drawing |
| --- | --- | --- |
| Class | `StartEvent`, `EndEvent`, … | Border: thin / double / thick |
| Definition(s) | `eventDefinitions` (0..n) | Symbol in the circle |
| Catching or throwing | `CatchEvent` / `ThrowEvent` | Symbol open or filled |
| Interrupting | `isInterrupting`, `cancelActivity` | Border solid or dashed |

It follows directly that:

- **"Multiple"** is not a type of its own but `eventDefinitions.length > 1`.
- **"Parallel multiple"** additionally has `parallelMultiple = true`.
- **"None"** is `eventDefinitions.length === 0`.

An enum type `NodeType = 'StartMessageEvent' | …` would therefore have been
wrong from the start. The document model needs **type + structured attributes**.

### Validity matrix

Which definition is allowed in which position. `ESP` = event subprocess,
`i` = interrupting, `ni` = non-interrupting.

| Definition | Start | ESP i | ESP ni | Catching intermediate | Boundary i | Boundary ni | Throwing intermediate | End |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| None | ● | – | – | – | – | – | ● | ● |
| Message | ● | ● | ● | ● | ● | ● | ● | ● |
| Timer | ● | ● | ● | ● | ● | ● | – | – |
| Error | – | ● | – | – | ● | – | – | ● |
| Escalation | – | ● | ● | – | ● | ● | ● | ● |
| Cancel | – | – | – | – | ●¹ | – | – | ●¹ |
| Compensation | – | ● | – | – | ● | – | ● | ● |
| Conditional | ● | ● | ● | ● | ● | ● | – | – |
| Link | – | – | – | ● | – | – | ● | – |
| Signal | ● | ● | ● | ● | ● | ● | ● | ● |
| Terminate | – | – | – | – | – | – | – | ● |
| Multiple | ● | ● | ● | ● | ● | ● | ● | ● |
| Parallel multiple | ● | ● | ● | ● | ● | ● | – | – |

¹ only on or inside a transaction.

**Total: 63 valid event representations.** Validation has to know every
single one — that is the difference between "draws BPMN shapes" and
"speaks BPMN".

---

## 2. Activities

**12 concrete types** in the metamodel:

| Type | Drawing |
| --- | --- |
| `Task` | Abstract task, no symbol |
| `SendTask` | filled envelope |
| `ReceiveTask` | open envelope |
| `UserTask` | person |
| `ManualTask` | hand |
| `BusinessRuleTask` | table |
| `ServiceTask` | gears |
| `ScriptTask` | scroll |
| `SubProcess` | subprocess, collapsed or expanded |
| `Transaction` | double border |
| `AdHocSubProcess` | tilde marker |
| `CallActivity` | thick border |

On top of that, **independently combinable markers** at the bottom edge that
follow from attributes, not from the type:

- Subprocess marker `+` — from a collapsed `SubProcess`
- Loop `↻` — from `loopCharacteristics` (`StandardLoopCharacteristics`)
- Multi-instance parallel `|||` / sequential `≡` — from `MultiInstanceLoopCharacteristics`
- Compensation `◀◀` — from `isForCompensation`
- Ad hoc `~` — from `AdHocSubProcess`

The **event subprocess** is not a type of its own but a
`SubProcess` with `triggeredByEvent = true` (dotted border).

---

## 3. Gateways

**5 concrete types**, but **7 representations**:

| Type | Symbol |
| --- | --- |
| `ExclusiveGateway` | `X` or empty |
| `InclusiveGateway` | circle |
| `ParallelGateway` | `+` |
| `ComplexGateway` | `*` |
| `EventBasedGateway` | pentagon — in three variants: normal, exclusive instantiating (double border), parallel instantiating |

---

## 4. Connections

| Element | Drawing |
| --- | --- |
| `SequenceFlow` normal | solid, filled arrowhead |
| `SequenceFlow` conditional | additionally a diamond at the source |
| `SequenceFlow` default | additionally a slash at the source |
| `MessageFlow` | dashed, circle at the source, open arrowhead |
| `Association` | dotted, with no, one or two arrowheads |
| `DataInputAssociation` / `DataOutputAssociation` | dotted, open arrowhead |

**Important rule:** a sequence flow must **never** cross a pool boundary,
and a message flow runs **only** between different pools.

---

## 5. Data

`DataObject` · `DataObjectReference` · `DataStore` · `DataStoreReference` ·
`DataInput` · `DataOutput` · `Message`

**A pitfall of the specification:** what is drawn is always the *reference*
(`DataObjectReference`, `DataStoreReference`), not the data object itself.
Several references can point to the same object. Treating them as the same
produces XML that other tools cannot read correctly.

---

## 6. Swimlanes

`Participant` (drawn as a pool) · `Lane` · `LaneSet`

**The second pitfall:** a lane does not *contain* its elements — it
**refers** to them via `flowNodeRefs`. The elements are contained in the
`Process`. The document model therefore needs two separate axes:
**containment** (subprocess) and **reference** (lane).

Pools also exist as a *black box* (collapsed, without content), and both
horizontally and vertically.

---

## 7. Artifacts

`Group` (dashed, rounded) · `TextAnnotation` (bracket with text)

---

## 8. Beyond the process diagram

The specification defines **four diagram types**. The last two are
notations of their own with their own shapes:

1. **Process diagram** — the goal of this project
2. **Collaboration diagram** — several pools with message flows
3. **Choreography diagram** — `ChoreographyTask`, `SubChoreography`, `CallChoreography`
4. **Conversation diagram** — `Conversation`, `SubConversation`, `CallConversation`

---

## 9. Scope and staging

| Category | Representations |
| --- | ---: |
| Events | 63 |
| Activities incl. markers | ~16 |
| Gateways | 7 |
| Connections | 9 |
| Data | ~8 |
| Swimlanes | ~5 |
| Artifacts | 2 |
| **Total process and collaboration diagram** | **~110** |

The specification itself offers the answer to this scope: in section 2 it
defines **conformance classes**. We build along these classes instead of
inventing our own subset — that makes the coverage verifiable and citable.

| Stage | Class | Content |
| --- | --- | --- |
| **M2a** | Descriptive | What business departments actually draw: pools, lanes, tasks, subprocesses, the common events, all gateways |
| **M2b** | Analytic | All 63 events, all task types, all markers, boundary events, transactions |
| **M2c** | Full | The rest of the process and collaboration diagram |
| later | — | Choreography and conversation diagram |

---

## 10. What follows for the document model

Six requirements that must already be met in M1 — adding any of them later
would amount to a rebuild:

1. **Type plus structured attributes**, no flat enum type.
   Events and activities derive their appearance from attributes.
2. **Nesting** (`parent`) — subprocesses contain elements at any depth.
3. **Attachment** (`attachedTo`) — boundary events hang on activities and
   must move and disappear with them.
4. **References separate from containment** — lanes refer, subprocesses contain.
5. **Waypoints on edges** (`waypoints`) — BPMN edges are routed orthogonally
   and can be adjusted by hand.
6. **Drawing order** — pools lie behind their content, edges below the nodes.
