import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ModelInfo } from '../../shared/ais.ts';
import type { Chat, Comparison } from './types.ts';

interface ConnectDB extends DBSchema {
  chats: { key: string; value: Chat };
  comparisons: { key: string; value: Comparison };
  cache: { key: string; value: { models: ModelInfo[]; fetchedAt: number } };
}

let connection: Promise<IDBPDatabase<ConnectDB>> | undefined;

/** Keskustelut elävät vain tässä selaimessa. Palvelimelle niitä ei tallenneta. */
export function db(): Promise<IDBPDatabase<ConnectDB>> {
  connection ??= openDB<ConnectDB>('connect', 1, {
    upgrade(database) {
      database.createObjectStore('chats', { keyPath: 'id' });
      database.createObjectStore('comparisons', { keyPath: 'id' });
      database.createObjectStore('cache');
    },
  });
  return connection;
}

type Saved = 'chats' | 'comparisons';
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let onSaveError: () => void = () => {};

export function setSaveErrorHandler(handler: () => void): void {
  onSaveError = handler;
}

/** Tallentaa pienellä viiveellä, jotta striimaava vastaus ei kirjoita levylle joka sanalla. */
export function saveSoon<S extends Saved>(store: S, id: string, read: () => ConnectDB[S]['value'] | undefined): void {
  if (timers.has(id)) return;
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      const value = read();
      if (!value) return;
      db()
        .then((database) => database.put(store, value))
        .catch(() => onSaveError());
    }, 300),
  );
}

export function cancelSave(id: string): void {
  clearTimeout(timers.get(id));
  timers.delete(id);
}
