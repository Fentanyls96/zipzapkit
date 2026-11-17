/** Small, dependency-free entry point used by every page, including static pages. */
export interface SessionLocks {
  request<T>(name: string, options: { ifAvailable: true }, callback: (lock: object | null) => Promise<T>): Promise<T>;
}
export interface BrowserFileEnvironment {
  getDirectory(): Promise<FileSystemDirectoryHandle>;
  locks?: SessionLocks;
  lifecycle?: EventTarget;
  now?: () => number;
}
export const sessionLockName = (id: string) => `local-file-tools:session:${id}`;
export function browserFileEnvironment(): BrowserFileEnvironment {
  return {
    getDirectory: () => navigator.storage.getDirectory(),
    ...(typeof navigator !== 'undefined' && navigator.locks ? { locks: navigator.locks } : {}),
    ...(typeof window !== 'undefined' ? { lifecycle: window } : {}),
  };
}

/** Does not create a file session or heartbeat. Live tabs retain their own locks. */
export async function sweepBrowserFiles(environment: BrowserFileEnvironment = browserFileEnvironment()): Promise<FileSystemDirectoryHandle> {
  const root = await environment.getDirectory();
  for await (const [name, handle] of root.entries()) {
    if (handle.kind === 'file' || name === 'local-file-tools') await root.removeEntry(name, { recursive: true });
  }
  const sessions = await root.getDirectoryHandle('sessions', { create: true });
  for await (const [id, handle] of sessions.entries()) {
    if (handle.kind === 'file') await sessions.removeEntry(id);
    else if (environment.locks) {
      await environment.locks.request(sessionLockName(id), { ifAvailable: true }, async lock => {
        if (lock) await sessions.removeEntry(id, { recursive: true });
      });
    } else {
      // Without locks, only old heartbeats are safe to sweep. Missing or unreadable
      // markers fail closed; callers use memory and retry on a later visit.
      const directory = await sessions.getDirectoryHandle(id);
      const stamp = Number(await (await (await directory.getFileHandle('heartbeat')).getFile()).text());
      if (!Number.isFinite(stamp) || stamp <= 0) throw new Error('invalid-heartbeat');
      if ((environment.now ?? Date.now)() - stamp > 24 * 60 * 60 * 1000) await sessions.removeEntry(id, { recursive: true });
    }
  }
  return sessions;
}
