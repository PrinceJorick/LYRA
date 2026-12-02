import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Toggle } from '../components/common/Toggle';
import { NotificationStatus } from '../components/NotificationStatus';
import { Button, Card, Divider, Field, Notice, Screen, Stack, Txt } from '../components/ui';
import { formatPhone, simSms, toE164 } from '../services/notifications';
import { useApp } from '../state/AppState';
import { space } from '../theme/colors';
import { newId } from '../utils/format';

export default function CaregiverForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { caregivers, upsertCaregiver, removeCaregiver, sendTestSms, smsTests } = useApp();
  const existing = caregivers.find((c) => c.id === id);

  const [name, setName] = useState(existing?.sample ? '' : existing?.name ?? '');
  const [relationship, setRelationship] = useState(existing?.sample ? '' : existing?.relationship ?? '');
  const [phone, setPhone] = useState(existing?.sample ? '' : existing ? formatPhone(existing.phone) : '');
  const [notify, setNotify] = useState(existing?.sample ? true : existing?.notify ?? true);
  const [primary, setPrimary] = useState(existing?.primary ?? caregivers.length === 0);
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [confirmTest, setConfirmTest] = useState(false);
  const lastTest = existing ? smsTests.find((t) => t.recipients[0]?.caregiverId === existing.id) : undefined;
  const testable = existing && !existing.sample && Platform.OS === 'android';
  const blocked = testable ? (simSms.supported && !simSms.status()?.sendPermission ? 'Turn on Offline SMS fallback in Care first (it asks for SMS permission).' : simSms.blocker()) : null;

  const save = () => {
    const e: typeof errors = {};
    if (!name.trim()) e.name = 'Enter a name.';
    const num = toE164(phone);
    if (!num.ok) e.phone = num.error;
    setErrors(e);
    if (e.name || !num.ok) return;
    // Saving the sample contact turns it into the person's own contact (sample flag dropped).
    upsertCaregiver({ id: existing?.id ?? newId('cg'), name: name.trim(), relationship: relationship.trim(), phone: num.value, notify, primary });
    router.back();
  };

  return (
    <Screen
      back="close"
      title={existing ? 'Edit contact' : 'New contact'}
      keyboard
      footer={
        <>
          <Button label={existing ? 'Save changes' : 'Add contact'} onPress={save} />
          {existing ? (
            <Button
              kind="danger"
              label={confirmRemove ? 'Tap again to remove' : 'Remove contact'}
              onPress={() => {
                if (!confirmRemove) return setConfirmRemove(true);
                removeCaregiver(existing.id);
                router.back();
              }}
            />
          ) : null}
        </>
      }
    >
      <Stack>
        {existing?.sample ? <Notice>This is a sample contact. Enter a real name and number to use it; it is never messaged as is.</Notice> : null}
        <Field label="Name" value={name} onChangeText={setName} error={errors.name} autoCapitalize="words" textContentType="name" />
        <Field label="Relationship (optional)" value={relationship} onChangeText={setRelationship} autoCapitalize="words" />
        <Field label="Mobile number, with country code" placeholder="+63 917 123 4567" value={phone} onChangeText={setPhone} error={errors.phone} keyboardType="phone-pad" textContentType="telephoneNumber" />
        <Card>
          <Row title="Alert SMS" hint="Gets an SMS from this phone when a live alert cannot reach LYRA Cloud (Android)" value={notify} onChange={setNotify} />
          <Divider />
          <Row title="Primary contact" hint="Shown first; used for the manual SMS fallback" value={primary} onChange={setPrimary} />
        </Card>
        {testable ? (
          <Card>
            <Txt v="h3">Test SMS</Txt>
            <Txt v="caption" muted>
              {blocked ?? `Sends a message marked "LYRA TEST MESSAGE" from this phone's SIM to ${formatPhone(existing.phone)}. Carrier charges apply. Tell them first.`}
            </Txt>
            {!blocked ? (
              <Button
                kind="secondary"
                label={confirmTest ? 'Tap again to send the test' : 'Send test SMS'}
                onPress={() => {
                  if (!confirmTest) return setConfirmTest(true);
                  setConfirmTest(false);
                  sendTestSms(existing);
                }}
              />
            ) : null}
            {lastTest ? <NotificationStatus result={lastTest} /> : null}
          </Card>
        ) : null}
        <Txt v="caption" muted>Contacts are stored on this phone only. Numbers are used only when this phone sends an SMS.</Txt>
      </Stack>
    </Screen>
  );
}

function Row({ title, hint, value, onChange }: { title: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Txt v="h3">{title}</Txt>
        <Txt v="caption" muted>{hint}</Txt>
      </View>
      <Toggle label={title} value={value} onValueChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  text: { flex: 1, gap: 2 },
});
