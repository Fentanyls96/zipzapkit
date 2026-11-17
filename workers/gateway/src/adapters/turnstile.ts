import type { HumanCheck } from '../ports';

export class TurnstileHumanCheck implements HumanCheck {
  constructor(private readonly secret: string, private readonly hostname: string, private readonly fetcher: typeof fetch = fetch) {}
  async verify(token: string): Promise<boolean> {
    try {
      const response = await this.fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: new URLSearchParams({ secret: this.secret, response: token }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return false;
      const result = await response.json() as Record<string, unknown>;
      return result.success === true && result.hostname === this.hostname && result.action === 'checkout';
    } catch { return false; }
  }
}
