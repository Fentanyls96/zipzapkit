export function movieInfo(bytes: Buffer): { duration: number; tracks: string[] };
export function waveInfo(bytes: Buffer): { channels: number; rate: number; frames: number; data: Buffer };
export function mp4VideoPackets(bytes: Buffer): Buffer[];
export function mkvVideoPackets(bytes: Buffer): Buffer[];
