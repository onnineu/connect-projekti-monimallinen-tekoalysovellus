/**
 * Claudessa julkaistu versio (npm run build:claude). Sivu toimii claude.ai:n sisällä ja kysyy Claudelta katsojan
 * omalla Claude-tilillä, joten avainta ei tarvita. Claude estää yhteydet muihin yrityksiin.
 */
export const IN_CLAUDE = import.meta.env.MODE === 'claude';

/** Clauden sivulle tarjoamat toiminnot, siltä osin kuin sovellus käyttää niitä. */
export type Sample = (
  input: { role: 'user' | 'assistant'; content: string }[],
  options: {
    signal: AbortSignal;
    cache: false;
    model: string;
    modelTier: ModelTier;
    onText: (update: { text: string }) => void;
  },
) => Promise<{ text: string; truncated: boolean; modelApplied?: string }>;
export type ModelTier = 'quick' | 'default' | 'complex';

type Unsubscribe = () => void;
export interface Dictation {
  start(): Promise<void>;
  stop(): Promise<void>;
  onPartial(handler: (event: { text: string }) => void): Unsubscribe;
  onFinal(handler: (event: { text: string }) => void): Unsubscribe;
  onState(handler: (event: { state: 'idle' | 'starting' | 'listening' | 'finishing' }) => void): Unsubscribe;
}
export interface ReadAloud {
  speak(lines: { text: string }[]): Promise<unknown>;
  stop(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  onState(handler: (event: { state: 'idle' | 'starting' | 'speaking' | 'paused' }) => void): Unsubscribe;
}

interface Capabilities {
  sample: Sample;
  dictation: Dictation;
  tts: ReadAloud;
}
interface Typed {
  question?: string;
  drafts?: Record<string, string>;
}
interface ClaudeHost {
  use(name: string): Promise<unknown>;
  /** Säilyttää kirjoitetun tekstin, kun sivusta julkaistaan uusi versio. */
  hot?: { snapshot?: (read: () => Typed) => void; ready?: (start: (data: Typed) => void) => void; data?: Typed };
}
declare global {
  interface Window {
    claude?: ClaudeHost;
  }
}

/** null = toimintoa ei ole tässä näkymässä. */
export async function use<Name extends keyof Capabilities>(name: Name): Promise<Capabilities[Name] | null> {
  try {
    return ((await window.claude?.use(name)) as Capabilities[Name] | undefined) ?? null;
  } catch {
    return null;
  }
}

export function keepTyped(read: () => Typed, restore: (typed: Typed) => void): void {
  const hot = window.claude?.hot;
  hot?.snapshot?.(read);
  const start = (data: Typed | undefined) => restore(data ?? {});
  if (hot?.ready) hot.ready(start);
  else start(hot?.data);
}
