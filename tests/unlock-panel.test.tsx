// @vitest-environment jsdom
import React from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import UnlockPanel from '../apps/web/src/components/UnlockPanel';
import ManageLicense from '../apps/web/src/components/ManageLicense';
import { messages as m } from '../apps/web/src/messages/en';
import { skus } from '@repo/gateway/skus';
import { licenseStorage, type WebLicense } from '../apps/web/src/license';
import { LicenseStorage, webLicenseHarness } from './helpers/web-license';

const ports: WebLicense[] = [];
beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  HTMLDialogElement.prototype.showModal = function() { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function() { this.removeAttribute('open'); };
});
afterEach(() => { cleanup(); for (const port of ports.splice(0)) port.dispose(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function setup(options: { disabled?: boolean; feature?: string; stored?: boolean } = {}) {
  const h = await webLicenseHarness();
  if (options.stored) h.storage.setItem(licenseStorage.token, h.token);
  const port = h.create(options.disabled ? { config: null } : {}); ports.push(port);
  const onUnlocked = vi.fn(), onClose = vi.fn();
  const view = render(<UnlockPanel license={port} {...(options.feature ? { feature: options.feature } : {})} onUnlocked={onUnlocked} onClose={onClose} />);
  await act(() => port.start());
  return { ...h, port, onUnlocked, onClose, ...view };
}
function enterCode(value = 'ZZK-ABCD-EFGH-JKMP') {
  fireEvent.change(screen.getByLabelText(m.codeLabel), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: m.redeemCode }));
}

it('keeps the existing unavailable copy and makes no requests or human checks when disabled', async () => {
  const h = await setup({ disabled: true });
  expect(screen.getByRole('heading').textContent).toBe(m.unlockTitle); expect(screen.getByText(m.unlockBody)).toBeTruthy();
  expect(screen.queryByLabelText(m.codeLabel)).toBeNull(); expect(screen.queryByTestId('pay')).toBeNull();
  fireEvent.click(screen.getByTestId('close-unlock')); expect(h.onClose).toHaveBeenCalledTimes(1); expect(h.fetcher).not.toHaveBeenCalled();
  expect(document.querySelector('script[src*="turnstile"]')).toBeNull();
});
it('shows the SKU name, formatted shared price and unlocked features in the idle state', async () => {
  const h = await setup(); const sku = skus[0];
  expect(screen.getByText(m.skuNames[sku.nameKey])).toBeTruthy();
  expect(screen.getByText(new Intl.NumberFormat('en', { style: 'currency', currency: sku.currency }).format(sku.priceMinor / 100))).toBeTruthy();
  for (const feature of sku.features) expect(screen.getByText(m.licenseFeatures[feature]!)).toBeTruthy();
  expect((screen.getByRole('button', { name: m.redeemCode }) as HTMLButtonElement).disabled).toBe(true);
  expect(h.fetcher).not.toHaveBeenCalled();
});
it('shows pending, disables submission, then reports success and continues the original unlock request', async () => {
  const h = await setup({ feature: 'redact' });
  let resolve!: (response: Response) => void;
  h.fetcher.mockImplementationOnce(() => new Promise<Response>(r => { resolve = r; }));
  enterCode();
  expect(await screen.findByText(m.licenseStates.pending)).toBeTruthy();
  expect((screen.getByRole('button', { name: m.redeemCode }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => { resolve(Response.json({ token: h.token })); });
  expect(await screen.findByText(m.licenseStates.success)).toBeTruthy(); expect(h.onUnlocked).toHaveBeenCalledTimes(1);
  expect(h.port.has('redact')).toBe(true);
});
it.each([
  [401, 'license-invalid', 'wrong-code'],
  [429, 'rebind-limit', 'too-many-devices'],
  [429, 'rate-limited', 'rate-limited'],
  [503, 'service-unavailable', 'network-error'],
] as const)('maps gateway %s %s to a clear panel state', async (status, error, state) => {
  const h = await setup(); h.fetcher.mockResolvedValueOnce(Response.json({ error }, { status })); enterCode();
  expect((await screen.findByRole('alert')).textContent).toBe(m.licenseStates[state]);
  expect(h.onUnlocked).not.toHaveBeenCalled(); expect(h.port.has('redact')).toBe(false);
});
it('shows a network error after a rejected request and allows retry', async () => {
  const h = await setup(); h.fetcher.mockRejectedValueOnce(new Error('network')); enterCode();
  expect((await screen.findByRole('alert')).textContent).toBe(m.licenseStates['network-error']);
  enterCode(); expect(await screen.findByText(m.licenseStates.success)).toBeTruthy();
});
it('shows verification and storage errors without continuing', async () => {
  const h = await setup({ feature: 'redact' }); h.fetcher.mockResolvedValueOnce(Response.json({ token: 'tampered' })); enterCode();
  expect((await screen.findByRole('alert')).textContent).toBe(m.licenseStates['verification-error']); expect(h.onUnlocked).not.toHaveBeenCalled();
  h.storage.setItem = () => { throw new Error('storage denied'); }; enterCode();
  expect(await screen.findByText(m.licenseStates['storage-error'])).toBeTruthy(); expect(h.onUnlocked).not.toHaveBeenCalled();
});
it('completes the human check before requesting checkout, navigates the new tab, and shows awaiting payment', async () => {
  const h = await webLicenseHarness(); const port = h.create(); ports.push(port);
  const navigate = vi.fn(), close = vi.fn();
  const checkoutSession = new LicenseStorage();
  vi.spyOn(window, 'open').mockReturnValue({ opener: null, sessionStorage: checkoutSession, location: { replace: navigate }, close } as unknown as Window);
  const humanCheck = vi.fn(async (_element: HTMLElement, success: (token: string) => void) => { success('test-human'); return vi.fn(); });
  h.fetcher.mockResolvedValueOnce(Response.json({ checkoutId: 'fake_checkout', url: 'https://checkout.example.invalid/pay' }));
  render(<UnlockPanel license={port} onUnlocked={vi.fn()} onClose={vi.fn()} humanCheck={humanCheck} />);
  fireEvent.click(screen.getByTestId('pay'));
  await waitFor(() => expect(humanCheck).toHaveBeenCalledTimes(1)); expect(h.fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId('pay'));
  expect(await screen.findByText(m.licenseStates['awaiting-payment'])).toBeTruthy();
  expect(navigate).toHaveBeenCalledWith('https://checkout.example.invalid/pay'); expect(close).not.toHaveBeenCalled();
  const body = JSON.parse(h.fetcher.mock.calls[0]![1]!.body as string);
  expect(body).toEqual({ sku: skus[0].id, turnstileToken: 'test-human', installId: h.installId });
  expect(h.session.getItem(licenseStorage.checkout)).toContain('fake_checkout');
  expect(checkoutSession.getItem(licenseStorage.checkout)).toBe(h.session.getItem(licenseStorage.checkout));
});
it('shows human check failure and blocked tabs without starting checkout', async () => {
  const h = await webLicenseHarness(); const port = h.create(); ports.push(port);
  const failed = vi.fn(async () => { throw new Error('blocked'); });
  const view = render(<UnlockPanel license={port} onUnlocked={vi.fn()} onClose={vi.fn()} humanCheck={failed} />);
  fireEvent.click(screen.getByTestId('pay')); expect(await screen.findByText(m.humanCheckFailed)).toBeTruthy(); expect(h.fetcher).not.toHaveBeenCalled();
  const success = vi.fn(async (_element: HTMLElement, done: (token: string) => void) => { done('human'); return vi.fn(); });
  view.rerender(<UnlockPanel license={port} onUnlocked={vi.fn()} onClose={vi.fn()} humanCheck={success} />);
  vi.spyOn(window, 'open').mockReturnValue(null);
  fireEvent.click(screen.getByTestId('pay')); await waitFor(() => expect(success).toHaveBeenCalled()); fireEvent.click(screen.getByTestId('pay'));
  expect(screen.getByText(m.popupBlocked)).toBeTruthy(); expect(h.fetcher).not.toHaveBeenCalled();
});
it('offers an enter code field and removes only the licence from this browser through licence controls', async () => {
  const h = await webLicenseHarness(); h.storage.setItem(licenseStorage.token, h.token);
  const port = h.create(); ports.push(port); render(<ManageLicense port={port} />);
  await act(() => port.start());
  const button = screen.getByRole('button', { name: m.manageLicense }); expect(button.textContent).toBe(m.manageLicense); expect(screen.getByText(/Pass ends/)).toBeTruthy();
  fireEvent.click(button); const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByLabelText(m.codeLabel)).toBeTruthy(); expect(within(dialog).getByText(/Works offline until/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: m.removeLicense }));
  expect(button.textContent).toBe(m.manageLicense); expect(screen.queryByText(/Pass ends/)).toBeNull(); expect(h.storage.values.size).toBe(0); expect(h.fetcher).not.toHaveBeenCalled();
});
it('opens the panel after reload and explains the lost action even when payment later succeeds', async () => {
  const h = await webLicenseHarness();
  const previous = h.create(); ports.push(previous);
  await previous.start(); previous.beginPendingAction();
  expect([...h.session.values]).toEqual([[licenseStorage.pendingAction, '1']]);
  previous.dispose();
  const reloaded = h.create(); ports.push(reloaded);
  render(<ManageLicense port={reloaded} />);
  const notice = await screen.findByTestId('pending-action-lost');
  expect(notice.textContent).toBe(m.pendingActionLost);
  expect(screen.getByRole('dialog')).toBeTruthy();
  enterCode();
  await screen.findByText(m.licenseStates.success);
  expect(screen.getByTestId('pending-action-lost')).toBeTruthy();
  fireEvent.click(screen.getByTestId('close-unlock'));
  expect(h.session.getItem(licenseStorage.pendingAction)).toBeNull();
});
it('renders no licence control when payment is unconfigured', async () => {
  const h = await webLicenseHarness();
  const port = h.create({ config: null }); ports.push(port);
  render(<ManageLicense port={port} />);
  expect(screen.queryByRole('button', { name: m.manageLicense })).toBeNull();
  expect(document.querySelector('.license-menu')).toBeNull();
});
it('offers simulation only through an explicit development callback', async () => {
  const h = await webLicenseHarness(); const port = h.create({ config: null }); ports.push(port); const simulate = vi.fn();
  render(<UnlockPanel license={port} onUnlocked={vi.fn()} onClose={vi.fn()} onSimulate={simulate} />);
  fireEvent.click(screen.getByTestId('simulate-unlock')); expect(simulate).toHaveBeenCalledTimes(1);
});
