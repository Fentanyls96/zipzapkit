import { expect, it, vi } from 'vitest';
import { webLicenseHarness } from './helpers/web-license';

it('counts checkout completion only after a receipt redeems to verified access, with no arguments', async () => {
  const h = await webLicenseHarness(), completed = vi.fn();
  const port = h.create({ onCheckoutCompleted: completed });
  try {
    await port.start(); expect(completed).not.toHaveBeenCalled();
    await port.redeem('an-existing-code'); expect(completed).not.toHaveBeenCalled();
    h.fetcher.mockResolvedValueOnce(Response.json({ checkoutId: 'checkout-private-id', url: 'https://checkout.example.invalid/pay' }));
    await port.checkout('day-pass','human-token',()=>{}); expect(completed).not.toHaveBeenCalled();
    h.fetcher.mockResolvedValueOnce(Response.json({ token: 'invalid-token' }));
    await port.returnFromCheckout(); expect(completed).not.toHaveBeenCalled();
    await port.returnFromCheckout(); expect(completed).toHaveBeenCalledExactlyOnceWith();
    await port.returnFromCheckout(); expect(completed).toHaveBeenCalledOnce();
  } finally { port.dispose(); }
});
