import { toolRoutes } from '../catalog';
import { site } from '../site.config';
import { legalPages } from '../messages/legal/en';
const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export function GET() { return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['', 'about/', ...toolRoutes.map(route => `${route.slug}/`), ...Object.values(legalPages).map(page => `${page.slug}/`)].map(path => `<url><loc>${escape(`${site.url}/${path}`)}</loc></url>`).join('')}</urlset>`, { headers: { 'Content-Type': 'application/xml' } }); }
