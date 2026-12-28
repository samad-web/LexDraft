import type { ReactNode } from 'react';
import type { LandService } from '@/hooks/useLandRecords';

// Re-export eCourts building blocks that Land Records shares.
export { ScreenTitle, FormGrid as LRow, KvTable } from '@/components/ecourts/app/AppUi';

// =============================================================================
// Tamil Nadu Land Records eServices (eservices.tn.gov.in) building blocks, in
// DifAi's monochrome design system. Advocates know the site's screens, so
// every service follows its shape:
//
//   ▌Land Records - View A-Register Extract                  Home ▐   title bar
//   District [▾]      Taluk [▾]      Village [▾]                     one row
//   Land Type: ( ) Rural ( ) Natham                    (taluks with Natham)
//   1. If Survey Number is 24/2A, please enter 24 ...                 hints
//   Survey Number [  ]     Sub Division Number* [▾]
//   [Mobile No(10 digit)] [Get OTP]   [OTP(6 digit)] [Confirm OTP]
//                         [ Submit ]
//
// The site's blue gradient bars become inverse bars (black in light mode,
// white in dark mode) - structure from the site, colour from DifAi.
// =============================================================================

export interface LandServiceMeta {
  id: LandService;
  /** The site's menu label, verbatim. */
  label: string;
  /** The site's page title ("Land Records - ..."). */
  screenTitle: string;
  gate: 'otp' | 'captcha';
  blurb: string;
}

/** The site's home menu, in its order. */
export const LAND_MENU: ReadonlyArray<LandServiceMeta> = [
  { id: 'patta', label: 'View Patta / Chitta / FMB - (Rural / Natham)', screenTitle: 'View Patta / Chitta', gate: 'otp', blurb: 'Owner, extent and tax of a survey field, by Patta Number or Survey Number.' },
  { id: 'a-register', label: 'View A-Register Extract - (Rural / Natham)', screenTitle: 'View A-Register Extract', gate: 'otp', blurb: 'The village A-Register entry for a survey field: classification, extent, assessment.' },
  { id: 'verify-patta', label: 'Verify Patta / Chitta - (Rural / Natham)', screenTitle: 'Verify Chitta Extract', gate: 'otp', blurb: 'Check a Patta / Chitta extract someone gave you, by its Reference Number.' },
  { id: 'poramboke', label: 'Verify Government / Private (Poramboke) Land', screenTitle: 'Verify whether Land is Government or Private', gate: 'captcha', blurb: 'Whether a survey field is Government (poramboke) or private land.' },
  { id: 'fmb', label: 'FMB Sketch - (Rural / Natham)', screenTitle: 'View FMB', gate: 'otp', blurb: 'Field Measurement Book sketch of a survey field.' },
  { id: 'order-copy', label: 'View Patta Order Copy', screenTitle: 'Patta OrderCopy', gate: 'otp', blurb: 'The order passed on a patta transfer application.' },
  { id: 'tslr-extract', label: 'TSLR Extract', screenTitle: 'View TSLR Extract', gate: 'otp', blurb: 'Town Survey Land Register extract for urban land (Town > Ward > Block).' },
  { id: 'tslr-sketch', label: 'TSLR Sketch - Urban', screenTitle: 'View TSLR Sketch', gate: 'otp', blurb: 'Town survey sketch for urban land.' },
  { id: 'app-status', label: 'Application Status', screenTitle: 'Application Status Page', gate: 'captcha', blurb: 'Status of a patta transfer / F-Line application by Application Id.' },
  { id: 'fline', label: 'F-Line Sketch / Statement', screenTitle: 'F Line Sketch/Statement', gate: 'captcha', blurb: 'F-Line (land measurement) sketch and statement by Application Id.' },
];

export const landMeta = (id: LandService): LandServiceMeta => LAND_MENU.find((m) => m.id === id)!;

/** Service screen heading: round back arrow + section label, matching the
 *  eCourts BackArrow pattern (without the eCourts i18n dependency). */
export function LandTitleBar({ title, onHome, backLabel = 'All services' }: { title: string; onHome: () => void; backLabel?: string }) {
  return (
    <div className="row" style={{ gap: 10, alignItems: 'center' }}>
      <button
        type="button"
        onClick={onHome}
        aria-label={backLabel}
        title={backLabel}
        style={{
          width: 40, height: 40, borderRadius: 999, display: 'inline-grid', placeItems: 'center',
          background: 'var(--bg-inverse)', color: 'var(--text-inverse)', border: 0, cursor: 'pointer', fontSize: 18,
        }}
      >
        ←
      </button>
      <span className="body-md muted">{title}</span>
    </div>
  );
}

/** Bold label + control, the site's red "*" after required labels.
 *  Styled identically to eCourts' AppField (body-md, danger star). */
export function LField({ label, required, children, wide }: { label: string; required?: boolean; children: ReactNode; wide?: boolean }) {
  return (
    <label className="col" style={{ gap: 6, gridColumn: wide ? '1 / -1' : undefined, minWidth: 0 }}>
      <span className="body-md" style={{ fontWeight: 600 }}>
        {label}
        {required ? <span aria-hidden style={{ color: 'var(--danger)', marginLeft: 2 }}>*</span> : null}
      </span>
      {children}
    </label>
  );
}

// LRow is now re-exported from eCourts' FormGrid (same responsive grid).

/** The site's numbered hints above Survey Number. */
export function SurveyHints() {
  return (
    <ol className="body-sm" style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)' }}>
      <li>If Survey Number is <b>24/2A</b>, please enter <b>24</b> in Survey Number, <b>2A</b> in Sub Division Number and click Submit</li>
      <li>If Survey Number is <b>24</b>, please enter <b>24</b> in Survey Number, and Sub Division Number as <b>-</b> and click Submit</li>
    </ol>
  );
}

export function errorText(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error
    ?? (err instanceof Error ? err.message : fallback);
}

/** Small monochrome spinner (inherits the text colour). */
export function Spinner({ size = 14 }: { size?: number }) {
  return <span className="lr-spin" aria-hidden style={{ width: size, height: size }} />;
}

/** A select / input with a spinner at its right edge while its list loads. */
export function Loadable({ loading, children }: { loading: boolean; children: ReactNode }) {
  return (
    <span className={`lr-loadable${loading ? ' is-loading' : ''}`} aria-busy={loading || undefined}>
      {children}
      {loading ? <span className="lr-loadable-spin"><Spinner size={14} /></span> : null}
    </span>
  );
}

/** Shown while the service's page is being opened on the Land Records site.
 *  Follows the eCourts LoadingCard pattern: dot indicator + heading + detail. */
export function LandOpening({ title }: { title: string }) {
  return (
    <div className="card" role="status" aria-live="polite">
      <div className="row" style={{ gap: 12 }}>
        <span className="dot dot-amber" />
        <div>
          <div className="heading-sm" style={{ marginBottom: 4 }}>Opening {title}…</div>
          <p className="body-sm muted" style={{ margin: 0 }}>
            Connecting to Tamil Nadu Land Records and loading the district list. This usually takes a few seconds.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Covers the form while the record is fetched after OTP / captcha.
 *  Uses the eCourts dot-indicator pattern. */
export function LandFetching({ text }: { text: string }) {
  return (
    <div className="lr-fetching" role="status" aria-live="polite">
      <span className="dot dot-amber" />
      <span style={{ fontWeight: 600 }}>{text}</span>
      <span className="body-sm muted">Land Records can take up to a minute. Please keep this page open.</span>
    </div>
  );
}
