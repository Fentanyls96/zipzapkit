const numbers = new Map<string, Intl.NumberFormat>();
export function formatNumber(value: number, locale = 'en'): string {
  if (!numbers.has(locale)) numbers.set(locale, new Intl.NumberFormat(locale));
  return numbers.get(locale)!.format(value);
}
/** Decimal file sizes, shared by workspaces and generated discovery copy. */
export function formatFileSize(bytes: number, locale = 'en'): string {
  let scale = bytes >= 1e6 ? 1e6 : bytes >= 1000 ? 1000 : 1;
  if (scale === 1000 && Math.round(bytes / scale) === 1000) scale = 1e6;
  const value = bytes / scale;
  const digits = scale > 1 && Math.round(value * 10) < 100 ? 1 : 0;
  const key = `${locale}:${digits}`;
  if (!numbers.has(key)) numbers.set(key, new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  const number = numbers.get(key)!.format(value);
  return `${number} ${scale === 1e6 ? 'MB' : scale === 1000 ? 'KB' : 'B'}`;
}

/** English count families live in the catalog as key / keyOne. */
export function formatCount(catalog: Record<string, string>, key: string, count: number, values: Record<string, string | number> = {}, locale = 'en'): string {
  const template = (count === 1 ? catalog[`${key}One`] : undefined) ?? catalog[key]!;
  const params: Record<string, string | number> = { n: count, ...values };
  return template.replace(/\{(\w+)\}/g, (token, name: string) => name in params ? (typeof params[name] === 'number' ? formatNumber(params[name], locale) : String(params[name])) : token);
}
