import { it, expect } from 'vitest';
// The audit is also run as its own required command, against every workspace.
import { allowedLicense } from '../scripts/check-licenses.mjs';
it('accepts permissive alternatives and rejects unknown or copyleft obligations',()=>{
  for(const license of ['MIT','Apache-2.0','OFL-1.1','(MIT OR GPL-3.0-only)','(MIT AND BSD-3-Clause)'])expect(allowedLicense(license)).toBe(true);
  for(const license of [undefined,'','BSD','LGPL-3.0-or-later','AGPL-3.0-only','SSPL-1.0','LicenseRef-Unknown','(MIT OR Apache-2.0) AND GPL-3.0-only','MIT WITH Unknown-exception'])expect(allowedLicense(license)).toBe(false);
});
