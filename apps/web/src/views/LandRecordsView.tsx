import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon, type IconName } from '@lexdraft/ui';
import { PageHeader } from '@/components/PageHeader';
import { LandAccessGate } from '@/components/land-records/LandAccessGate';
import { PillNav } from '@/components/PillNav';
import { LandServiceScreen } from '@/components/land-records/LandServiceScreen';
import { LandApplicationsPanel } from '@/components/land-records/LandApplicationsPanel';
import { LandSavedPanel } from '@/components/land-records/LandSavedPanel';
import { LAND_MENU, LandTitleBar } from '@/components/land-records/LandUi';
import { prepareLandRecords, useAddLandApplication, type LandService } from '@/hooks/useLandRecords';

// =============================================================================
// LandRecordsView - Tamil Nadu Land Records eServices (eservices.tn.gov.in)
// inside DifAi. Home lists the site's services in its own order and
// wording; each opens the site's page for it, driven live (see
// components/land-records). "My Applications" follows patta transfer /
// F-Line applications (status checked on demand, one captcha).
//
// URL: ?service=<id> opens a service; ?tab=applications | saved; ?app=<id>
// prefills Application Status (from "Check status"). "Saved copies" lists the
// firm's kept records, which open when the site is down.
// =============================================================================

const SERVICE_IDS = new Set<string>(LAND_MENU.map((m) => m.id));


const TILE: Record<LandService, { title: string; icon: IconName }> = {
  'patta':        { title: 'Patta / Chitta / FMB', icon: 'documents' },
  'a-register':   { title: 'A-Register extract', icon: 'diary' },
  'verify-patta': { title: 'Verify Patta / Chitta', icon: 'review' },
  'poramboke':    { title: 'Government or private land', icon: 'building' },
  'fmb':          { title: 'FMB sketch', icon: 'map' },
  'order-copy':   { title: 'Patta order copy', icon: 'file' },
  'tslr-extract': { title: 'TSLR extract', icon: 'clauses' },
  'tslr-sketch':  { title: 'TSLR sketch', icon: 'map' },
  'app-status':   { title: 'Application status', icon: 'limitation' },
  'fline':        { title: 'F-Line sketch / statement', icon: 'analytics' },
};

/** Tamil Nadu advocates only, superadmin switch (land-records-tn-gate.md). */
export function LandRecordsView() {
  return <LandAccessGate><LandRecordsScreen /></LandAccessGate>;
}

function LandRecordsScreen() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('service');
  const service = raw && SERVICE_IDS.has(raw) ? (raw as LandService) : null;
  const tabParam = params.get('tab');
  const tab = tabParam === 'applications' || tabParam === 'saved' ? tabParam : 'services';
  const prefillApp = params.get('app') ?? undefined;
  const follow = useAddLandApplication();
  // Have the site's home page ready before a service is picked (opens faster).
  useEffect(() => { prepareLandRecords(); }, []);

  const go = (next: Record<string, string>): void => setParams(next);
  const home = (): void => go({});
  // My applications keeps the open service (and its Application Id) in the
  // URL, so Services and the back button return to where the advocate was.
  const openApplications = (): void =>
    go({ tab: 'applications', ...(service ? { service } : {}), ...(prefillApp ? { app: prefillApp } : {}) });
  const openSaved = (): void => go({ tab: 'saved' });
  const backToServices = (): void =>
    go({ ...(service ? { service } : {}), ...(prefillApp ? { app: prefillApp } : {}) });

  return (
    <div className="col ct ct-land" style={{ gap: 20, maxWidth: 1240 }}>
      <PageHeader
        title="Land Records"
        description="Patta, A-Register, FMB and TSLR records from Tamil Nadu eServices, fetched live and filed into your matters and title reports."
        meta={`eservices.tn.gov.in · ${LAND_MENU.length} services`}
      />

      <div className="row" style={{ justifyContent: 'flex-start' }}>
        <PillNav
          items={[
            { id: 'services', label: 'Services' },
            { id: 'applications', label: 'My applications' },
            { id: 'saved', label: 'Saved copies' },
          ]}
          value={tab}
          onChange={(t) => (t === 'applications' ? openApplications() : t === 'saved' ? openSaved() : backToServices())}
          ariaLabel="Land Records menu"
        />
      </div>

      {tab === 'applications' ? (
        <>
          <LandTitleBar
            title="My applications"
            backLabel={service ? TILE[service].title : 'All services'}
            onHome={backToServices}
          />
          <LandApplicationsPanel onCheck={(a) => go({ service: 'app-status', app: a.applicationId })} />
        </>
      ) : tab === 'saved' ? (
        <>
          <LandTitleBar title="Saved copies" backLabel="All services" onHome={home} />
          <LandSavedPanel onSearchLive={(c) => go({ service: c.service })} />
        </>
      ) : service ? (
        <LandServiceScreen
          key={`${service}:${prefillApp ?? ''}`}
          service={service}
          onHome={home}
          initialApplicationId={prefillApp}
          onSavedCopies={openSaved}
          onFollow={(applicationId) => follow.mutate(
            { applicationId, kind: service === 'fline' ? 'fline' : 'patta_transfer' },
            { onSuccess: () => go({ tab: 'applications' }) },
          )}
        />
      ) : (
        <div className="col" style={{ gap: 22 }}>
          <div className="card col" style={{ gap: 12 }}>
            <div className="heading-sm">How it works</div>
            <div className="body-sm col" style={{ gap: 6 }}>
              <div>a. Pick a service below and fill the form.</div>
              <div>b. Verify with an OTP to your mobile or a small captcha sum.</div>
              <div>c. The record is fetched live from the Revenue Department&apos;s eServices site.</div>
              <div>d. Save it to a matter&apos;s documents or a title report&apos;s revenue search.</div>
            </div>
          </div>
          <section
            aria-label="Land Records services"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(max(140px, calc((100% - 36px) / 4)), 1fr))',
              gap: 12,
            }}
          >
            {LAND_MENU.map((m) => {
              const tile = TILE[m.id];
              return (
                <button
                  key={m.id}
                  type="button"
                  className="card"
                  title={m.label}
                  onClick={() => go({ service: m.id })}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    gap: 8, padding: '18px 10px', cursor: 'pointer', textAlign: 'center', color: 'inherit',
                    minHeight: 112,
                  }}
                >
                  <Icon name={tile.icon} size={28} />
                  <span className="body-md" style={{ fontWeight: 600 }}>{tile.title}</span>
                  <span className="badge badge-amber" style={{ fontSize: 10 }}>{m.gate === 'otp' ? 'OTP' : 'Captcha'}</span>
                </button>
              );
            })}
          </section>
        </div>
      )}
      {follow.isError ? <p className="body-sm" role="alert" style={{ fontWeight: 600 }}>Could not follow the application. Use My Applications to add it.</p> : null}
    </div>
  );
}
