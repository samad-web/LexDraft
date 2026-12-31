import { useLocation, useNavigate } from 'react-router-dom';
import { useNet } from '@/lib/connectivity';
import { worksOffline } from '@/lib/court/board';
import { canOpenNetworkSettings, openNetworkSettings } from '@/lib/network-settings';
import { Modal } from './Modal';

/** court-mode-connectivity: shown once when the phone goes offline (owner
 *  2026-12-02), and again when something that needs the internet is tried. */
export function OfflineDialog() {
  const open = useNet((s) => s.dialogOpen);
  const close = useNet((s) => s.closeDialog);
  const settings = canOpenNetworkSettings();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Inside the app on a page that needs the server: go where saved cases are.
  const toCourt = pathname.startsWith('/app') && !worksOffline(pathname);
  const openCourt = () => { close(); navigate('/app/court'); };
  // The phone says it is online, yet DifAi didn't answer (server restart,
  // captive Wi-Fi): don't tell an online phone to turn on data (walk 15).
  const phoneOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

  return (
    <Modal
      open={open}
      onClose={close}
      title={phoneOnline ? "Can't reach DifAi" : "You're offline"}
      description={phoneOnline
        ? 'Check mobile data or Wi-Fi, or try again in a minute.'
        : 'Turn on mobile data or Wi-Fi to use DifAi fully.'}
      width={440}
      footer={
        <>
          {settings && (
            <button type="button" className="btn" onClick={() => { void openNetworkSettings(); close(); }}>
              Open settings
            </button>
          )}
          {toCourt && (
            <button type="button" className="btn" onClick={openCourt}>
              Open Court Mode
            </button>
          )}
          {/* Stays on this page, so nothing typed here is lost. */}
          <button type="button" className="btn btn-primary" onClick={close}>
            Continue offline
          </button>
        </>
      }
    >
      <p className="body-sm" style={{ margin: 0 }}>
        Still available offline: your saved cases and documents, bare acts, calculators and notes.
        AI, eCourts and sharing need the internet.
      </p>
    </Modal>
  );
}
