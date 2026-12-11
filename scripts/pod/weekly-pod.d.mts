type Chair = "gossip" | "sceptic";
type Host = { id: string; first: string; pronouns?: string | null };

export const POD_GAP_SECONDS: number;
export const POD_LOUDNESS: string;
export const POD_BITRATE: string;
export const POD_MAX_SECONDS: number;
export const POD_VOICE_SPEED: number;
export function podVoices(hosts: Record<Chair, Host>): Record<Chair, string>;
export function podSayable(text: unknown): string;
export function podJoinArgs(files: string[], out: string, opts?: { title?: string; week?: string; gap?: number }): string[];
export function podTranscript(episode: { turns: { host: Chair; text: string }[]; hosts: Record<Chair, Host> }): string;
