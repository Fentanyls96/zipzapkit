import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getWebLicense } from '../license-browser';
import type { WebLicense } from '../license';
import { CopyContext, type ShellCopy, useCopy, englishCopy } from '../locale-copy';
import UnlockPanel, { passDate } from './UnlockPanel';

export default function ManageLicense({ port, copy, locale = 'en' }: { port?: WebLicense; copy?:ShellCopy; locale?:import('@repo/core/contract').Locale }) {
  const [license, setLicense] = useState<WebLicense | undefined>(port);
  useEffect(() => { setLicense(port ?? getWebLicense()); }, [port]);
  return license?.configured ? <CopyContext.Provider value={{...(copy ?? englishCopy),locale}}><LicenseMenu license={license} /></CopyContext.Provider> : null;
}
function LicenseMenu({ license }: { license: WebLicense }) {
  const {messages:m, locale} = useCopy();
  const snapshot = useSyncExternalStore(license.subscribe, license.getSnapshot, license.getServerSnapshot);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => { license.endPendingAction(); setOpen(false); };
  useEffect(() => { if (snapshot.actionLost) setOpen(true); }, [snapshot.actionLost]);
  useEffect(() => { void license.start(); }, [license]);
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close(); }, [open]);
  return <div className="license-menu">
    <button className="secondary" aria-label={m.manageLicense} onClick={() => setOpen(true)}>{m.manageLicense}</button>
    {snapshot.passExpiresAt && <p role="status">{m.passActive.replace('{date}',passDate(snapshot.passExpiresAt, locale))}</p>}
    <dialog ref={dialog} aria-labelledby="manage-license-title" onCancel={event => { event.preventDefault(); close(); }}>
      <h2 id="manage-license-title">{m.manageLicense}</h2>
      {snapshot.expiresAt && <p className="muted">{m.offlineUntil.replace('{date}', passDate(snapshot.expiresAt, locale))}</p>}
      <p>{m.enterCode}</p>
      {open && <UnlockPanel license={license} onUnlocked={() => {}} onClose={close} />}
      {license.configured && <button className="secondary" onClick={() => license.remove()}>{m.removeLicense}</button>}
    </dialog>
  </div>;
}
