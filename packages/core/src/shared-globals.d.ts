// Only portable globals available in both Node 22 and module workers.
declare class TextDecoder { readonly encoding: string; constructor(label?: string, options?: {fatal?: boolean; ignoreBOM?: boolean}); decode(input?: Uint8Array, options?: {stream?: boolean}): string; }
declare class TextEncoder { encode(input?: string): Uint8Array; }
declare class URL { constructor(url: string, base?: string | URL); readonly href: string; }
declare function setTimeout(callback: () => void, ms?: number): unknown;
declare function structuredClone<T>(value: T): T;
declare const crypto: { randomUUID(): string; };
