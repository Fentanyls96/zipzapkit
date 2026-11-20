import { createRequire } from 'node:module';
import { parse } from '@babel/parser';
import type { Node } from '@babel/types';
import { bannedClaims, onlyLosslessOutputs } from '../packages/core/src/truth';
import { formatFileSize } from '../packages/core/src/format';
import type { ToolManifest } from '../packages/core/src/contract';
import type { DiscoverySku } from '../apps/web/src/discovery';

// Use the existing test dependency; this runs only in Node during verification.
const { JSDOM } = createRequire(import.meta.url)('jsdom') as { JSDOM: new (html: string) => { window: { document: Document; close(): void } } };
const unitScales: Record<string, [string, number]> = {
  byte: ['bytes', 1], bytes: ['bytes', 1], b: ['bytes', 1], kb: ['bytes', 1000], mb: ['bytes', 1e6], gb: ['bytes', 1e9], tb: ['bytes', 1e12],
  kib: ['bytes', 1024], mib: ['bytes', 1048576], gib: ['bytes', 1073741824], tib: ['bytes', 1099511627776],
  kilobyte: ['bytes', 1000], kilobytes: ['bytes', 1000], megabyte: ['bytes', 1e6], megabytes: ['bytes', 1e6], gigabyte: ['bytes', 1e9], gigabytes: ['bytes', 1e9],
  kibibyte: ['bytes', 1024], kibibytes: ['bytes', 1024], mebibyte: ['bytes', 1048576], mebibytes: ['bytes', 1048576], gibibyte: ['bytes', 1073741824], gibibytes: ['bytes', 1073741824],
  ms: ['ms', 1], millisecond: ['ms', 1], milliseconds: ['ms', 1], s: ['ms', 1000], sec: ['ms', 1000], secs: ['ms', 1000], second: ['ms', 1000], seconds: ['ms', 1000],
  min: ['ms', 60000], mins: ['ms', 60000], minute: ['ms', 60000], minutes: ['ms', 60000], h: ['ms', 3600000], hr: ['ms', 3600000], hrs: ['ms', 3600000], hour: ['ms', 3600000], hours: ['ms', 3600000],
  day: ['ms', 86400000], days: ['ms', 86400000], week: ['ms', 604800000], weeks: ['ms', 604800000],
  px: ['pixels', 1], pixel: ['pixels', 1], pixels: ['pixels', 1], megapixel: ['pixels', 1e6], megapixels: ['pixels', 1e6],
  file: ['files', 1], files: ['files', 1], page: ['pages', 1], pages: ['pages', 1],
};
const wordNumbers: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
const numberPattern = `(?:[+-]?(?:\\d[\\d,]*(?:\\.\\d+)?|\\.\\d+)(?:e[+-]?\\d+)?|${Object.keys(wordNumbers).join('|')})`;
const units = Object.keys(unitScales).sort((a, b) => b.length - a.length).join('|');
// A number word must stand alone (Portuguese "zeros" is not zero + s); \\b after the magnitude: French "40 millions" is not "40 million" + the unit "s" (2026-11-20).
const quantityPattern = new RegExp(`(?<![\\w.])(${numberPattern})(?:(?<=\\d)|(?![A-Za-zÀ-ÿ]))(?:\\s*(million|thousand|billion)\\b)?\\s*(${units}|[kmgt]bps)(?:\\s*(?:/|per\\s+)\\s*(${units}))?\\b`, 'gi');
const currencyNames: Record<string, string> = { dollars: 'USD', dollar: 'USD', euros: 'EUR', euro: 'EUR', pounds: 'GBP', pound: 'GBP', yen: 'JPY', yuan: 'CNY', rupees: 'INR', rupee: 'INR' };
const currencyCodes = [...Intl.supportedValuesOf('currency'), 'BTC', 'ETH', ...Object.keys(currencyNames)].join('|');
const currencyPattern = new RegExp(`([$€£¥₹₩₽₺₴₫₱₦₪฿₸])\\s*(${numberPattern})|(?<![A-Za-zÀ-ÿ])(${numberPattern})(?![A-Za-zÀ-ÿ])\\s*(${currencyCodes})\\b|\\b(${currencyCodes})\\b\\s*(${numberPattern})`, 'gi'); // numbers and codes must stand alone: German "gelten" is not GEL + ten, French "teneur" is not ten + EUR
const numeric = (value: string) => wordNumbers[value.toLowerCase()] ?? Number(value.replace(/,/g, ''));
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b)) * 1e-10;
const magnitudes: Record<string, number> = { million: 1e6, thousand: 1e3, billion: 1e9 };
const bitRates: Record<string, number> = { kbps: .125, mbps: 125, gbps: 125000, tbps: 125000000 };

export interface LegalSettings {
  refundDays: number;
  amounts?: readonly { currency: string; amountMinor: number }[];
}
function quantities(manifests: readonly ToolManifest[], skus: readonly DiscoverySku[], legal?: LegalSettings) {
  const allowed: [string, number][] = [];
  for (const manifest of manifests) {
    allowed.push(['bytes', manifest.accepts.maxBytes], ['bytes/files', manifest.accepts.maxBytes], ['files', manifest.accepts.maxFiles]);
    for (const [key, value] of Object.entries(manifest.freeLimits)) {
      if (/pixels/i.test(key)) allowed.push(['pixels', value]);
      if (/bytes/i.test(key)) allowed.push(['bytes', value]);
      if (/ms$/i.test(key)) allowed.push(['ms', value]);
      if (/seconds$/i.test(key)) allowed.push(['ms', value * 1000]);
      if (/pages$/i.test(key)) allowed.push(['pages', value]);
      if (/files$/i.test(key)) allowed.push(['files', value]);
    }
    for (const row of manifest.benchmarks) {
      allowed.push(['bytes', row.inputBytes], ['ms', row.medianMs]);
      if (row.medianMs > 0) allowed.push(['bytes/ms', row.inputBytes / row.medianMs]);
    }
  }
  for (const sku of skus) allowed.push(['ms', sku.durationSeconds * 1000]);
  if (legal) allowed.push(['ms', legal.refundDays * 86400000]);
  return allowed;
}

export function truthProblems(text: string, manifests: readonly ToolManifest[], skus: readonly DiscoverySku[] = [], legal?: LegalSettings): string[] {
  const problems = bannedClaims(text, manifests.length > 0 && manifests.every(onlyLosslessOutputs)).map(word => `Banned claim: ${word}`);
  const allowed = quantities(manifests, skus, legal);
  for (const match of text.matchAll(quantityPattern)) {
    const amount = numeric(match[1]!) * (magnitudes[match[2]?.toLowerCase() ?? ''] ?? 1);
    const rawUnit = match[3]!.toLowerCase();
    const [unit, scale] = unitScales[rawUnit] ?? ['bytes/ms', bitRates[rawUnit]! * (match[3]!.includes('B') ? 8 : 1)];
    const denominator = match[4] ? unitScales[match[4].toLowerCase()] : undefined;
    // Counts are not time, size or speed claims; count rates are speed claims.
    if (!denominator && (unit === 'files' || unit === 'pages')) continue;
    const dimension = denominator ? `${unit}/${denominator[0]}` : unit;
    const value = amount * scale / (denominator?.[1] ?? 1);
    // Rounded labels must match the shared formatter for a declared size.
    // They cannot authorize speeds or unrelated quantities.
    const sizeLabel = (!denominator || denominator[0] === 'files') && allowed.some(([kind, bytes]) => {
      if (kind !== (denominator ? 'bytes/files' : 'bytes')) return false;
      const [number, label] = formatFileSize(bytes).split(' ');
      return amount === numeric(number!) && rawUnit === label!.toLowerCase();
    });
    if (!sizeLabel && !allowed.some(([kind, candidate]) => kind === dimension && close(value, candidate))) problems.push(`Unsupported quantity: ${match[0]}`);
  }
  const symbols: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR', '₩': 'KRW', '₽': 'RUB', '₺': 'TRY', '₴': 'UAH', '₫': 'VND', '₱': 'PHP', '₦': 'NGN', '₪': 'ILS', '฿': 'THB', '₸': 'KZT' };
  for (const match of text.matchAll(currencyPattern)) {
    const rawCurrency = match[4] ?? match[5] ?? '';
    const currency = match[1] ? symbols[match[1]] : currencyNames[rawCurrency.toLowerCase()] ?? rawCurrency.toUpperCase();
    const value = numeric((match[2] ?? match[3] ?? match[6])!);
    if (!skus.some(sku => sku.currency === currency && close(sku.priceMinor / 100, value)) && !legal?.amounts?.some(amount => amount.currency === currency && close(amount.amountMinor / 100, value))) problems.push(`Unsupported currency amount: ${match[0]}`);
  }
  for (const match of text.matchAll(/\b(?:scanned|OCR)\b/gi)) {
    const start = match.index!;
    const sentenceStart = Math.max(text.lastIndexOf('.', start - 1), text.lastIndexOf('\n', start - 1), text.lastIndexOf('。', start - 1)) + 1;
    const context = text.slice(sentenceStart, start + 220);
    // English, plus the Spanish, Japanese and Chinese wording used in i18n/ (planner, 2026-11-19).
    const disclaimers = [
      /\b(?:scanned|scans|OCR)\b[^.!?]{0,130}\b(?:not supported|not included|not available)|\b(?:no|without)\s+OCR\b|\b(?:do|does) not support\s+(?:scanned|OCR)\b/i,
      /\bno se (?:admite|admiten|incluye|incluyen|ofrece|hace)\b[^.!?]{0,130}\bOCR\b|\bOCR\b[^.!?]{0,130}\bno (?:se )?(?:admite|admiten|incluye|está disponible|están disponibles)\b|\b(?:sin|ni)\s+OCR\b|OCR en otro lugar/i,
      /OCR[^。]{0,60}(?:対応して(?:い)?ません|非対応|含まれ(?:てい)?ません|行いません|できません)|(?:対応しておらず|対応していない)[^。]{0,60}OCR|OCRは別のツール/,
      /(?:不支持|暂不支持|不提供|不包含|没有)[^。]{0,60}OCR|OCR[^。]{0,60}(?:不支持|暂不支持|不提供|不包含)|其他工具进行 OCR/,
      // French, German, Portuguese, Italian (2026-11-20), including advice to use an OCR tool elsewhere.
      /OCR[^.!?]{0,80}(?:ne sont pas pris|ne sont pas prises|n[’']est pas inclus|non pris en charge)|outil d[’']OCR ailleurs/i,
      /OCR[^.!?]{0,80}(?:nicht unterstützt|nicht enthalten|ebenfalls nicht)|woanders mit OCR/i,
      /OCR[^.!?]{0,80}não (?:são|é|está) (?:suportad|compatíve|incluíd)|(?:não há|sem) suporte[^.!?]{0,120}OCR|não há OCR|OCR em outro lugar/i,
      /OCR[^.!?]{0,80}non (?:sono |è )?(?:supportat|inclus)|OCR altrove|strumento con OCR/i,
    ];
    if (!disclaimers.some(pattern => pattern.test(context))) problems.push(`Missing unsupported disclaimer near: ${match[0]}`);
  }
  return problems;
}

export function htmlTruthProblems(html: string, manifests: readonly ToolManifest[], skus: readonly DiscoverySku[] = [], legal?: LegalSettings): string[] {
  const dom = new JSDOM(html), document = dom.window.document;
  const problems: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === 'string') problems.push(...truthProblems(value, manifests, skus, legal));
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      const node = value as Record<string, unknown>;
      if (node['@type'] === 'Question') {
        const answer = node.acceptedAnswer as Record<string, unknown> | undefined;
        problems.push(...truthProblems(`${node.name} ${answer?.text ?? ''}`, manifests, skus, legal));
        return;
      }
      if (node['@type'] === 'Offer') {
        const free = String(node['@id']).endsWith('#free') && Number(node.price) === 0;
        if (!free && !skus.some(sku => sku.id === node.sku && sku.currency === node.priceCurrency && close(sku.priceMinor / 100, Number(node.price)))) problems.push('Offer price is not backed by configured SKU data');
      }
      Object.values(node).forEach(walk);
    }
  };
  try {
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try { walk(JSON.parse(script.textContent ?? '')); } catch { problems.push('Invalid JSON-LD'); }
    }
    for (const node of document.querySelectorAll('script, style, template')) node.remove();
    for (const node of document.querySelectorAll('meta[content], [alt], [aria-label], [title]')) {
      for (const attribute of ['content', 'alt', 'aria-label', 'title']) {
        const value = node.getAttribute(attribute);
        if (value) problems.push(...truthProblems(value, manifests, skus, legal));
      }
    }
    // Preserve element boundaries so the guard sees numbers and units split by tags.
    const texts: string[] = [];
    const iterator = document.createTreeWalker(document, 4);
    while (iterator.nextNode()) texts.push(iterator.currentNode.textContent ?? '');
    problems.push(...truthProblems(texts.join(' ').replace(/\s+/g, ' '), manifests, skus, legal));
    problems.push(...truthProblems(document.body.textContent ?? '', manifests, skus, legal));
    if (/\bDone in\s+(?:\d+(?:\.\d+)?|\.\d+)\s*(?:ms|s|seconds?|milliseconds?)\b/i.test(document.body.textContent ?? '')) problems.push('Completion durations are runtime only');
  } finally { dom.window.close(); }
  return [...new Set(problems)];
}

/** Keep one tool's measurements from authorizing another tool's claims. */
export function llmsTruthProblems(text: string, manifests: readonly ToolManifest[], skus: readonly DiscoverySku[] = [], legal?: LegalSettings): string[] {
  return text.split(/(?=^## )/m).flatMap(section => {
    const title = section.match(/^## (.+)/)?.[1];
    const manifest = manifests.find(manifest => manifest.content.en.title === title);
    return truthProblems(section, manifest ? [manifest] : manifests, skus, legal);
  });
}

/** Check static component copy while allowing measured values through the formatter.
 * Interpolated time units need formatDuration; literal/static durations still fail.
 */
export function componentTruthProblems(source: string, manifests: readonly ToolManifest[]): string[] {
  const tree = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
  const problems: string[] = [];
  const visit = (node: Node): void => {
    // Layout dimensions are CSS, not product claims.
    if (node.type === 'ObjectProperty' && node.key.type === 'Identifier' && node.key.name === 'gridTemplateColumns') return;
    if (node.type === 'JSXAttribute' && node.name.type === 'JSXIdentifier' && ['style', 'media'].includes(node.name.name)) return;
    if (node.type === 'StringLiteral' || node.type === 'JSXText') problems.push(...truthProblems(node.value, manifests));
    if (node.type === 'TemplateLiteral') {
      let text = node.quasis[0]?.value.cooked ?? '';
      node.expressions.forEach((expression, index) => {
        const measured = expression.type === 'CallExpression' && expression.callee.type === 'Identifier' && expression.callee.name === 'formatDuration';
        const literal = expression.type === 'NumericLiteral' || expression.type === 'StringLiteral';
        const tail = node.quasis[index + 1]?.value.cooked ?? '';
        if (/^\s*(?:ms|s|seconds?|milliseconds?)\b/.test(tail) && !measured && !literal) problems.push('Runtime durations must use formatDuration');
        text += literal ? expression.value : measured ? '{measured}' : '{value}';
        text += tail;
      });
      problems.push(...truthProblems(text, manifests));
    }
    for (const [key, value] of Object.entries(node)) {
      if (['loc','start','end','comments','tokens'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach(child => { if(child && typeof child.type === 'string') visit(child); });
      else if (value && typeof value === 'object' && 'type' in value) visit(value as Node);
    }
  };
  visit(tree);
  return [...new Set(problems)];
}
