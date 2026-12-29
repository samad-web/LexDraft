import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import type { SalesMe } from '@lexdraft/types';
import { chatApi } from './chatApi';
import { askTarget, type ChatLeadState } from './logic';

/**
 * "Ask about this deal" on the lead page. A rep gets the chat with a manager
 * (the first manager on the team, else the team room); a manager gets the
 * team room. The deal is attached in the composer, ready to send.
 */
export function AskAboutDeal({ lead, me }: { lead: { id: string; name: string }; me: Pick<SalesMe, 'id' | 'role' | 'team'> }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const state: ChatLeadState = { lead: { id: lead.id, name: lead.name } };
  const go = async () => {
    const target = askTarget(me);
    if (target.kind === 'team') { navigate('/sales/chat/team', { state }); return; }
    setBusy(true);
    try {
      const t = await chatApi.direct(target.userId);
      navigate(`/sales/chat/${t.id}`, { state });
    } catch {
      navigate('/sales/chat/team', { state });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className="btn" disabled={busy} onClick={() => void go()}>
      <Icon name="chat" size={15} /> {busy ? 'Opening…' : 'Ask about this deal'}
    </button>
  );
}
