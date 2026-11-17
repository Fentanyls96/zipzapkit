/** Brief v3: technical language belongs below the first screen. */
export const firstScreenWords = /\b(?:worker|WebAssembly|WebGPU|OPFS|client[ -]side|manifest|artifact|bytes|intake)\b/i;
export function voiceProblems(value: unknown, path = 'copy'): string[] {
  if (typeof value === 'string') {
    const banned = [...value.matchAll(/\b(?:simply|just|easily|powerful|seamless)\b|!/gi)];
    return banned.map(match => `${path}: banned wording ${match[0]}`);
  }
  return value && typeof value === 'object' ? Object.entries(value).flatMap(([key, child]) => voiceProblems(child, `${path}.${key}`)) : [];
}
export function faqProblems(faq: readonly { q: string; a: string }[]): string[] {
  return faq.flatMap(({a}, i) => (a.match(/[.!?](?:\s|$)/g)?.length ?? 0) > 2 ? [`FAQ ${i + 1}: more than two sentences`] : []);
}

/** About and 404 use the same brief voice throughout their reading column. */
export function pageVoiceProblems(copy: { headings: readonly string[]; lines: readonly string[]; buttons: readonly string[] }): string[] {
  const problems = voiceProblems(copy);
  for (const [kind, texts] of Object.entries(copy)) {
    const limit = kind === 'headings' ? 6 : kind === 'buttons' ? 3 : 12;
    for (const text of texts) {
      if (text.trim().split(/\s+/).length > limit) problems.push(`${kind}: over ${limit} words`);
      if (firstScreenWords.test(text) || /\bpage memory\b/i.test(text)) problems.push(`${kind}: technical wording`);
    }
  }
  return problems;
}
