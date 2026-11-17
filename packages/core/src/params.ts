import type { JsonValue, ParamsSchema, ParamSpec } from './contract.js';

function validate(spec: ParamSpec, value: unknown): JsonValue | undefined {
  switch (spec.type) {
    case 'boolean': return value === true || value === 'true' ? true : value === false || value === 'false' ? false : undefined;
    case 'enum': return typeof value === 'string' && spec.values.includes(value) ? value : undefined;
    case 'string': return typeof value === 'string' ? value.slice(0, spec.maxLength) : undefined;
    case 'number': {
      if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return undefined;
      const number = Number(value);
      if (!Number.isFinite(number)) return undefined;
      let clamped = Math.min(spec.max, Math.max(spec.min, number));
      if (spec.step && spec.step > 0) clamped = spec.min + Math.round((clamped - spec.min) / spec.step) * spec.step;
      return Math.min(spec.max, Math.max(spec.min, Number(clamped.toPrecision(14))));
    }
  }
}
/** Structural query reader, so engines need neither DOM nor URLSearchParams. */
export function resolveParams(schema: ParamsSchema, presetParams: Record<string, JsonValue> = {}, query: { get(key: string): string | null } | Record<string, string | undefined> = {}): Record<string, JsonValue> {
  const result: Record<string, JsonValue> = {};
  for (const [key, spec] of Object.entries(schema)) {
    let value: JsonValue = validate(spec, spec.default) ?? spec.default;
    const preset = validate(spec, presetParams[key]);
    if (preset !== undefined) value = preset;
    if (spec.url !== false) {
      const raw = typeof query.get === 'function' ? query.get(key) : (query as Record<string, string | undefined>)[key];
      const selected = validate(spec, raw);
      if (selected !== undefined) value = selected;
    }
    result[key] = value;
  }
  return result;
}
