import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { skus } from '@repo/gateway/skus';
import type { WebLicense } from '../license';
import { mountHumanCheck } from '../license-browser';
import { useCopy } from '../locale-copy';

export function passDate(seconds: number, locale = 'en'): string { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(seconds * 1000)); }
export default function UnlockPanel({ license, feature, onUnlocked, onClose, onSimulate, humanCheck = mountHumanCheck }: {
  license: WebLicense; feature?: string; onUnlocked(): void; onClose(): void; onSimulate?: () => void;
  humanCheck?: typeof mountHumanCheck;
}) {
  const {messages:m, locale} = useCopy();
  const snapshot = useSyncExternalStore(license.subscribe, license.getSnapshot, license.getServerSnapshot);
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [humanToken, setHumanToken] = useState('');
  const [error, setError] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const complete = useRef(onUnlocked); complete.current = onUnlocked;
  const sku = skus.find(sku => !feature || sku.features.some(id => id === feature));
  const pending = snapshot.state === 'pending';
  useEffect(() => { void license.start(); }, [license]);
  useEffect(() => {
    if (feature && snapshot.features.includes(feature) && license.has(feature)) complete.current();
  }, [snapshot, feature, license]);
  useEffect(() => {
    if (!checking || !container.current) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void humanCheck(container.current, token => { if (!disposed) { setHumanToken(token); setError(''); } }, () => {
      if (!disposed) { setHumanToken(''); setError(m.humanCheckFailed); setChecking(false); }
    }).then(stop => { if (disposed) stop(); else cleanup = stop; }).catch(() => {
      if (!disposed) { setError(m.humanCheckFailed); setChecking(false); }
    });
    return () => { disposed = true; cleanup?.(); };
  }, [checking, humanCheck]);
  const stateError = !['idle', 'pending', 'awaiting-payment', 'success'].includes(snapshot.state);
  const price = sku && new Intl.NumberFormat(locale, { style: 'currency', currency: sku.currency });
  return <div className="unlock-content" aria-busy={pending}>
    <h2>{license.configured ? m.passTitle : m.unlockTitle}</h2>
    {snapshot.actionLost && <p role="status" data-testid="pending-action-lost">{m.pendingActionLost}</p>}
    {!license.configured ? <p>{m.unlockBody}</p> : <>
      {snapshot.passExpiresAt && <p>{m.passActive.replace('{date}', passDate(snapshot.passExpiresAt, locale))}</p>}
      {sku && price ? <section className="pass-offer">
        <h3>{m.skuNames[sku.nameKey]}</h3>
        <p className="pass-price">{price.format(sku.priceMinor / 10 ** (price.resolvedOptions().maximumFractionDigits ?? 2))}</p>
        <ul>{sku.features.map(id => <li key={id}>{m.licenseFeatures[id] ?? m.otherFeatures}</li>)}</ul>
        <p className="muted">{m.checkoutNote}</p>
        {checking && <><p>{m.humanCheck}</p><div ref={container} data-testid="human-check" /></>}
        <button data-testid="pay" disabled={pending} onClick={() => {
          setError('');
          if (!humanToken) { setChecking(true); return; }
          const checkoutTab = window.open('about:blank', '_blank');
          if (!checkoutTab) { setError(m.popupBlocked); return; }
          checkoutTab.opener = null;
          let navigated = false;
          void license.checkout(sku.id, humanToken, url => {
            license.copyCheckoutReceipt(checkoutTab.sessionStorage);
            checkoutTab.location.replace(url); navigated = true;
          }).finally(() => {
            if (!navigated) checkoutTab.close();
            setHumanToken(''); setChecking(false);
          });
        }}>{m.pay}</button>
      </section> : <p>{m.licenseUnavailable}</p>}
      <form className="license-form" onSubmit={event => { event.preventDefault(); setError(''); void license.redeem(code.trim()); }}>
        <label htmlFor="license-code">{m.codeLabel}</label>
        <input id="license-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} required value={code} disabled={pending} onChange={event => setCode(event.target.value)} />
        <button disabled={pending || !code.trim()}>{m.redeemCode}</button>
      </form>
      {snapshot.state !== 'idle' && <p role={stateError ? 'alert' : 'status'} data-testid="license-state">{m.licenseStates[snapshot.state]}</p>}
      {(snapshot.state === 'awaiting-payment' || snapshot.state === 'network-error') && <button className="secondary" onClick={() => { void license.returnFromCheckout(); }}>{m.checkPayment}</button>}
      {error && <p role="alert">{error}</p>}
    </>}
    {import.meta.env.DEV && onSimulate && <><p className="muted">{m.devOnly}</p><button data-testid="simulate-unlock" onClick={onSimulate}>{m.simulate}</button></>}
    <button className="secondary" data-testid="close-unlock" onClick={onClose}>{m.close}</button>
  </div>;
}
