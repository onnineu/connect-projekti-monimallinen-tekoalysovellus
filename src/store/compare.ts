import { create } from 'zustand';
import { aiOf } from '../../shared/ais.ts';
import { newAnswer, runAnswer, settleAnswer } from '../lib/answer.ts';
import { cancelSave, db, saveSoon } from '../lib/db.ts';
import { titleFrom } from '../lib/format.ts';
import { mergeMessages } from '../lib/mergePrompt.ts';
import { IN_CLAUDE } from '../lib/claude.ts';
import { CLAUDE_MODELS } from '../lib/claudeModels.ts';
import { anyModel, modelName, nextModel, REACHABLE } from '../lib/models.ts';
import type { Answer, CompareAnswer, Comparison } from '../lib/types.ts';
import { connectedAis, currentModel, ensureReady, noteError, questionFor } from './auth.ts';
import { useModels } from './models.ts';
import { readSetting, writeSetting } from './ui.ts';

export const MIN_MODELS = 2;
export const MAX_MODELS = 3;

interface CompareState {
  comparisons: Record<string, Comparison>;
  /** Näytettävä vertailu. null = uuden vertailun lomake. */
  current: string | null;
  question: string;
  models: string[];
  /** null = käytetään ensimmäistä yhdistettyä tekoälyä. */
  mergeModel: string | null;
  init: () => Promise<void>;
  setQuestion: (question: string) => void;
  setModelAt: (index: number, model: string) => void;
  addModel: () => void;
  removeModelAt: (index: number) => void;
  setMergeModel: (model: string) => void;
  startNew: () => void;
  show: (id: string) => void;
  run: () => void;
  /** Kysyy uudelleen, halutessa toiselta mallilta. */
  retry: (id: string, answerId: string, model?: string) => void;
  stop: (id: string, answerId: string) => void;
  toggleIncluded: (id: string, answerId: string) => void;
  merge: (id: string) => void;
  stopMerge: (id: string) => void;
  rename: (id: string, title: string) => void;
  remove: (id: string) => void;
  removeAll: () => Promise<void>;
}

const running = new Map<string, AbortController>();
const mergeKey = (id: string) => `${id}:merge`;

export const mergeable = (answer: CompareAnswer) =>
  answer.included && answer.content.trim().length > 0 && answer.status !== 'streaming';

export const useCompare = create<CompareState>()((set, get) => {
  const update = (id: string, change: (comparison: Comparison) => Comparison) => {
    const comparison = get().comparisons[id];
    if (!comparison) return;
    set({ comparisons: { ...get().comparisons, [id]: change(comparison) } });
    saveSoon('comparisons', id, () => get().comparisons[id]);
  };

  const patchAnswer = (id: string, answerId: string, change: Partial<Answer>) =>
    update(id, (c) => ({ ...c, answers: c.answers.map((a) => (a.id === answerId ? { ...a, ...change } : a)) }));

  const ask = async (id: string, answer: CompareAnswer) => {
    const abort = new AbortController();
    running.set(answer.id, abort);
    const question = get().comparisons[id]?.question ?? '';
    const failure = await runAnswer(questionFor(answer.model, [{ role: 'user', content: question }]), abort.signal, (change) =>
      patchAnswer(id, answer.id, change),
    );
    if (running.get(answer.id) === abort) running.delete(answer.id);
    noteError(aiOf(answer.model), failure);
  };

  const stopAll = (comparison: Comparison) => {
    for (const answer of comparison.answers) running.get(answer.id)?.abort();
    running.get(mergeKey(comparison.id))?.abort();
  };

  return {
    comparisons: {},
    current: readSetting('comparison'),
    question: '',
    models: IN_CLAUDE ? CLAUDE_MODELS.slice(0, MAX_MODELS).map((m) => m.id) : REACHABLE.map(anyModel),
    mergeModel: readSetting('mergeModel'),

    init: async () => {
      const saved = await db()
        .then((database) => database.getAll('comparisons'))
        .catch(() => []);
      const comparisons = Object.fromEntries(
        saved.map((c) => [c.id, { ...c, answers: c.answers.map(settleAnswer), merged: c.merged && settleAnswer(c.merged) }]),
      );
      const { current } = get();
      set({ comparisons, current: current && comparisons[current] ? current : null });
    },

    setQuestion: (question) => set({ question }),
    setModelAt: (index, model) => set({ models: get().models.map((m, i) => (i === index ? model : m)) }),
    addModel: () => {
      const { models } = get();
      if (models.length < MAX_MODELS) set({ models: [...models, nextModel(useModels.getState().models, connectedAis(), models.map(currentModel))] });
    },
    removeModelAt: (index) => {
      if (get().models.length > MIN_MODELS) set({ models: get().models.filter((_, i) => i !== index) });
    },
    setMergeModel: (mergeModel) => {
      writeSetting('mergeModel', mergeModel);
      set({ mergeModel });
    },

    startNew: () => {
      writeSetting('comparison', null);
      set({ current: null, question: '' });
    },
    show: (id) => {
      writeSetting('comparison', id);
      set({ current: id });
    },

    run: () => {
      const question = get().question.trim();
      const models = get().models.map(currentModel);
      if (!question || !ensureReady(models)) return;
      const now = Date.now();
      const comparison: Comparison = {
        id: crypto.randomUUID(),
        title: titleFrom(question),
        question,
        answers: models.map((model) => ({ ...newAnswer(model), id: crypto.randomUUID(), included: true })),
        merged: null,
        createdAt: now,
        updatedAt: now,
      };
      set({ comparisons: { ...get().comparisons, [comparison.id]: comparison }, question: '' });
      get().show(comparison.id);
      saveSoon('comparisons', comparison.id, () => get().comparisons[comparison.id]);
      for (const answer of comparison.answers) void ask(comparison.id, answer);
    },

    retry: (id, answerId, model) => {
      const answer = get().comparisons[id]?.answers.find((a) => a.id === answerId);
      const next = currentModel(model ?? answer?.model ?? '');
      if (!answer || answer.status === 'streaming' || !ensureReady([next])) return;
      const fresh = { ...answer, ...newAnswer(next), truncated: false };
      patchAnswer(id, answerId, fresh);
      void ask(id, fresh);
    },

    stop: (_id, answerId) => running.get(answerId)?.abort(),

    toggleIncluded: (id, answerId) =>
      update(id, (c) => ({ ...c, answers: c.answers.map((a) => (a.id === answerId ? { ...a, included: !a.included } : a)) })),

    merge: (id) => {
      const comparison = get().comparisons[id];
      if (!comparison || comparison.merged?.status === 'streaming') return;
      const chosen = comparison.answers.filter(mergeable);
      const model = currentModel(get().mergeModel ?? '');
      if (chosen.length < 2 || !ensureReady([model])) return;

      const { models } = useModels.getState();
      const abort = new AbortController();
      running.set(mergeKey(id), abort);
      update(id, (c) => ({ ...c, merged: newAnswer(model), updatedAt: Date.now() }));

      const sources = chosen.map((a) => ({ name: modelName(models, a.actualModel ?? a.model), content: a.content }));
      void runAnswer(questionFor(model, mergeMessages(comparison.question, sources)), abort.signal, (change) =>
        update(id, (c) => (c.merged ? { ...c, merged: { ...c.merged, ...change } } : c)),
      ).then((failure) => noteError(aiOf(model), failure));
    },

    stopMerge: (id) => running.get(mergeKey(id))?.abort(),

    rename: (id, title) => {
      const clean = title.trim().slice(0, 100);
      if (clean) update(id, (c) => ({ ...c, title: clean }));
    },

    remove: (id) => {
      const comparison = get().comparisons[id];
      if (!comparison) return;
      stopAll(comparison);
      cancelSave(id);
      const comparisons = { ...get().comparisons };
      delete comparisons[id];
      set({ comparisons });
      if (get().current === id) get().startNew();
      db()
        .then((database) => database.delete('comparisons', id))
        .catch(() => {});
    },

    removeAll: async () => {
      for (const comparison of Object.values(get().comparisons)) {
        stopAll(comparison);
        cancelSave(comparison.id);
      }
      set({ comparisons: {} });
      get().startNew();
      await db()
        .then((database) => database.clear('comparisons'))
        .catch(() => {});
    },
  };
});
