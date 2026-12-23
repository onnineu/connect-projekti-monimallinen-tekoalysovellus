import type { ApiError } from '../../shared/errors.ts';

export type AnswerStatus = 'streaming' | 'done' | 'stopped' | 'error';

/** Yksi tekoälyn vastaus. Sama muoto chatissa, vertailussa ja yhdistämisessä. */
export interface Answer {
  /** Malli, jolta kysyttiin. */
  model: string;
  /** Malli, joka yrityksen mukaan vastasi. */
  actualModel: string | null;
  content: string;
  status: AnswerStatus;
  error: ApiError | null;
  startedAt: number;
  ms: number | null;
  /** Kysymyksen ja vastauksen tokenit yhteensä. Puuttuu vanhoista keskusteluista. */
  tokens?: number | null;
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
  /** Tarkka malli tai pelkkä tekoäly, esim. "anthropic/". Ks. resolveModel. */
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
