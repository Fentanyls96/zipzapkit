import type { ArtifactRef, FileStore } from '../contract.js';
import { listen, type MessagePortLike } from './port.js';
import { hasChunks, hasPositionedWrites, type PositionedFileStore } from './chunks.js';

/** A single authoritative store makes memory fallback work across thread boundaries too. */
export function exposeFileStore(files: FileStore, port: MessagePortLike): () => void {
  return listen(port, message => {
    if (message?.channel !== 'files' || message.kind !== 'request') return;
    void (async () => {
      try {
        let result: unknown;
        if (message.method === 'read') result = await files.read(message.ref);
        else if (message.method === 'write') result = await files.write(message.data, message.meta);
        else if (message.method === 'remove') result = await files.remove(message.fileId);
        else if (hasChunks(files) && message.method === 'readRange') result = await files.readRange(message.ref, message.offset, message.length);
        else if (hasChunks(files) && message.method === 'begin') result = await files.begin(message.meta);
        else if (hasChunks(files) && message.method === 'append') result = await files.append(message.ref, message.data);
        else if (hasPositionedWrites(files) && message.method === 'writeAt') result = await files.writeAt(message.ref, message.position, message.data);
        else if (message.method === 'writeAt') throw { code: 'storage-required' };
        else if (hasChunks(files) && message.method === 'finish') result = await files.finish(message.ref);
        else throw { code: 'unknown-operation' };
        port.postMessage({ channel: 'files', kind: 'response', id: message.id, result });
      } catch (error) { const code=(error as {code?:string})?.code; port.postMessage({ channel: 'files', kind: 'response', id: message.id, error: { code: ['storage-required','cancelled'].includes(code??'') ? code : 'file-unavailable' } }); }
    })();
  });
}
export function createRemoteFileStore(port: MessagePortLike): PositionedFileStore & { dispose(): void } {
  const pending = new Map<string, { resolve(value: any): void; reject(error: unknown): void }>();
  const unlisten = listen(port, message => {
    if (message?.channel !== 'files' || message.kind !== 'response') return;
    const task = pending.get(message.id);
    if (!task) return;
    pending.delete(message.id);
    if (message.error) task.reject(message.error); else task.resolve(message.result);
  });
  function call<T>(message: Record<string, unknown>): Promise<T> {
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      port.postMessage({ channel: 'files', kind: 'request', id, ...message });
    });
  }
  return {
    readRange: (ref, offset, length) => call<Uint8Array>({ method: 'readRange', ref, offset, length }),
    begin: meta => call<ArtifactRef>({ method: 'begin', meta }),
    append: (ref, data) => call<void>({ method: 'append', ref, data }),
    writeAt: (ref, position, data) => call<void>({ method: 'writeAt', ref, position, data }),
    finish: ref => call<ArtifactRef>({ method: 'finish', ref }),
    read: (ref: ArtifactRef) => call<Uint8Array>({ method: 'read', ref }),
    write: (data: Uint8Array, meta: { name: string; type: string }) => call<ArtifactRef>({ method: 'write', data, meta }),
    remove: (fileId: string) => call<void>({ method: 'remove', fileId }),
    dispose() { unlisten(); for (const task of pending.values()) task.reject({ code: 'cancelled' }); pending.clear(); },
  };
}
