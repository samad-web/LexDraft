import { useNet } from '@/lib/connectivity';
import { canOpenNetworkSettings, openNetworkSettings } from '@/lib/network-settings';
import { Modal } from './Modal';

/** court-mode-connectivity: shown once when the phone goes offline (owner
 *  2026-12-02), and again when something that needs the internet is tried. */
export function OfflineDialog() {
  const open = useNet((s) => s.dialogOpen);
  const close = useNet((s) => s.closeDialog);
  const settings = canOpenNetworkSettings();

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
          <button type="button" className="btn btn-primary" onClick={close}>
            Continue offline
          </button>
        </>
      }
    >
      <p className="body-sm" style={{ margin: 0 }}>
        Still available offline: your saved cases and documents, bare acts, calculators and notes.
        AI, eCourts, payments and sharing need the internet.
      </p>
    </Modal>
  );
}
