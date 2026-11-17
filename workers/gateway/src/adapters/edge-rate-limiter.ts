import type { RateLimiter, RateScope } from '../ports';

export interface RateLimitBinding { limit(input: { key: string }): Promise<{ success: boolean }> }
export class EdgeRateLimiter implements RateLimiter {
  constructor(private readonly checkout: RateLimitBinding, private readonly redeem: RateLimitBinding) {}
  async allow(scope: RateScope, key: string, _now: number): Promise<boolean> {
    return (await this[scope].limit({ key })).success;
  }
}
