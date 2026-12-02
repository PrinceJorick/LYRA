import { ArrowUpRight, Send, Square, Trash2 } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { StreamText, ThinkingPanel } from '../components/assistant/Reply';
import { Card, IconButton, Notice, Screen, Txt } from '../components/ui';
import { router } from 'expo-router';
import { aiService, setLocalModel, type Reply } from '../services/ai';
import { gemmaRuntime, GEMMA_MODELS, useGemma } from '../services/ai/gemma';
import { useApp } from '../state/AppState';
import { radius, space, TOUCH } from '../theme/colors';
import { useTheme } from '../theme/useTheme';

interface Message {
  id: number;
  from: 'you' | 'lyra';
  text: string;
  source?: Reply['source'];
  streaming?: boolean;
  steps?: string[]; // thinking steps shown before the answer
  thoughtFor?: number; // seconds, set when the first words arrive
}

// Gemma 4 on this phone, when downloaded (Settings → On-device AI). Otherwise the rule-based answers.
setLocalModel(gemmaRuntime);

const SUGGESTIONS = [
  'Summarize my recorded events this week.',
  'What patterns appear in my medication history?',
  'How many events were recorded this month?',
  'Were any recorded events associated with missed medication?',
  'Summarize my recent sleep records.',
  'What information should I bring to my next consultation?',
];

/**
 * LYRA AI Assistant. Answers from the records on this phone (see services/ai). The conversation lives in
 * this screen's memory only: leaving the screen or Clear removes it.
 */
export default function Assistant() {
  const c = useTheme();
  const { events, checkIns, contextLogs } = useApp();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState<'checking' | 'ready' | 'unavailable'>('checking');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const abort = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const g = useGemma();

  useEffect(() => {
    let alive = true;
    aiService.modelStatus().then((s) => alive && setModel(s));
    return () => {
      alive = false;
      abort.current?.abort();
      void aiService.release(); // never keep a model in memory once the screen is closed
    };
  }, []);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setDraft('');
    setMessages((m) => [...m, { id: nextId.current++, from: 'you', text: q }]);
    setBusy(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    const id = nextId.current++;
    const put = (patch: Partial<Message>) =>
      setMessages((m) => (m.some((x) => x.id === id) ? m.map((x) => (x.id === id ? { ...x, ...patch } : x)) : [...m, { id, from: 'lyra', text: '', ...patch }]));
    try {
      const started = Date.now();
      const steps: string[] = [];
      let thoughtFor: number | undefined;
      const r = await aiService.ask(q, { events, checkIns, contextLogs }, {
        signal: ctrl.signal,
        onThink: (step) => {
          steps.push(step);
          put({ steps: [...steps] });
        },
        onText: (text) => {
          thoughtFor ??= (Date.now() - started) / 1000;
          put({ text, streaming: true, thoughtFor });
        },
      });
      if (!ctrl.signal.aborted) put({ text: r.text, source: r.source, streaming: false });
    } catch {
      if (!ctrl.signal.aborted) put({ text: 'Something went wrong while answering. Your records are unchanged. Please try again.', streaming: false });
    } finally {
      if (abort.current === ctrl) {
        abort.current = null;
        setBusy(false);
      }
    }
  };

  /** Stops the reply where it is, like stopping a model mid-answer. */
  const stop = () => {
    abort.current?.abort();
    abort.current = null;
    setBusy(false);
    setMessages((m) =>
      m.map((x) =>
        x.streaming ? { ...x, streaming: false, source: 'records', text: `${x.text.trimEnd()} …` }
        : x.from === 'lyra' && !x.text ? { ...x, text: 'Stopped.' }
        : x,
      ),
    );
  };

  const clear = () => {
    abort.current?.abort();
    abort.current = null;
    setBusy(false);
    setMessages([]);
  };

  return (
    <Screen
      back
      title="LYRA AI Assistant"
      keyboard
      scrollRef={scroll}
      actions={
        messages.length ? (
          <IconButton label="Clear chat" onPress={clear}>
            <Trash2 size={18} color={c.text} />
          </IconButton>
        ) : null
      }
      footer={
        <View style={[styles.composer, { backgroundColor: c.surface, borderColor: c.divider }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Ask about your records"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Question"
            onSubmitEditing={() => send(draft)}
            returnKeyType="send"
            style={[styles.input, { color: c.text }]}
          />
          {busy ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Stop answer" onPress={stop} style={[styles.send, { backgroundColor: c.primaryFill }]}>
              <Square size={14} color={c.onPrimary} fill={c.onPrimary} />
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: !draft.trim() }}
              onPress={() => send(draft)}
              style={[styles.send, { backgroundColor: draft.trim() ? c.primaryFill : c.inset }]}
            >
              <Send size={18} color={draft.trim() ? c.onPrimary : c.textMuted} />
            </Pressable>
          )}
        </View>
      }
    >
      <Notice>
        {model === 'ready'
          ? `${GEMMA_MODELS[g.selected].name} on this phone${g.status === 'loading' ? ' (loading, the first answer takes longer)' : ''}. Answers come from your records and can be wrong. Not medical advice.`
          : model === 'checking'
            ? 'Checking for a local model…'
            : 'Simulated assistant: answers come from your records by fixed rules. Not medical advice.'}
      </Notice>
      {model === 'unavailable' && g.supported ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/ai')} style={[styles.setup, { backgroundColor: c.tint }]}>
          <Txt v="small" color={c.primary} style={{ fontWeight: '600', flex: 1 }}>Use Gemma 4 on this phone</Txt>
          <Txt v="caption" color={c.primary}>Set up</Txt>
        </Pressable>
      ) : null}

      {messages.length === 0 ? (
        <Card>
          <Txt v="small" muted accessibilityRole="header">Try asking</Txt>
          <View style={styles.suggestions}>
            {SUGGESTIONS.map((s) => (
              <Suggestion key={s} text={s} onPress={() => send(s)} />
            ))}
          </View>
        </Card>
      ) : null}

      <View
        style={styles.list}
        onLayout={() => scroll.current?.scrollToEnd({ animated: true })}
        accessibilityLiveRegion="polite"
      >
        {messages.map((m) =>
          m.from === 'you' ? (
            <View key={m.id} style={[styles.bubble, styles.you, { backgroundColor: c.primaryFill }]}>
              <Txt v="small" color={c.onPrimary}>{m.text}</Txt>
            </View>
          ) : (
            <View key={m.id} style={[styles.bubble, styles.lyra, { backgroundColor: c.surface, borderColor: c.divider }]}>
              {m.steps?.length ? <ThinkingPanel steps={m.steps} done={!!m.text} seconds={m.thoughtFor} /> : null}
              {m.text ? <StreamText text={m.text} streaming={!!m.streaming} /> : null}
              {m.source && !m.streaming ? (
                <Txt v="caption" muted>{m.source === 'records' ? 'Simulated: calculated from your records by fixed rules, not an AI model' : 'AI-generated on this phone from your records. Check the details.'}</Txt>
              ) : null}
            </View>
          ),
        )}
      </View>
    </Screen>
  );
}

/**
 * One suggested question. Full width, height follows the text (no fixed height), so short and long questions both
 * read cleanly at any width and font scale.
 */
function Suggestion({ text, onPress }: { text: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ask: ${text}`}
      onPress={onPress}
      style={({ pressed }) => [styles.suggestion, { backgroundColor: pressed ? c.highlight : c.inset }]}
    >
      <Txt v="small" style={styles.suggestionText}>{text}</Txt>
      <ArrowUpRight size={16} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  suggestions: { gap: space.sm },
  setup: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TOUCH, paddingHorizontal: space.lg, borderRadius: radius.md },
  suggestion: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH,
    paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.md,
  },
  suggestionText: { flex: 1, flexShrink: 1 },
  list: { gap: space.sm },
  bubble: { maxWidth: '88%', borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs },
  you: { alignSelf: 'flex-end', borderBottomRightRadius: radius.sm },
  lyra: { alignSelf: 'flex-start', borderWidth: 1, borderBottomLeftRadius: radius.sm },
  composer: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderRadius: radius.pill, paddingLeft: space.lg, padding: 4 },
  input: { flex: 1, fontSize: 16, minHeight: TOUCH },
  send: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
});
