import { runEach } from './each.js';
import type { EngineContext, EngineError, OperationRequest, OperationResult, Progress, ToolEngine } from '../contract.js';
import { listen, type MessagePortLike } from './port.js';
export type { MessagePortLike } from './port.js';
export { exposeFileStore, createRemoteFileStore } from './files.js';
export { bootToolWorker } from './boot.js';
export { hasChunks, hasPositionedWrites, ownedFiles, type ChunkedFileStore, type PositionedFileStore } from './chunks.js';

export function asEngineError(error: unknown): EngineError {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') {
    const value = error as EngineError;
    return value.detail === undefined ? { code: value.code } : { code: value.code, detail: value.detail };
  }
  return { code: 'internal-error' };
}
export function exposeEngine(engine: ToolEngine, port: MessagePortLike, deps: Omit<EngineContext, 'signal' | 'report'>): () => void {
  const active = new Map<string, { aborted: boolean }>();
  const unlisten = listen(port, message => {
    if (message?.channel !== 'engine') return;
    if (message.kind === 'cancel') { const signal = active.get(message.id); if (signal) signal.aborted = true; return; }
    if (message.kind !== 'run') return;
    const signal = { aborted: false };
    active.set(message.id, signal);
    void (async () => {
      try {
        const operation = message.operation === '__for-each' ? (request: OperationRequest, ctx: EngineContext) => runEach(engine, request, ctx) : Object.hasOwn(engine.operations, message.operation) ? engine.operations[message.operation] : undefined;
        if (!operation) throw { code: 'unknown-operation' };
        const result = await operation(message.request, { ...deps, signal, report(progress) {
          if (!signal.aborted) port.postMessage({ channel: 'engine', kind: 'progress', id: message.id, progress });
        } });
        if (signal.aborted) { await Promise.all(result.outputs.map(ref => deps.files.remove(ref.id))); throw { code: 'cancelled' }; }
        port.postMessage({ channel: 'engine', kind: 'result', id: message.id, result });
      } catch (error) {
        port.postMessage({ channel: 'engine', kind: 'error', id: message.id, error: signal.aborted ? { code: 'cancelled' } : asEngineError(error) });
      } finally { active.delete(message.id); }
    })();
  });
  return () => { unlisten(); for (const signal of active.values()) signal.aborted = true; active.clear(); };
}
export interface EngineTask extends Promise<OperationResult> { cancel(): void; }
export function createEngineClient(port: MessagePortLike) {
  const pending = new Map<string, { resolve(result: OperationResult): void; reject(error: EngineError): void; progress?: (value: Progress) => void }>();
  let disposed = false;
  const unlisten = listen(port, message => {
    if (message?.channel !== 'engine') return;
    const task = pending.get(message.id);
    if (!task) return;
    if (message.kind === 'progress') task.progress?.(message.progress);
    else if (message.kind === 'result' || message.kind === 'error') {
      pending.delete(message.id);
      if (message.kind === 'result') task.resolve(message.result); else task.reject(asEngineError(message.error));
    }
  });
  function cancel(id: string) {
    const task = pending.get(id);
    if (!task) return;
    port.postMessage({ channel: 'engine', kind: 'cancel', id });
    pending.delete(id);
    task.reject({ code: 'cancelled' });
  }
  return {
    run(operation: string, request: OperationRequest, progress?: (value: Progress) => void): EngineTask {
      const id = crypto.randomUUID();
      const promise = new Promise<OperationResult>((resolve, reject) => {
        if (disposed) { reject({ code: 'cancelled' }); return; }
        pending.set(id, { resolve, reject, ...(progress ? { progress } : {}) });
        port.postMessage({ channel: 'engine', kind: 'run', id, operation, request });
      }) as EngineTask;
      promise.cancel = () => cancel(id);
      return promise;
    },
    cancelAll() { for (const id of pending.keys()) cancel(id); },
    dispose() { for (const id of pending.keys()) cancel(id); disposed = true; unlisten(); },
  };
}

export { runEach } from './each.js';
export type { InputResult, EachSummary } from './each.js';
