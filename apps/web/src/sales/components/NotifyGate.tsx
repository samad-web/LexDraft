import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Modal } from '@/components/Modal';
import { usePushNotifications, type PushState } from '@/hooks/usePush';

// Phone alerts for the sales team. New deals must be accepted within 10
// working minutes, so this asks on every sign-in until it is on, and the
// banner stays while it is off. The Android app asks through its own push
// hook (useNativePush in App.tsx), so nothing shows there.

const askedKey = (userId: string) => `difai-sales-notify-asked:${userId}`;

export function notifyCopy(state: PushState): { title: string; text: string } | null {
  switch (state) {
    case 'off':
      return { title: 'Turn on notifications', text: 'New deals arrive as an alert on this phone. Without it you will miss deals, and a deal not accepted in 10 minutes goes back to your manager.' };
    case 'ios-install':
      return { title: 'Add DifAi to your Home Screen', text: 'On iPhone, alerts work only from the Home Screen: tap Share, then Add to Home Screen, and open DifAi from there. Without it you will miss new deals.' };
    case 'blocked':
      return { title: 'Notifications are blocked', text: 'This browser blocks DifAi alerts, so you will miss new deals. Allow notifications for difai.in in the browser settings, then reload.' };
    default:
      return null;
  }
}

export function NotifyGate({ userId }: { userId: string }) {
  const push = usePushNotifications();
  const [asked, setAsked] = useState(() => {
    try { return sessionStorage.getItem(askedKey(userId)) === '1'; } catch { return false; }
  });
  const [sure, setSure] = useState(false);
  if (Capacitor.isNativePlatform()) return null;
  const copy = notifyCopy(push.state);
  if (!copy) return null;
  const skip = () => {
    setAsked(true);
    try { sessionStorage.setItem(askedKey(userId), '1'); } catch { /* private mode */ }
  };
  const enable = () => void push.enable();

  const banner = (
    <div className="sl-banner" role="status">
      <span><strong>{copy.title}.</strong> {copy.text}</span>
      {push.state === 'off' && <button type="button" className="btn btn-primary btn-sm" disabled={push.busy} onClick={enable}>{push.busy ? 'Turning on…' : 'Turn on'}</button>}
    </div>
  );
  if (asked) return banner;

  return (
    <>
      {banner}
      <Modal open onClose={() => setSure(true)} eyebrow="Do not miss a deal" title={copy.title} description={copy.text} width={460}>
        <div className="sl-stack">
          {push.state === 'off' && (
            <button type="button" className="btn btn-primary btn-lg btn-block" disabled={push.busy} onClick={enable}>
              {push.busy ? 'Turning on…' : 'Turn on notifications'}
            </button>
          )}
          {sure ? (
            <>
              <p className="body-sm" style={{ margin: 0 }}>Without alerts you only see new deals while this page is open. Deals you do not accept in time go to someone else.</p>
              <button type="button" className="btn btn-block" onClick={skip}>I understand, not now</button>
            </>
          ) : (
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setSure(true)}>Not now</button>
          )}
        </div>
      </Modal>
    </>
  );
}
