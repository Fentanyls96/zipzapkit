import type { ArtifactRef, EngineContext } from '@repo/core/contract';

export function check(ctx: EngineContext) {
  if (ctx.signal.aborted) throw { code: 'cancelled' };
}

export async function readFile(ref: ArtifactRef, limit: number, ctx: EngineContext): Promise<Uint8Array> {
  if (!Number.isSafeInteger(ref.bytes) || ref.bytes < 0) throw { code: 'intake-invalid' };
  if (ref.bytes > limit) throw { code: 'file-too-large' };
  const bytes = await ctx.files.read(ref);
  check(ctx);
  if (bytes.length > limit) throw { code: 'file-too-large' };
  return bytes;
}

export function fileName(name: string): string {
  return (name.split(/[\\/]/).at(-1) ?? '').replace(/[\x00-\x1f\x7f]/g, '_') || 'text';
}

export function baseName(name: string): string {
  return fileName(name).replace(/\.[^.]*$/, '').replace(/^\.+/, '').slice(0, 110) || 'text';
}

export async function writeFiles(files: { text: string; name: string; type: string }[], ctx: EngineContext) {
  const outputs: ArtifactRef[] = [];
  const encoder = new TextEncoder();
  try {
    for (const { text, name, type } of files) {
      check(ctx);
      outputs.push(await ctx.files.write(encoder.encode(text), { name, type }));
    }
    check(ctx);
    return outputs;
  } catch (error) {
    await Promise.allSettled(outputs.map(output => ctx.files.remove(output.id)));
    throw error;
  }
}
