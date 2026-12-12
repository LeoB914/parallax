/**
 * `bpmn-moddle` ships types for the BPMN elements but none for the class
 * itself.
 *
 * We only declare the constructor here; the narrow interface we actually use
 * is typed in io/bpmn.ts. That keeps the untyped area confined to a single
 * file.
 */
declare module 'bpmn-moddle' {
  export const BpmnModdle: unknown
}
