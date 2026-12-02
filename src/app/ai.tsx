import { NetworkStateType, useNetworkState } from 'expo-network';
import { router } from 'expo-router';
import { Check, Download } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { InfoButton, Sheet } from '../components/common/Sheet';
import { Badge, Button, Card, Notice, Screen, Section, Txt } from '../components/ui';
import { gb, gemma, GEMMA_MODELS, useGemma, type GemmaId } from '../services/ai/gemma';
import { radius, space } from '../theme/colors';
import { useTheme } from '../theme/useTheme';

/** Settings → On-device AI: choose, download and remove the Gemma 4 model the assistant runs on this phone. */
export default function AiScreen() {
  const c = useTheme();
  const g = useGemma();
  const [confirm, setConfirm] = useState<GemmaId | null>(null);
  const net = useNetworkState();
  const onWifi = net.type === NetworkStateType.WIFI || net.type === NetworkStateType.ETHERNET;
  useEffect(() => {
    void gemma.refresh();
  }, []);

  return (
    <Screen back title="On-device AI">
      {!g.supported ? <Notice tone="warning">Not available here. Install the LYRA app on a phone.</Notice> : null}
      <Txt muted>The assistant can run Gemma 4 on this phone. Your questions and records never leave it.</Txt>
      <InfoButton title="About on-device AI">
        <Txt v="small">Gemma 4 is Google’s open model, run with llama.cpp. LYRA downloads it once from Hugging Face (ggml-org, Q4_0) and keeps it in the app’s storage.</Txt>
        <Txt v="small">It answers from your LYRA records only, follows the same rules as before (no diagnosis, no prediction, no medication advice) and its answers are marked as AI-generated. It can still be wrong: check the details.</Txt>
        <Txt v="small">Without a model, the assistant keeps working with fixed rules (marked Simulated).</Txt>
      </InfoButton>

      <Section title="Model">
        {(Object.keys(GEMMA_MODELS) as GemmaId[]).map((id) => {
          const m = GEMMA_MODELS[id];
          const installed = !!g.installed[id];
          const dl = g.download?.id === id ? g.download : null;
          const active = installed && g.selected === id;
          return (
            <Card key={id}>
              <View style={styles.head}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt v="h3">{m.name}</Txt>
                  <Txt v="caption" muted>{gb(m.bytes)} · {m.note}</Txt>
                </View>
                {active ? <Badge label="In use" tone="success" icon={<Check size={12} color={c.successText} />} /> : installed ? <Badge label="Downloaded" tone="neutral" /> : null}
              </View>
              {dl ? (
                <View style={{ gap: space.xs }}>
                  <View style={[styles.track, { backgroundColor: c.inset }]}>
                    <View style={[styles.fill, { backgroundColor: c.primaryFill, width: `${Math.min(100, (dl.received / dl.total) * 100)}%` }]} />
                  </View>
                  <Txt v="caption" muted accessibilityLiveRegion="polite">{gb(dl.received)} of {gb(dl.total)}. Keep LYRA open.</Txt>
                  <Button kind="secondary" label="Cancel download" onPress={() => void gemma.cancelDownload()} />
                </View>
              ) : installed ? (
                <View style={styles.row}>
                  {!active ? <Button style={{ flex: 1 }} label="Use this model" onPress={() => gemma.select(id)} /> : <Button style={{ flex: 1 }} label="Open assistant" onPress={() => router.push('/assistant')} />}
                  <Button style={{ flex: 1 }} kind="danger" label="Remove" onPress={() => void gemma.remove(id)} />
                </View>
              ) : (
                <Button kind={id === 'e2b' ? 'primary' : 'secondary'} label={`Download ${gb(m.bytes)}`} icon={<Download size={18} color={id === 'e2b' ? c.onPrimary : c.text} />}
                  disabled={!g.supported || !!g.download} onPress={() => setConfirm(id)} />
              )}
            </Card>
          );
        })}
        {g.error ? <Notice tone="warning">{g.error}</Notice> : null}
      </Section>

      <Sheet
        visible={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm ? `Download ${GEMMA_MODELS[confirm].name}?` : ''}
        footer={confirm ? (
          <>
            <Button label={`Download ${gb(GEMMA_MODELS[confirm].bytes)}`} onPress={() => { const id = confirm; setConfirm(null); void gemma.download(id); }} />
            <Button kind="secondary" label="Not now" onPress={() => setConfirm(null)} />
          </>
        ) : null}
      >
        {confirm ? (
          <>
            {onWifi ? <Txt v="small">This downloads {gb(GEMMA_MODELS[confirm].bytes)} over Wi-Fi.</Txt> : (
              <Notice tone="warning">You are not on Wi-Fi{net.type === NetworkStateType.CELLULAR ? ' (mobile data)' : ''}. Downloading {gb(GEMMA_MODELS[confirm].bytes)} may cost you data charges.</Notice>
            )}
            <Txt v="small">Keep LYRA open until it finishes. You can remove the model any time to free the space.</Txt>
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  row: { flexDirection: 'row', gap: space.sm },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radius.pill },
});
