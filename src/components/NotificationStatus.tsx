import { AlertTriangle, Check, CheckCheck, Clock, Cloud } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';
import { SMS_STATUS_LABEL, formatPhone } from '../services/notifications';
import { useTheme } from '../theme/useTheme';
import type { NotificationResult, SmsStatus } from '../types';
import { formatTime } from '../utils/format';
import { Txt } from './ui';

function Icon({ status }: { status: SmsStatus }) {
  const c = useTheme();
  if (status === 'delivered') return <CheckCheck size={16} color={c.successText} />;
  if (status === 'sent') return <Check size={16} color={c.successText} />;
  if (status === 'failed' || status === 'not_sent' || status === 'unknown') return <AlertTriangle size={16} color={c.warningText} />;
  return <Clock size={16} color={c.textMuted} />;
}

const ROUTE_TEXT = {
  waiting: 'Uploading to LYRA Cloud. If it does not arrive within 20 seconds, the offline fallback starts.',
  cloud: 'Stored in LYRA Cloud. Care team members with the LYRA dashboard open see it now; others see it when they open it. No SMS was sent. Nobody has confirmed seeing it yet unless it says Acknowledged.',
} as const;

/**
 * What really happened to a caregiver alert: uploaded to LYRA Cloud, or SIM SMS per contact (sent and delivered are
 * separate; only a carrier report says Delivered), or why nothing went out.
 */
export function NotificationStatus({ result }: { result: NotificationResult }) {
  const c = useTheme();
  if (result.route === 'waiting' || result.route === 'cloud')
    return (
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {result.route === 'cloud' ? <Cloud size={16} color={c.successText} /> : <Clock size={16} color={c.textMuted} />}
        <Txt v="small" muted style={{ flex: 1 }} accessibilityLiveRegion="polite">{ROUTE_TEXT[result.route]}</Txt>
      </View>
    );
  if (result.skipped) return <Txt muted accessibilityLiveRegion="polite">{result.skipped}</Txt>;
  if (result.recipients.length === 0)
    return <Txt muted>No caregiver contacts were saved, so nothing would have been sent.</Txt>;
  return (
    <View style={{ gap: 12 }}>
      {result.route === 'sim_sms' ? <Txt v="caption" muted>No connection to LYRA Cloud. SMS from this phone’s SIM:</Txt> : null}
      {result.recipients.map((r) => (
        <View key={r.idempotencyKey} style={{ gap: 4 }}>
          <Txt v="small" style={{ fontWeight: '700' }}>{r.caregiverName} · {formatPhone(r.phone)}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon status={r.status} />
            <Txt v="small" muted={r.status !== 'delivered'} accessibilityLiveRegion="polite">{SMS_STATUS_LABEL[r.status]}</Txt>
          </View>
          {r.error ? <Txt v="caption" muted>{r.error}</Txt> : null}
          {r.status !== 'simulated' ? <Txt v="caption" muted>Updated {formatTime(r.updatedAt)}</Txt> : null}
        </View>
      ))}
      {result.mode === 'demo' ? <Txt v="caption" muted>Replies are not simulated.</Txt> : null}
    </View>
  );
}
