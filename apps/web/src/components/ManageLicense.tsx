import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getWebLicense } from '../license-browser';
import type { WebLicense } from '../license';
import { messages as m } from '../messages/en';
import UnlockPanel, { passDate } from './UnlockPanel';

export default function ManageLicense({ port }: { port?: WebLicense }) {
  const [license, setLicense] = useState<WebLicense | undefined>(port);
  useEffect(() => { setLicense(port ?? getWebLicense()); }, [port]);
  return license?.configured ? <LicenseMenu license={license} /> : null;
}
function LicenseMenu({ license }: { license: WebLicense }) {
  const snapshot = useSyncExternalStore(license.subscribe, license.getSnapshot, license.getServerSnapshot);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => { license.endPendingAction(); setOpen(false); };
  useEffect(() => { if (snapshot.actionLost) setOpen(true); }, [snapshot.actionLost]);
  useEffect(() => { void license.start(); }, [license]);
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close(); }, [open]);
  return <div className="license-menu">
    <button className="secondary" aria-label={m.manageLicense} onClick={() => setOpen(true)}>{m.manageLicense}</button>
    {snapshot.passExpiresAt && <p role="status">{m.passActive.replace('{date}',passDate(snapshot.passExpiresAt))}</p>}
    <dialog ref={dialog} aria-labelledby="manage-license-title" onCancel={event => { event.preventDefault(); close(); }}>
      <h2 id="manage-license-title">{m.manageLicense}</h2>
      {snapshot.expiresAt && <p className="muted">{m.offlineUntil.replace('{date}', passDate(snapshot.expiresAt))}</p>}
      <p>{m.enterCode}</p>
      {open && <UnlockPanel license={license} onUnlocked={() => {}} onClose={close} />}
      {license.configured && <button className="secondary" onClick={() => license.remove()}>{m.removeLicense}</button>}
    </dialog>
  </div>;
}
