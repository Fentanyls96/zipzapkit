export const COLUMNS_TYPE = 'application/x-statement-columns+json';
export const PAGES_TYPE = 'application/x-statement-pages+json';
export const TABLE_TYPE = 'application/x-statement-table+json';
export type ColumnRole = 'date' | 'secondaryDate' | 'reference' | 'description' | 'debit' | 'credit' | 'amount' | 'balance' | 'ignore';
export type DateOrder = 'auto' | 'mdy' | 'dmy' | 'ymd';
export type DecimalConvention = 'dot' | 'comma';
export interface TextItem { str: string; x: number; y: number; w: number; h: number; rotation?: number; fontSize?: number }
export interface TextPage { width: number; height: number; items: TextItem[] }
export interface Cell extends TextItem {}
export interface Line { y: number; h: number; cells: Cell[]; text: string }
/** PDF coordinates, origin at bottom left. Ranges partition a page horizontally. */
export interface Column { role: ColumnRole; xMin: number; xMax: number; rightEdge: number; leftEdge?: number; source: 'header' | 'inferred' | 'manual' }
export interface PageGeometry extends TextPage { page: number; columns: Column[] }
export type CheckStatus = 'ok' | 'mismatch' | 'inferred' | 'unchecked';
export interface StatementRow {
  id: string;
  page: number;
  /** Independent account arithmetic; absent for a single account. */
  balanceGroup?: string;
  date: string | null;
  dateRaw: string;
  secondaryDate?: string | null;
  secondaryDateRaw?: string;
  reference?: string;
  description: string;
  debit: number | null;
  credit: number | null;
  balance: number | null;
  check: CheckStatus;
  /** Original magnitude for balance-only inference. Null for separate columns. */
  amount: number | null;
  amountRaw: string | null;
  signSource: 'separate' | 'signed' | 'markers' | 'balance' | 'section';
}
export interface StatementSection {
  id: string;
  title: string;
  sign: 'debit' | 'credit' | null;
  rowIds: string[];
  /** Signed net change, in minor units. */
  total: number | null;
}
export interface AggregateCheck {
  kind: 'section' | 'statement';
  sectionId?: string;
  expected: number;
  actual: number | null;
  matches: boolean | null;
}
export interface CheckSummary {
  /** Any mismatch fails; otherwise row proof passes, then aggregate proof verifies totals.
   * Unchecked rows are counted independently; unavailable means no proof. */
  status: 'passed' | 'totals-verified' | 'failed' | 'unavailable';
  ok: number; mismatch: number; inferred: number; unchecked: number;
  groupsChecked: number;
  closingBalanceMatches: boolean | null;
  aggregateChecks?: AggregateCheck[];
}
export interface StatementTable {
  version: 1;
  minorUnitDigits: number;
  decimalConvention: DecimalConvention;
  dateOrder: Exclude<DateOrder, 'auto'>;
  columnRoles: ColumnRole[];
  accountKind?: 'deposit' | 'card' | 'unknown';
  accountKindEvidence?: string[];
  /** False when exclusive money lanes lack header or arithmetic direction evidence. */
  directionConfirmed?: boolean;
  openingBalance: number | null;
  closingBalance: number | null;
  rowOrder: 'chronological' | 'reverse';
  rows: StatementRow[];
  pages: PageGeometry[];
  sections?: StatementSection[];
  balanceGroups?: {id:string;openingBalance:number|null;closingBalance:number|null}[];
  printedTotals?: {debit:number;credit:number};
  checkSummary: CheckSummary;
}

export interface ManualColumns { version: 1; width: number; columns: Pick<Column, 'role' | 'xMin' | 'xMax'>[] }
