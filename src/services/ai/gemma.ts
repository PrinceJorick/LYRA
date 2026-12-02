import * as FileSystem from 'expo-file-system/legacy';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import type { LlamaContext } from 'llama.rn';
import { KEYS, loadJson, saveJson } from '../storage';
import type { LocalModelRuntime } from './index';

/**
 * Gemma 4 on this phone, through llama.cpp (llama.rn). The model is downloaded once on request (never bundled in
 * the APK), checked by size, and loaded only while the assistant is open. Text-only, quantised Q4_0 GGUF from
 * ggml-org on Hugging Face. Answers stay on the phone. See docs/AI_ASSISTANT.md.
 */

export type GemmaId = 'e2b' | 'e4b';
export const GEMMA_MODELS: Record<GemmaId, { name: string; file: string; bytes: number; note: string }> = {
  e2b: { name: 'Gemma 4 E2B', file: 'gemma-4-E2B-it-Q4_0.gguf', bytes: 2_841_481_184, note: 'Recommended: faster, about 3 GB of memory' },
  e4b: { name: 'Gemma 4 E4B', file: 'gemma-4-E4B-it-Q4_0.gguf', bytes: 4_590_807_392, note: 'Better answers, slower; needs about 5 GB of free memory' },
};
const url = (id: GemmaId) =>
  `https://huggingface.co/ggml-org/gemma-4-${id.toUpperCase()}-it-GGUF/resolve/main/${GEMMA_MODELS[id].file}`;
const RECORDS_MAX = 1800; // characters of record context: enough for the selected window, quick to process
const DIR = `${FileSystem.documentDirectory ?? ''}models/`;
const path = (id: GemmaId) => `${DIR}${GEMMA_MODELS[id].file}`;
export const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;

export interface GemmaSnapshot {
  supported: boolean;
  selected: GemmaId;
  installed: Partial<Record<GemmaId, boolean>>;
  download: { id: GemmaId; received: number; total: number } | null;
  status: 'idle' | 'loading' | 'ready' | 'generating' | 'error';
  error: string | null;
}

let snap: GemmaSnapshot = {
  supported: Platform.OS !== 'web', selected: 'e2b', installed: {}, download: null, status: 'idle', error: null,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<GemmaSnapshot>) => {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
};

let ctx: LlamaContext | null = null;
let ctxId: GemmaId | null = null;
let task: FileSystem.DownloadResumable | null = null;

/** llama.rn loaded lazily: a build without it (Expo Go, web, older APK) only loses the model, never crashes. */
function llama(): typeof import('llama.rn') | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('llama.rn') as typeof import('llama.rn');
  } catch {
    return null;
  }
}

async function refresh() {
  const installed: GemmaSnapshot['installed'] = {};
  for (const id of Object.keys(GEMMA_MODELS) as GemmaId[]) {
    const info = await FileSystem.getInfoAsync(path(id)).catch(() => null);
    installed[id] = !!info?.exists && 'size' in info && info.size === GEMMA_MODELS[id].bytes;
  }
  const saved = await loadJson<GemmaId>(KEYS.gemma);
  set({ installed, selected: saved === 'e4b' ? 'e4b' : 'e2b' });
}

export const gemma = {
  get: () => snap,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  refresh,
  select(id: GemmaId) {
    set({ selected: id });
    void saveJson(KEYS.gemma, id);
  },

  /** Downloads the chosen model with progress. A partial file is replaced; the size must match exactly. */
  async download(id: GemmaId) {
    if (task || !snap.supported) return;
    set({ download: { id, received: 0, total: GEMMA_MODELS[id].bytes }, error: null });
    try {
      await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
      await FileSystem.deleteAsync(path(id), { idempotent: true });
      task = FileSystem.createDownloadResumable(url(id), path(id), {}, ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
        set({ download: { id, received: totalBytesWritten, total: totalBytesExpectedToWrite > 0 ? totalBytesExpectedToWrite : GEMMA_MODELS[id].bytes } });
      });
      const res = await task.downloadAsync();
      const info = await FileSystem.getInfoAsync(path(id));
      if (!res || res.status !== 200 || !info.exists || info.size !== GEMMA_MODELS[id].bytes) {
        await FileSystem.deleteAsync(path(id), { idempotent: true });
        throw new Error(res && res.status !== 200 ? `Download failed (HTTP ${res.status}).` : 'Download incomplete. Try again on Wi-Fi.');
      }
      gemma.select(id);
    } catch (e) {
      if (snap.download) set({ error: e instanceof Error ? e.message : 'Download failed.' });
    } finally {
      task = null;
      set({ download: null });
      await refresh();
    }
  },

  async cancelDownload() {
    const t = task;
    task = null;
    set({ download: null });
    await t?.cancelAsync().catch(() => undefined);
    for (const id of Object.keys(GEMMA_MODELS) as GemmaId[])
      if (!snap.installed[id]) await FileSystem.deleteAsync(path(id), { idempotent: true }).catch(() => undefined);
  },

  async remove(id: GemmaId) {
    if (ctxId === id) await gemma.unload();
    await FileSystem.deleteAsync(path(id), { idempotent: true });
    await refresh();
  },

  async unload() {
    const c = ctx;
    ctx = null;
    ctxId = null;
    if (snap.status !== 'error') set({ status: 'idle' });
    await c?.release().catch(() => undefined);
  },
};

async function context(): Promise<LlamaContext> {
  const id = snap.selected;
  if (ctx && ctxId === id) return ctx;
  await gemma.unload();
  const l = llama();
  if (!l) throw new Error('This build has no on-device model runtime.');
  set({ status: 'loading', error: null });
  try {
    // Small context (the prompt is short) and 6 threads: faster prompt processing and decoding on phone CPUs.
    ctx = await l.initLlama({ model: path(id), n_ctx: 2048, n_batch: 256, n_threads: 6, use_mlock: false, n_gpu_layers: 99, flash_attn_type: 'auto' });
    ctxId = id;
    set({ status: 'ready' });
    return ctx;
  } catch (e) {
    set({ status: 'error', error: e instanceof Error ? e.message : 'Could not load the model (not enough memory?).' });
    throw e;
  }
}

/** The assistant's LocalModelRuntime: available only when the chosen model is fully downloaded. */
export const gemmaRuntime: LocalModelRuntime = {
  get name() {
    return GEMMA_MODELS[snap.selected].name;
  },
  async available() {
    if (!snap.supported || !llama()) return false;
    await refresh();
    return !!snap.installed[snap.selected];
  },
  async generate({ rules, context: records, question }, signal, onText) {
    const c = await context();
    const stop = () => void c.stopCompletion().catch(() => undefined);
    signal.addEventListener('abort', stop);
    set({ status: 'generating' });
    let text = '';
    try {
      const r = await c.completion(
        {
          messages: [
            {
              role: 'system',
              content: `${rules}\nAnswer in at most 3 short sentences (under 60 words). Start with the answer; no greeting, no restating the question, no lists unless asked.\nLYRA records:\n${records.slice(0, RECORDS_MAX)}`,
            },
            { role: 'user', content: question },
          ],
          n_predict: 120,
          temperature: 0.2,
          top_p: 0.9,
          enable_thinking: false,
        },
        (d) => {
          text = d.accumulated_text ?? text + (d.content ?? d.token);
          onText(text);
        },
      );
      return (r.content ?? r.text ?? text).trim();
    } finally {
      signal.removeEventListener('abort', stop);
      if (snap.status === 'generating') set({ status: 'ready' });
    }
  },
  unload: () => gemma.unload(),
};

export const useGemma = () => useSyncExternalStore(gemma.subscribe, gemma.get, gemma.get);
