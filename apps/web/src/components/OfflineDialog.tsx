import { useLocation, useNavigate } from 'react-router-dom';
import { useNet } from '@/lib/connectivity';
import { worksOffline } from '@/lib/court/board';
import { useCourtSwitch } from './OfflineGate';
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
  // Remember the page, so "Back to…" is offered when the signal returns.
  const openCourt = () => { close(); useCourtSwitch.setState({ from: pathname + window.location.search }); navigate('/app/court'); };

  return (
    <Modal
      open={open}
      onClose={close}
      title="You're offline"
      description="Turn on mobile data or Wi-Fi to use DifAi fully."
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
        Still available offline: Court Mode with your saved cases and documents, notes, next dates,
        reminders, handwritten notes, My notes, bare acts, formats and calculators. What you write sends itself
        when the signal is back. AI, eCourts, payments and sharing need the internet.
      </p>
    </Modal>
  );
}
