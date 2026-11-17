const kinds: [RegExp, string][] = [[/^pdf$/, 'pdf'], [/^(jpe?g|png|webp|gif|avif|svg)$/, 'image'], [/^(xlsx|csv|tsv|json|jsonl|ndjson)$/, 'table'], [/^(docx?|md|markdown|txt|html?)$/, 'doc'], [/^zip$/, 'zip']];
export function fileBadge(name: string, other: string) {
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
  return { label: (extension || other).slice(0, 4).toUpperCase(), kind: kinds.find(([pattern]) => pattern.test(extension))?.[1] ?? 'other' };
}
