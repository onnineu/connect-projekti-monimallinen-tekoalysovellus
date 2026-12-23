import type { ApiError } from '../../shared/errors.ts';

export type Category = 'claude' | 'gpt' | 'gemini' | 'auto';

export interface ModelInfo {
  id: string;
  /** Pysyvä tunniste, jota OpenRouter voi käyttää vastauksen model-kentässä. */
  slug: string;
  name: string;
  maker: string;
  category: Category;
  contextLength: number | null;
  /** Dollaria miljoonaa tokenia kohden. null = hinta vaihtelee tai ei tiedossa. */
  promptPrice: number | null;
  completionPrice: number | null;
  reasoning: boolean;
  expires: string | null;
  /** "Uusin"-aliaksilla: malli, johon alias juuri nyt osoittaa. */
  aliasOf: string | null;
}

export type AnswerStatus = 'streaming' | 'done' | 'stopped' | 'error';

/** Yksi tekoälyn vastaus. Sama muoto chatissa, vertailussa ja yhdistämisessä. */
export interface Answer {
  /** Malli, jolta kysyttiin. */
  model: string;
  /** Malli, joka OpenRouterin mukaan vastasi. */
  actualModel: string | null;
  content: string;
  status: AnswerStatus;
  error: ApiError | null;
  startedAt: number;
  ms: number | null;
  cost: number | null;
  /** Vastaus loppui mallin enimmäispituuteen. */
  truncated?: boolean;
}

export interface UserMessage {
  id: string;
  role: 'user';
  content: string;
}

export interface AssistantMessage extends Answer {
  id: string;
  role: 'assistant';
}

export type Message = UserMessage | AssistantMessage;

export interface Chat {
  id: string;
  title: string;
  model: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

export interface CompareAnswer extends Answer {
  id: string;
  /** Otetaanko vastaus mukaan yhdistämiseen. */
  included: boolean;
}

export interface Comparison {
  id: string;
  title: string;
  question: string;
  answers: CompareAnswer[];
  merged: Answer | null;
  createdAt: number;
  updatedAt: number;
}
