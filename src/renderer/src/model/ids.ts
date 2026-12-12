/**
 * Ids for new elements.
 *
 * Deliberately the only impure place in the model core -- everything else
 * computes without side effects. Tests can reset the counter.
 */
let counter = 0

export function nextId(prefix: string): string {
  counter += 1
  return `${prefix}_${counter}`
}

export function resetIds(): void {
  counter = 0
}
