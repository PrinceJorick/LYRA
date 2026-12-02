# LYRA AI Assistant: current state and on-device model plan

## Gemma 4 on the phone (0.4.0)

Settings → **On-device AI** downloads Gemma 4 **E2B** (2.8 GB, recommended) or **E4B** (4.6 GB), text-only Q4_0 GGUF
from `ggml-org` on Hugging Face, into the app's storage (never in the APK). The size is checked after download. The
assistant then runs it through llama.cpp (`llama.rn` 0.13, `src/services/ai/gemma.ts`): context 4096, up to 400
tokens, temperature 0.3, thinking off, streamed, stoppable; unloaded when the assistant closes. Replies are labelled
*AI-generated on this phone*. Guarded questions (forecast, diagnosis, medication) still get the fixed wording.
On the Xiaomi 14T (MediaTek) it runs on the CPU: llama.rn's GPU backend supports Adreno only.

## Without a model: simulated

When no model is downloaded, no language model runs. The assistant (`src/app/assistant.tsx`, `src/services/ai`) answers from the records
on the phone with fixed rules: it selects the records the question needs (`buildContext`), then composes text from
the same counts Insights shows. It is labelled **"Simulated assistant: no AI model is installed"** above the chat, and
each answer says **"Simulated: calculated from your records by fixed rules, not an AI model"**. Nothing leaves the
phone; the conversation is not stored.

Guard rails apply to every runtime (`ASSISTANT_RULES`): answer only from the records, cite dates/event ids, separate
facts from interpretation, no diagnosis or seizure-type naming, no prediction or risk estimate, no medication changes.
Questions asking for a forecast, a diagnosis or a medication change always get fixed wording, never generated text.

The dashboard's Summary tab is the same idea on the web: a rule-based summary labelled *Simulated summary*, saved with
`source = 'simulated'`.

## Seam for a local model

`LocalModelRuntime` in `src/services/ai/index.ts`:

```ts
interface LocalModelRuntime {
  name: string;
  available(): Promise<boolean>;
  generate(input: { rules; context; question }, signal, onText): Promise<string>;
  unload(): Promise<void>;
}
```

When `localModel` is set and `available()`, unguarded questions go to the model with the rules as system prompt and
only the selected records as context; replies are labelled *AI-generated on this phone … Check the details*. On any
failure (load, out of memory) it falls back to the rule-based answer. The model is unloaded when the screen closes.

## Gemma 4 on the phone: evaluation

| Option | Model | Size / memory | Notes |
|---|---|---|---|
| LiteRT-LM (Google, Kotlin/Android) | Gemma 4 E2B / E4B (QAT checkpoints) | E4B ≈ 3.6 GB, E2B ≈ 2.6 GB model files (LiteRT-LM model table); E2B text-only < 1 GB active memory per Google | Best-documented Android path. Google's table: E4B ≈ 18 tok/s CPU / 22 GPU, E2B ≈ 47 / 52 on a Galaxy S26 Ultra. Needs a native module (Kotlin) and an iOS counterpart |
| Android AICore (developer preview) | Gemma 4 E2B / E4B | System-managed, no app download | Only on AICore-enabled devices; preview |
| llama.cpp via `llama.rn` | Gemma 4 E4B GGUF | Q2_K ≈ 4.4 GB, Q3_K_M ≈ 4.9 GB (community builds) | Cross-platform. Gemma 4 support in llama.rn not confirmed yet |

"Gemma 4B" in the brief: the edge-sized Gemma 4 models are **E2B** and **E4B**. For LYRA's short, record-grounded
answers, E2B is the first candidate (half the memory, ~2.5× faster); E4B only on phones with ≥ 12 GB RAM.

Test phone in this project: Xiaomi 14T (Android 16). Not yet measured.

Requirements before shipping a model:
1. Download on Wi-Fi only, with consent and the size shown; never bundled in the APK.
2. Measure load time, peak memory and tokens/s on the target phones; refuse to load below a RAM threshold.
3. Evaluate answers against the guard rails with a fixed question set (forecast, diagnosis, medication, missing data),
   and keep the guarded fixed wording.
4. Keep the source label on every reply.

Sources: [Gemma 4 QAT](https://blog.google/innovation-and-ai/technology/developers-tools/quantization-aware-training-gemma-4/),
[LiteRT-LM Gemma 4](https://ai.google.dev/edge/litert-lm/models/gemma-4),
[AICore developer preview](https://developer.android.com/blog/posts/announcing-gemma-4-in-the-ai-core-developer-preview),
[ggml-org Gemma 4 E4B GGUF](https://huggingface.co/ggml-org/gemma-4-E4B-it-GGUF).

## "Try asking" suggestions (0.3.0)

The suggestions were pill-shaped chips that clipped and wrapped awkwardly on narrow screens. They are now full-width
rows (`Suggestion` in `assistant.tsx`): 12 px vertical / 16 px horizontal padding, `minHeight` 44, no fixed height,
text wraps and the row grows with it; 8 px between rows; arrow icon aligned centre.
