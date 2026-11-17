import { toolCatalog } from '../catalog';
import { site } from '../site.config';
import { llmsText } from '../discovery';
import { legalPages } from '../messages/legal/en';
import { paymentConfig } from '../license-browser';
import { skus } from '@repo/gateway/skus';
import { guides } from '../guides/en';
import { guidesText } from '../guides/discovery';
export function GET() { return new Response(llmsText(toolCatalog.map(entry => entry.manifest), site, { configured: paymentConfig !== null, skus }, Object.values(legalPages), true) + '\n' + guidesText(guides, site, true), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
