import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import type { D1Database, D1Result, D1Statement } from '../../workers/gateway/src/adapters/d1';

/** Executes the real migration/SQL in SQLite, with D1's transactional batch semantics. */
class Statement implements D1Statement {
  constructor(readonly db: DatabaseSync, readonly sql: string, readonly values: (string | number | null)[] = []) {}
  bind(...values: (string | number | null)[]): Statement { return new Statement(this.db, this.sql, values); }
  async first<T>(): Promise<T | null> { return (this.db.prepare(this.sql).get(...this.values) as T | undefined) ?? null; }
  execute<T>(): D1Result<T> { return { success: true, results: this.db.prepare(this.sql).all(...this.values) as T[] }; }
  async run(): Promise<D1Result> { return this.execute(); }
}
export class SqliteD1 implements D1Database {
  readonly sqlite = new DatabaseSync(':memory:');
  constructor() {
    this.sqlite.exec(readFileSync(new URL('../../workers/gateway/migrations/0001_licenses.sql', import.meta.url), 'utf8'));
  }
  prepare(sql: string): Statement { return new Statement(this.sqlite, sql); }
  async batch<T>(statements: D1Statement[]): Promise<D1Result<T>[]> {
    // Let simultaneous callers queue before the transaction, as they do on D1.
    await Promise.resolve();
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const results = statements.map(s => (s as Statement).execute<T>());
      this.sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      this.sqlite.exec('ROLLBACK');
      throw error;
    }
  }
  close(): void { this.sqlite.close(); }
}
