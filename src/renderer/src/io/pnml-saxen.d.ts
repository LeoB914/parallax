/**
 * `saxen` ships no type declarations. Only what io/pnml.ts actually uses is
 * declared here -- which keeps the untyped area confined to one file.
 */
declare module 'saxen' {
  export class Parser {
    constructor(options?: { proxy?: boolean })
    on(event: 'openTag', handler: (name: string, attrGetter: () => Record<string, string>) => void): void
    on(event: 'closeTag', handler: (name: string) => void): void
    on(event: 'text', handler: (value: string, decode: (text: string) => string) => void): void
    on(event: 'error', handler: (error: unknown) => void): void
    parse(xml: string): void
  }
}
