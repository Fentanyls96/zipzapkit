export interface FixtureSpec {id: string; count: number; mode?: string; dateStyle?: string; pages?: number; dense?: boolean; [key:string]: unknown}
export const fixtureSpecs: FixtureSpec[];
export function createFixture(spec: FixtureSpec): Promise<{bytes: Uint8Array; expected: ExpectedFixture}>;
export interface ExpectedFixture {id:string; accountKind?:'deposit'|'card'|'unknown'; rows: {date:string; dateRaw:string;secondaryDate?:string|null;secondaryDateRaw?:string;reference?:string;description:string;debit:number|null;credit:number|null;balance:number|null;page:number;check:string}[];openingBalance:number|null;closingBalance:number|null;rowOrder:string;decimalConvention:string;checkStatus:string;error:string|null}
export function generate(): Promise<void>;
