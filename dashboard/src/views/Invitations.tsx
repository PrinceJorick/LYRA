import { Inbox } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Empty, ErrorNote, fmtDateTime, Skeleton, TopBar, useToast } from '../components/ui';
import { api } from '../lib/api';
import type { CareRow } from '../lib/types';

/** Invitations to this account's email. Accepting is the only way access becomes active. */
export function Invitations() {
  const [rows, setRows] = useState<CareRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const load = useCallback(() => api.invitations().then(setRows, (e: Error) => setError(e.message)), []);
  useEffect(() => {
    void load();
  }, [load]);
  const accept = async (id: string) => {
    try {
      await api.acceptInvite(id);
      toast('Invitation accepted');
      window.location.hash = '#/';
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="page">
      <TopBar title="Invites" />
      <ErrorNote error={error} />
      {rows === null ? <Skeleton n={1} /> : rows.length === 0 ? (
        <Empty>No open invitations for your email address.</Empty>
      ) : rows.map((r, i) => (
        <div key={r.id} className="card enter" style={{ ['--i' as string]: i }}>
          <div className="row" style={{ gap: 12, flexWrap: 'nowrap' }}>
            <span className="avatar"><Inbox size={20} /></span>
            <div className="stack-sm">
              {/* The patient's name is not readable before accepting (RLS); the invitation shows its date. */}
              <h2 className="t-h3">{r.role === 'clinician' ? 'Clinician access' : 'Caregiver access'}</h2>
              <span className="t-caption muted">Invited {fmtDateTime(r.created_at)}</span>
            </div>
          </div>
          <p className="t-small muted">
            Accepting lets you see this person’s LYRA records and live alerts{r.role === 'caregiver' ? ', and acknowledge alerts' : ''}.
            They can remove your access at any time.
          </p>
          <button className="btn" onClick={() => void accept(r.id)}>Accept</button>
        </div>
      ))}
    </div>
  );
}
