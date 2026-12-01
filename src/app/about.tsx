import React from 'react';
import { Card, SafetyNotice, Screen, Section, Txt } from '../components/ui';
import { mlService } from '../services/ml';

export default function About() {
  const meta = mlService.getMetadata();
  return (
    <Screen back title="Scope and safety">
      <Section title="Research scope">
        <Card>
          <Txt v="small">Surface EMG and motion signals, studied for possible convulsive event patterns.</Txt>
        </Card>
      </Section>

      <Section title="Status">
        <Card>
          <Txt v="small">Pairing, battery and caregiver messages are simulated.</Txt>
          <Txt v="small">Model: {meta.status === 'mock' ? 'not connected' : `${meta.modelId} v${meta.version}`}.</Txt>
        </Card>
      </Section>

      <SafetyNotice long />
    </Screen>
  );
}
