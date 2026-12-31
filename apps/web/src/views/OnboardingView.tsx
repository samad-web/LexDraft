import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '@lexdraft/ui';
import type { BillingCycle, BillingPlan, BillingPlanId, OnboardingCompleteRequest } from '@lexdraft/types';
import { Wordmark } from '@/components/brand/Logo';
import { gstLine, MunshiPicker, planTotal, SIGNUP_PLANS, withGst } from '@/components/PlanCards';
import { useCreateInvitation, useInvitations } from '@/hooks/useInvitations';
import { publicOrigin } from '@/lib/origin';
import { PAYMENT_REVIEW_MESSAGE, useBilling, useCompleteOnboarding, useOnboardingProfile, useSaveOnboardingProfile, useStartCheckout } from '@/hooks/useBilling';
import { useGuestCases } from '@/hooks/useCoCounsel';
import { useAuthStore } from '@/store/auth';
import { useSignOut } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { indiaStateOptions } from '@/lib/india-states';
import { clearPlanPick, readIntro, readPlanPick } from '@/lib/intro';
import { isNativeApp } from '@/lib/google';
import { WhatsAppTipsCard } from '@/components/WhatsAppTipsCard';

// =============================================================================
// /onboarding - shown once, right after a new account is created: choose a
// plan, then straight to payment (owner 2026-12-25). Chambers / Firm give the
// firm name and students their college on the same screen (the server needs
// them before payment).
// /finish-profile (mode="profile") - after payment: 1. Your practice (name,
// practice areas)  2. Verification (ID document, GSTIN, business address).
// Step 1 can be skipped, but only on to Verification, which is required.
// api: POST /onboarding/complete, GET+POST /onboarding/profile, POST /onboarding/upload.
// =============================================================================

type Step = 0 | 1 | 2 | 3;
type Kind = 'advocate' | 'student';
type DocType = NonNullable<OnboardingCompleteRequest['idDocumentType']>;

const STEPS: Array<{ title: string; sub: string }> = [
  { title: 'Choose a plan', sub: 'From ₹699 + GST a month' },
  { title: 'Payment', sub: 'UPI, card or net banking on Razorpay' },
  { title: 'Your profile', sub: 'Practice and ID details, after payment' },
];
// After payment, the steps follow the plan bought (owner 2026-12-26): team
// plans (Chambers, Firm) set up the firm and then invite their advocates.
function profileSteps(team: BillingPlan | undefined): Array<{ title: string; sub: string }> {
  if (!team) return [
    { title: 'Your practice', sub: 'Name and practice areas' },
    { title: 'Verification', sub: 'ID document, GST and address' },
  ];
  return [
    { title: `Your ${teamWord(team.id)}`, sub: `${team.id === 'chambers' ? 'Chambers' : 'Firm'} name and practice areas` },
    { title: 'Verification', sub: 'ID document, GST and address' },
    { title: 'Your team', sub: `Invite up to ${(team.advocates ?? 2) - 1} advocates` },
  ];
}
/** Chambers is called chambers on screen, never "firm" (owner 2026-12-26). */
function teamWord(plan: BillingPlanId | undefined): 'chambers' | 'firm' {
  return plan === 'chambers' ? 'chambers' : 'firm';
}
/** "up to 3 advocates" / "one advocate", from the plan's seats. */
function seatsText(p: BillingPlan): string {
  return p.advocates && p.advocates > 1 ? `up to ${p.advocates} advocates` : 'one advocate';
}
/** Saved team size (same values the superadmin sees) for a team plan. */
const PLAN_TEAM_SIZE: Partial<Record<BillingPlanId, string>> = { chambers: '2-3', law_firm: '4-8' };

const PLAN_ICON: Record<BillingPlanId, Parameters<typeof Icon>[0]['name']> = {
  advocate: 'clients', chambers: 'members', law_firm: 'building', enterprise: 'building',
  sanad: 'draft', vakalat: 'clients', brief: 'sparkle', associates: 'members', partners: 'building',
  free: 'draft', solo: 'clients', practice: 'members', firm: 'building',
};

const AREA_GROUPS: Array<{ title: string; areas: string[] }> = [
  { title: 'Civil & property', areas: ['Civil', 'Property', 'Land & Revenue', 'Rent Control', 'Consumer', 'Motor Accident Claims'] },
  { title: 'Criminal', areas: ['Criminal', 'Bail & Anticipatory Bail', 'Cheque Bounce (NI Act)', 'Cyber Crime', 'NDPS'] },
  { title: 'Family', areas: ['Family & Matrimonial', 'Divorce', 'Maintenance', 'Child Custody', 'Succession & Wills'] },
  { title: 'Corporate & commercial', areas: ['Corporate', 'Commercial', 'Arbitration', 'Banking & Finance', 'Insolvency (IBC)', 'Tax & GST', 'Intellectual Property'] },
  { title: 'Public & service', areas: ['Constitutional & Writs', 'Service Matters', 'Labour & Employment', 'Environmental', 'RTI'] },
];

const DOC_TYPES: Record<Kind, Array<{ value: DocType; label: string; numberLabel: string; placeholder: string }>> = {
  advocate: [
    { value: 'bar_council_id', label: 'Bar Council ID card', numberLabel: 'Enrolment number', placeholder: 'MS/1234/2018' },
    { value: 'enrolment_certificate', label: 'Enrolment certificate', numberLabel: 'Enrolment number', placeholder: 'MS/1234/2018' },
    { value: 'pan', label: 'PAN card', numberLabel: 'PAN number', placeholder: 'ABCDE1234F' },
    { value: 'aadhaar', label: 'Aadhaar card', numberLabel: 'Aadhaar number', placeholder: '1234 5678 9012' },
  ],
  student: [
    { value: 'student_id', label: 'College ID card', numberLabel: 'Roll / register number', placeholder: '21LLB045' },
    { value: 'aadhaar', label: 'Aadhaar card', numberLabel: 'Aadhaar number', placeholder: '1234 5678 9012' },
  ],
};

const STUDY_YEARS = ['1st year', '2nd year', '3rd year', '4th year', '5th year', 'LL.M.', 'Graduated'];
const TEAM_SIZES = ['2-3', '4-8'];

function docNumberProblem(type: DocType, raw: string): string | null {
  const v = raw.replace(/\s/g, '').toUpperCase();
  if (!v) return 'Enter your document number';
  if (type === 'pan' && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v)) return 'Enter a valid PAN number';
  if (type === 'aadhaar' && !/^\d{12}$/.test(v)) return 'Enter a valid 12-digit Aadhaar number';
  if (v.length < 4) return 'Enter a valid document number';
  return null;
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

const PAGE_CSS = `
.onb { min-height: 100vh; display: grid; grid-template-columns: minmax(300px, 420px) 1fr; background: var(--bg-base); }
.onb-side { background: var(--text-primary); color: var(--bg-base); padding: 40px 44px; display: flex; flex-direction: column; gap: 32px; position: sticky; top: 0; height: 100vh; }
.onb-main { display: flex; flex-direction: column; min-height: 100vh; }
.onb-plan-note { display: inline-flex; align-items: center; gap: 10px; margin-top: 16px; padding: 8px 14px; border: 1px solid var(--border-default); border-radius: var(--radius-full); font-size: 14px; color: var(--text-secondary); }
.onb-plan-note strong { color: var(--text-primary); }
.onb-body { flex: 1; padding: 56px clamp(16px, 5vw, 72px) 40px; max-width: 1120px; width: 100%; }
.onb-foot { position: sticky; bottom: 0; background: var(--bg-base); border-top: 1px solid var(--border-subtle); padding: 16px clamp(16px, 5vw, 72px); display: flex; align-items: center; gap: 16px; }
.onb-step { display: flex; gap: 14px; align-items: flex-start; position: relative; }
.onb-step + .onb-step { margin-top: 30px; }
.onb-step:not(:last-child)::after { content: ''; position: absolute; left: 17px; top: 40px; height: 26px; width: 1px; background: currentColor; opacity: 0.3; }
.onb-dot { width: 36px; height: 36px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-weight: 600; font-size: 14px; flex-shrink: 0; border: 1px solid currentColor; }
.onb-plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; margin-top: 28px; }
.onb-plan { position: relative; text-align: left; cursor: pointer; padding: 22px 20px; border-radius: var(--radius-lg); border: 1px solid var(--border-default); background: var(--bg-surface); color: var(--text-primary); display: flex; flex-direction: column; gap: 6px; transition: border-color 150ms, box-shadow 150ms; }
.onb-plan[aria-pressed="true"] { border: 2px solid var(--text-primary); padding: 21px 19px; box-shadow: 0 6px 24px rgba(0,0,0,0.08); }
.onb-chip { padding: 8px 14px; border-radius: var(--radius-full); border: 1px solid var(--border-default); background: var(--bg-surface); color: var(--text-primary); font-size: 13px; font-weight: 500; cursor: pointer; }
.onb-chip[aria-pressed="true"] { background: var(--text-primary); color: var(--bg-base); border-color: var(--text-primary); }
.onb-drop { border: 1px dashed var(--border-strong); border-radius: var(--radius-lg); padding: 28px 16px; display: flex; flex-direction: column; align-items: center; gap: 6px; cursor: pointer; background: var(--bg-surface); text-align: center; width: 100%; color: var(--text-primary); }
.onb-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.onb-grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; }
@media (max-width: 900px) {
  .onb { grid-template-columns: 1fr; }
  .onb-side { position: static; height: auto; padding: 20px 16px; gap: 16px; }
  .onb-side-extra { display: none !important; }
  .onb-body { padding-top: 28px; }
  .onb-grid-2, .onb-grid-3 { grid-template-columns: 1fr; }
}
`;

function Field({ label, required, hint, children, htmlFor }: { label: string; required?: boolean; hint?: string; htmlFor: string; children: ReactNode }) {
  return (
    <div>
      <label className={`label${required ? ' required' : ''}`} htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <div className="body-xs" style={{ color: 'var(--text-tertiary)', marginTop: 6 }}>{hint}</div>}
    </div>
  );
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
}

/** Uploads one file to /onboarding/upload and keeps its key. */
function useUpload(kind: 'logo' | 'id') {
  const [state, setState] = useState<{ key?: string; name?: string; preview?: string; busy?: boolean; error?: string }>({});
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setState({ name: file.name, busy: true });
    try {
      const dataBase64 = await toBase64(file);
      const { key } = await api.post<{ key: string }>('/onboarding/upload', { kind, contentType: file.type, dataBase64 });
      setState({ key, name: file.name, preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined });
    } catch (err) {
      setState({ error: (err as Error).message || 'Upload failed. Try again.' });
    }
  };
  return { ...state, pick };
}

function PlanCard({ plan, cycle, selected, popular, onSelect }: { plan: BillingPlan; cycle: BillingCycle; selected: boolean; popular?: boolean; onSelect: () => void }) {
  const monthly = plan.monthlyInr;
  const annual = cycle === 'annual' && !!plan.annualInr;
  const yearlySaving = monthly && plan.annualInr ? monthly * 12 - plan.annualInr : 0;
  return (
    <button type="button" className="onb-plan" aria-pressed={selected} onClick={onSelect}>
      {popular && (
        <span className="mono" style={{ position: 'absolute', top: -11, left: '50%', transform: 'translateX(-50%)', background: 'var(--text-primary)', color: 'var(--bg-base)', fontSize: 10, letterSpacing: '0.12em', padding: '3px 10px', borderRadius: 'var(--radius-full)', whiteSpace: 'nowrap' }}>
          ★ POPULAR
        </span>
      )}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <span style={{ width: 40, height: 40, borderRadius: 'var(--radius-md)', background: 'var(--bg-surface-2)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name={PLAN_ICON[plan.id]} size={18} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600 }}>{plan.name}</span>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.35 }}>{plan.for}</span>
        </span>
        <span
          aria-hidden
          style={{
            width: 22, height: 22, borderRadius: '50%', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            border: selected ? 0 : '1.5px solid var(--border-strong)',
            background: selected ? 'var(--text-primary)' : 'transparent', color: 'var(--bg-base)',
          }}
        >
          {selected && <Icon name="check" size={12} />}
        </span>
      </div>
      <div style={{ marginTop: 14, display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 700 }}>
          {monthly === null ? 'Custom' : monthly === 0 ? 'Free' : inr(annual ? plan.annualInr! : monthly)}
        </span>
        {!!monthly && <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{annual ? '/yr' : '/mo'} + GST</span>}
      </div>
      <span style={{ fontSize: 12, color: 'var(--text-secondary)', minHeight: 18 }}>
        {monthly && plan.annualInr
          ? <>{annual ? 'Billed yearly' : <>or {inr(plan.annualInr)}/yr</>} · <strong style={{ color: 'var(--text-primary)' }}>save {inr(yearlySaving)}</strong> · + 18% GST</>
          : plan.note}
      </span>
      <div style={{ borderTop: '1px solid var(--border-subtle)', margin: '12px 0 4px' }} />
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {plan.features.map((f) => (
          <li key={f} style={{ display: 'flex', gap: 8, fontSize: 13, alignItems: 'flex-start' }}>
            <span style={{ marginTop: 2 }}><Icon name="check" size={12} /></span> <span>{f}</span>
          </li>
        ))}
      </ul>
      <span style={{ marginTop: 10, fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.4 }}>{plan.meaning}</span>
    </button>
  );
}

/** Matters another advocate handed to this user (co-counsel). They stay open
 *  read-only without a plan (owner 2026-11-19). */
function SharedWithYou() {
  const { data } = useGuestCases();
  if (!data?.length) return null;
  return (
    <nav aria-label="Matters shared with you" style={{ marginTop: 24, fontSize: 14 }}>
      <div style={{ fontWeight: 600, marginBottom: 8 }}>Shared with you (read-only, no plan needed)</div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {data.map((c) => (
          <li key={c.caseId}><Link to={`/app/co-counsel/${c.caseId}`} style={{ color: 'inherit' }}>{c.title}</Link></li>
        ))}
      </ul>
    </nav>
  );
}

export function OnboardingView({ mode = 'signup' }: { mode?: 'signup' | 'profile' } = {}) {
  const navigate = useNavigate();
  const profileMode = mode === 'profile';
  const profile = useOnboardingProfile(profileMode);
  const saveProfile = useSaveOnboardingProfile();
  const user = useAuthStore((s) => s.user);
  const complete = useCompleteOnboarding();
  // Until live payments are switched on, a new account starts on the free
  // launch plan (25 AI credits a month) instead of paying now.
  const billing = useBilling();
  const payOn = billing.data?.paymentsEnabled !== false;
  // Pay before app (owner 2026-11-18): details saved, paid plan picked, not
  // paid yet -> a "Finish payment" screen, never the dashboard.
  const [params] = useSearchParams();
  const returned = params.get('checkout');
  const current = billing.data?.current;
  const paymentPending = !!current && !current.freePlan && !current.subscribed
    && (current.selectedPlan === 'advocate' || current.selectedPlan === 'chambers' || current.selectedPlan === 'law_firm');
  const [editing, setEditing] = useState(false);
  const signOut = useSignOut();
  // Where the app opens after setup (owner 2026-12-26): team plans (Chambers,
  // Firm) on Firm Overview, Advocate on the main dashboard.
  const home = current?.selectedPlan === 'chambers' || current?.selectedPlan === 'law_firm' ? '/app/firm' : '/app/dashboard';
  // The plan bought (finish-profile): named on the page, seats fix team size.
  const boughtPlan = SIGNUP_PLANS.find((p) => p.id === current?.selectedPlan);
  const teamPlan = boughtPlan && (boughtPlan.id === 'chambers' || boughtPlan.id === 'law_firm') ? boughtPlan : undefined;
  const stateOptions = useMemo(() => indiaStateOptions(), []);
  const intro = useMemo(() => readIntro(), []);

  // Profile mode shows the practice (1) and verification (2) steps only.
  const [step, setStep] = useState<Step>(profileMode ? 1 : 0);
  // Pre-selected only by a fresh "Start with …" on pricing (2 h); otherwise the
  // three-plan choice. An old size answer never picks a new account's plan.
  const pick = useMemo(() => readPlanPick(), []);
  const [plan, setPlan] = useState<BillingPlanId>(pick ?? 'advocate');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [munshi, setMunshi] = useState(0);
  // Owner's ₹1 test code (server accepts it only for allow-listed emails).
  const [coupon, setCoupon] = useState('');
  // The plan was already picked (sign-in tab or "Start with …" on pricing):
  // confirm it here instead of asking again; "Change plan" opens the grid.
  const prePicked = !!pick;
  const [changingPlan, setChangingPlan] = useState(!prePicked);
  // Pre-picked from the sign-in page's left tab (Advocate / Law student).
  const [kind, setKind] = useState<Kind>(intro.kind === 'student' ? 'student' : 'advocate');
  // Step 2
  const [firm, setFirm] = useState('');
  const [primaryCourt, setPrimaryCourt] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [areas, setAreas] = useState<string[]>([]);
  const [areaSearch, setAreaSearch] = useState('');
  const [college, setCollege] = useState('');
  const [studyYear, setStudyYear] = useState('');
  // Step 3
  const [docType, setDocType] = useState<DocType>('bar_council_id');
  const [docNumber, setDocNumber] = useState('');
  const [enrolmentNo, setEnrolmentNo] = useState('');
  const idDoc = useUpload('id');
  const idInput = useRef<HTMLInputElement>(null);
  const [gstin, setGstin] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');

  // After payment the account type comes from the server, not the plan grid.
  const accountType = profile.data?.accountType;
  const practice = profileMode ? accountType === 'firm' || !!teamPlan : plan === 'chambers' || plan === 'law_firm';
  const student = profileMode ? accountType === 'student' : !practice && kind === 'student';
  // "chambers" or "firm" in labels, from the plan bought (or being picked).
  const unit = teamWord(profileMode ? teamPlan?.id : plan);
  const nameProblem = `Enter your ${unit} name`;
  // Sent here after paying but nothing is missing: straight into the app.
  useEffect(() => {
    // Waits for the plan (billing) so a team plan opens on Firm Overview.
    if (profileMode && billing.data && profile.data?.complete && params.get('from') === 'payment') navigate(home, { replace: true });
  }, [profileMode, profile.data, billing.data, home, params, navigate]);
  // Prefill /finish-profile once from what is already saved.
  const prefilled = useRef(false);
  useEffect(() => {
    const p = profile.data;
    if (!profileMode || !p || prefilled.current) return;
    prefilled.current = true;
    setFirm(p.firm ?? ''); setPrimaryCourt(p.primaryCourt ?? ''); setTeamSize(p.teamSize ?? '');
    setAreas(p.practiceAreas ? p.practiceAreas.split(',').map((a) => a.trim()).filter(Boolean) : []);
    setCollege(p.college ?? ''); setStudyYear(p.studyYear ?? '');
    setDocType((p.idDocumentType as DocType | undefined) ?? (p.accountType === 'student' ? 'student_id' : 'bar_council_id'));
    setDocNumber(p.idDocumentNumber ?? ''); setGstin(p.gstin ?? ''); setAddressLine(p.addressLine ?? '');
    setCity(p.city ?? ''); setStateName(p.state ?? ''); setPincode(p.pincode ?? '');
    if (p.enrolment && p.idDocumentType && p.idDocumentType !== 'bar_council_id' && p.idDocumentType !== 'enrolment_certificate') setEnrolmentNo(p.enrolment);
  }, [profileMode, profile.data]);
  const chosen = SIGNUP_PLANS.find((p) => p.id === plan);
  const docOptions = DOC_TYPES[student ? 'student' : 'advocate'];
  const doc = docOptions.find((d) => d.value === docType) ?? docOptions[0]!;
  // The Bar Council ID / enrolment certificate number *is* the enrolment number; other IDs need it separately.
  const barDoc = doc.value === 'bar_council_id' || doc.value === 'enrolment_certificate';
  const enrolment = (barDoc ? docNumber : enrolmentNo).replace(/\s/g, '').toUpperCase();

  const problem =
    step === 0 ? (practice && !firm.trim() ? nameProblem
      : student && !college.trim() ? 'Enter your college or university' : null)
    : step === 1 ? (practice && !firm.trim() ? nameProblem
      : student && !college.trim() ? 'Enter your college or university' : null)
    // Verification: everything is required except GSTIN (owner 2026-12-26).
    : step === 2 ? (idDoc.busy ? 'Uploading…' : null)
      ?? docNumberProblem(doc.value, docNumber)
      ?? (!student && !barDoc && !enrolmentNo.trim() ? 'Enter your enrolment number' : null)
      ?? (!idDoc.key && !profile.data?.hasIdDocument ? `Upload your ${doc.label}` : null)
      ?? (gstin.trim() && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstin.trim().toUpperCase()) ? 'Enter a valid GSTIN or leave it empty' : null)
      ?? (!addressLine.trim() ? 'Enter your street address' : null)
      ?? (!city.trim() ? 'Enter your city' : null)
      ?? (!stateName ? 'Choose your state' : null)
      ?? (!/^\d{6}$/.test(pincode.trim()) ? 'Enter your 6-digit pincode' : null)
    : null;

  const toggleArea = (a: string) => setAreas((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]));
  const q = areaSearch.trim().toLowerCase();

  const finish = () => {
    if (plan !== 'advocate' && plan !== 'chambers' && plan !== 'law_firm') return;
    complete.mutate(
      {
        plan,
        cycle,
        munshi: munshi || undefined,
        coupon: coupon.trim() || undefined,
        kind: practice ? undefined : kind,
        // Plan -> payment straight away: practice and ID details come after
        // payment on /finish-profile. Only what the server needs now.
        firm: practice ? firm.trim() || undefined : undefined,
        college: student ? college.trim() || undefined : undefined,
      },
      {
        onSuccess: (r) => {
          clearPlanPick(); // used: the next sign-up on this browser chooses afresh
          if (r.checkoutUrl) { window.location.assign(r.checkoutUrl); return; }
          navigate(r.checkoutError ? '/app/billing' : home, { replace: true });
        },
      },
    );
  };

  /** After payment: save practice + ID details (same columns the superadmin sees). */
  const saveDetails = () => {
    saveProfile.mutate(
      {
        firm: student ? undefined : firm.trim() || undefined,
        primaryCourt: student ? undefined : primaryCourt.trim() || undefined,
        enrolment: student ? undefined : enrolment || undefined,
        practiceAreas: areas.length ? areas.join(', ') : undefined,
        teamSize: practice ? (teamPlan ? PLAN_TEAM_SIZE[teamPlan.id] : undefined) ?? (teamSize || undefined) : undefined,
        college: student ? college.trim() || undefined : undefined,
        studyYear: student ? studyYear || undefined : undefined,
        idDocumentType: doc.value,
        idDocumentNumber: docNumber.replace(/\s/g, '').toUpperCase() || undefined,
        idDocumentKey: idDoc.key,
        gstin: student ? undefined : gstin.trim().toUpperCase() || undefined,
        addressLine: addressLine.trim() || undefined,
        city: city.trim() || undefined,
        state: stateName || undefined,
        pincode: pincode.trim() || undefined,
      },
      {
        onSuccess: () => {
          // Team plans go on to invite their advocates; others open the app.
          if (teamPlan) { setStep(3); window.scrollTo({ top: 0 }); return; }
          navigate(home, { replace: true });
        },
      },
    );
  };

  const next = () => {
    if (problem) return;
    if (step === 0 && plan === 'enterprise') { navigate('/signup?intent=demo'); return; }
    if (step === 0) { finish(); return; } // plan -> payment (owner 2026-12-25)
    if (step === 1) { setStep(2); window.scrollTo({ top: 0 }); return; }
    if (step === 3) { navigate(home, { replace: true }); return; }
    saveDetails();
  };
  const busy = complete.isPending || saveProfile.isPending;
  const steps = profileMode ? profileSteps(teamPlan) : STEPS;
  const stepIndex = profileMode ? step - 1 : step;

  const finishLabel = !payOn ? 'Start free'
    : billing.data?.noPayment ? 'Continue · test account, no payment'
    : chosen ? `Continue to payment · ₹${withGst(planTotal(chosen, cycle, munshi)).total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Continue to payment';

  return (
    <div className="onb">
      <style>{PAGE_CSS}</style>
      <aside className="onb-side">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Wordmark height={30} />
        </div>
        <div className="onb-side-extra" style={{ marginTop: 28 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 700, margin: 0, lineHeight: 1.15 }}>{profileMode ? 'Finish your profile' : 'Set up your practice'}</h2>
          <p style={{ fontSize: 15, opacity: 0.75, marginTop: 12, lineHeight: 1.55 }}>
            {profileMode
              ? `${boughtPlan ? `Your ${boughtPlan.name} plan is active, for ${seatsText(boughtPlan)}.` : 'Your plan is active.'} ${teamPlan ? `Three short steps: your ${unit}, verification, then invite your team` : 'Two short steps for your drafts, invoices and verification'}. Verification is required.`
              : 'Choose a plan and pay. Your practice details come right after, about 3 minutes in all.'}
          </p>
        </div>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {steps.map((s, i) => {
            const done = i < stepIndex;
            const active = i === stepIndex;
            return (
              <li key={s.title} className="onb-step" style={{ opacity: active || done ? 1 : 0.6 }}>
                <span
                  className="onb-dot"
                  style={done || active ? { background: 'var(--bg-base)', color: 'var(--text-primary)', borderColor: 'var(--bg-base)', boxShadow: active ? '0 0 0 4px rgba(255,255,255,0.18)' : undefined } : undefined}
                >
                  {done ? <Icon name="check" size={16} /> : i + 1}
                </span>
                <span>
                  <span style={{ display: 'block', fontWeight: 600, fontSize: 16 }}>{s.title}</span>
                  <span style={{ display: 'block', fontSize: 13, opacity: 0.7, marginTop: 3 }}>{!profileMode && i === 0 && chosen?.monthlyInr ? `${chosen.name}: ${inr(chosen.monthlyInr)} + GST a month` : s.sub}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <SharedWithYou />
        <ul className="onb-side-extra" style={{ listStyle: 'none', margin: 'auto 0 0', padding: '22px 0 0', borderTop: '1px solid rgba(127,127,127,0.35)', display: 'flex', flexDirection: 'column', gap: 16, fontSize: 14 }}>
          {/* No prices in the app (App Store 3.1.1 / Play payments): /finish-profile is reachable there. */}
          {([...(isNativeApp() ? [] : [['sparkle', 'Plans from ₹699 + GST a month.'] as const]), ['shield', 'Your cases and client data are encrypted.'] as const, ['invoices', 'GST-ready invoices from day one.'] as const]).map(([icon, text]) => (
            <li key={text} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <span style={{ width: 32, height: 32, borderRadius: 'var(--radius-md)', background: 'rgba(127,127,127,0.25)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon name={icon} size={15} />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </aside>

      <main className="onb-main">
        {!profileMode && (returned === 'done' || returned === 'paid') && !editing ? <ConfirmingPayment underReview={!!billing.data?.paymentReview} />
          : !profileMode && paymentPending && !editing ? <FinishPayment current={current!} cancelled={returned === 'cancelled'} onEdit={() => setEditing(true)} noPayment={!!billing.data?.noPayment} />
          : profileMode && profile.isLoading ? <div className="onb-body" role="status">Loading…</div>
          : <>
        <div className="onb-body">
          <div className="eyebrow" style={{ marginBottom: 10 }}>
            {profileMode ? `Step ${step} of ${steps.length}` : 'Step 1 of 3'} · {steps[stepIndex]!.title}
          </div>

          {step === 0 && (
            <>
              <h1 className="display-md" style={{ margin: 0 }}>{changingPlan ? 'Choose your plan' : 'Your plan'}</h1>
              <p className="body" style={{ color: 'var(--text-secondary)', marginTop: 10, maxWidth: 680, lineHeight: 1.55 }}>
                {user?.name ? `Welcome, ${user.name.split(' ')[0]}. ` : ''}
                Every plan has the full app: cases, diary, eCourts and more. Plans differ in AI credits and seats. Prices are plus 18% GST; you can switch any time.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 24 }}>
                <div role="group" aria-label="Billing cycle" style={{ display: 'inline-flex', gap: 2, padding: 4, border: '1px solid var(--border-default)', borderRadius: 'var(--radius-full)' }}>
                  {(['monthly', 'annual'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={cycle === c}
                      onClick={() => setCycle(c)}
                      style={{ padding: '8px 18px', border: 0, cursor: 'pointer', fontSize: 14, fontWeight: 600, borderRadius: 'var(--radius-full)', background: cycle === c ? 'var(--text-primary)' : 'transparent', color: cycle === c ? 'var(--bg-base)' : 'var(--text-secondary)' }}
                    >
                      {c === 'monthly' ? 'Monthly' : <>Yearly <span style={{ fontSize: 11, fontWeight: 500 }}>about 1 month free</span></>}
                    </button>
                  ))}
                </div>
              </div>
              {changingPlan ? (
                <div className="onb-plans">
                  {SIGNUP_PLANS.filter((p) => p.id !== 'enterprise').map((p) => (
                    <PlanCard key={p.id} plan={p} cycle={cycle} selected={plan === p.id} popular={p.id === 'advocate'} onSelect={() => setPlan(p.id)} />
                  ))}
                </div>
              ) : chosen && (
                <div className="onb-plans" style={{ gridTemplateColumns: 'minmax(0, 420px)', justifyContent: 'center' }}>
                  <PlanCard plan={chosen} cycle={cycle} selected onSelect={() => undefined} />
                  <p className="body-sm" style={{ textAlign: 'center', margin: 0 }}>
                    Not the right plan?{' '}
                    <button type="button" className="auth-link" onClick={() => setChangingPlan(true)}>Change plan</button>
                  </p>
                </div>
              )}
              {chosen?.purchasable && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18 }}>
                  <MunshiPicker plan={chosen} cycle={cycle} munshi={munshi} min={0} onChange={setMunshi} />
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{gstLine(planTotal(chosen, cycle, munshi))}</span>
                  <CouponField value={coupon} onChange={setCoupon} />
                </div>
              )}
              {!payOn && (
                <p className="body-sm" role="status" style={{ marginTop: 18, color: 'var(--text-primary)' }}>
                  Online payment is not available right now. Please try again a little later.
                </p>
              )}
              <p className="body-sm" style={{ marginTop: 18, color: 'var(--text-secondary)' }}>
                A firm with 9 or more advocates?{' '}
                <button type="button" className="auth-link" onClick={() => navigate('/signup?intent=demo')}>Book a demo</button>
                {' '}for custom pricing.
              </p>
              {/* After sign-up only; off until WHATSAPP_TIPS_CARD_ENABLED (lib/feature-flags). */}
              <WhatsAppTipsCard />
              {!practice && (
                <div role="group" aria-label="I am" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
                  <span className="body-sm" style={{ color: 'var(--text-secondary)' }}>I am</span>
                  {(['advocate', 'student'] as const).map((k) => (
                    <button key={k} type="button" className="onb-chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
                      {k === 'advocate' ? 'an advocate' : 'a law student'}
                    </button>
                  ))}
                </div>
              )}
              {(practice || student) && (
                <div style={{ maxWidth: 420, marginTop: 16 }}>
                  {practice ? (
                    <Field label={unit === 'chambers' ? 'Chambers name' : 'Firm name'} required htmlFor="onb-firm0" hint="Shown on your drafts, letterhead and invoices.">
                      <input id="onb-firm0" className="input" value={firm} onChange={(e) => setFirm(e.target.value)} placeholder={unit === 'chambers' ? 'Sharma Chambers' : 'Sharma & Associates'} autoComplete="organization" />
                    </Field>
                  ) : (
                    <Field label="College / university" required htmlFor="onb-college0">
                      <input id="onb-college0" className="input" value={college} onChange={(e) => setCollege(e.target.value)} placeholder="Government Law College, Chennai" />
                    </Field>
                  )}
                </div>
              )}
              {complete.isError && (
                <div role="alert" className="body-sm" style={{ marginTop: 16, color: 'var(--danger)' }}>{complete.error.message}</div>
              )}
            </>
          )}

          {step === 1 && (
            <>
              <h1 className="display-md" style={{ margin: 0 }}>{student ? 'Tell us about your studies' : teamPlan ? `Tell us about your ${unit}` : 'Tell us about your practice'}</h1>
              <p className="body" style={{ color: 'var(--text-secondary)', marginTop: 10, maxWidth: 680 }}>
                {student ? 'We use this to suggest the right material for you.' : 'This is how clients and courts see you: on your drafts, letterhead and invoices.'}
              </p>
              {teamPlan && (
                <div className="onb-plan-note" role="note">
                  <Icon name={PLAN_ICON[teamPlan.id]} size={16} />
                  <span><strong>{teamPlan.name} plan</strong> · {seatsText(teamPlan)} · {teamPlan.pagesPerMonth} AI credits a month, shared</span>
                </div>
              )}
              <div className="card" style={{ padding: 28, marginTop: 28, display: 'flex', gap: 28, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {student ? (
                    <div className="onb-grid-2">
                      <Field label="College / university" required htmlFor="onb-college">
                        <input id="onb-college" className="input" value={college} onChange={(e) => setCollege(e.target.value)} placeholder="Government Law College, Chennai" />
                      </Field>
                      <Field label="Year of study" htmlFor="onb-year">
                        <select id="onb-year" className="input" value={studyYear} onChange={(e) => setStudyYear(e.target.value)}>
                          <option value="">Select…</option>
                          {STUDY_YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                        </select>
                      </Field>
                    </div>
                  ) : (
                    <>
                      <Field label={practice ? (unit === 'chambers' ? 'Chambers name' : 'Firm name') : 'Practice name'} required={practice} htmlFor="onb-firm" hint="Shown on your drafts and letterhead. You can change this later.">
                        <input id="onb-firm" className="input" value={firm} onChange={(e) => setFirm(e.target.value)} placeholder={practice ? (unit === 'chambers' ? 'Sharma Chambers' : 'Sharma & Associates') : `${user?.name ?? 'Your name'}, Advocate`} autoComplete="organization" />
                      </Field>
                      <div className={practice ? 'onb-grid-2' : undefined}>
                        <Field label="Primary court" htmlFor="onb-court">
                          <input id="onb-court" className="input" value={primaryCourt} onChange={(e) => setPrimaryCourt(e.target.value)} placeholder="Madras High Court" />
                        </Field>
                        {practice && (teamPlan ? (
                          // Set by the plan bought, not asked (owner 2026-12-26).
                          <Field label="Team size" htmlFor="onb-team" hint={`From your ${teamPlan.name} plan. Change the plan in Plan & Billing.`}>
                            <input id="onb-team" className="input" value={`Up to ${teamPlan.advocates} advocates`} readOnly aria-readonly="true" />
                          </Field>
                        ) : (
                          <Field label="Team size" htmlFor="onb-team">
                            <select id="onb-team" className="input" value={teamSize} onChange={(e) => setTeamSize(e.target.value)}>
                              <option value="">Select…</option>
                              {TEAM_SIZES.map((t) => <option key={t} value={t}>{t} people</option>)}
                            </select>
                          </Field>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div style={{ marginTop: 32, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600 }}>{student ? 'Areas of interest' : 'Practice areas'}</div>
                  <div className="body-sm" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                    Pick what your {student ? 'studies focus' : 'practice focuses'} on. <strong style={{ color: 'var(--text-primary)' }}>{areas.length} selected</strong>
                  </div>
                </div>
                <input className="input" style={{ width: 240 }} placeholder="Search…" value={areaSearch} onChange={(e) => setAreaSearch(e.target.value)} aria-label="Search practice areas" />
              </div>
              {AREA_GROUPS.map((g) => {
                const shown = g.areas.filter((a) => !q || a.toLowerCase().includes(q));
                if (!shown.length) return null;
                return (
                  <div key={g.title} style={{ marginTop: 20 }}>
                    <div className="eyebrow" style={{ marginBottom: 10 }}>{g.title}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {shown.map((a) => (
                        <button key={a} type="button" className="onb-chip" aria-pressed={areas.includes(a)} onClick={() => toggleArea(a)}>{a}</button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {step === 2 && (
            <>
              <h1 className="display-md" style={{ margin: 0 }}>Verification{student ? '' : ' & tax details'}</h1>
              <p className="body" style={{ color: 'var(--text-secondary)', marginTop: 10, maxWidth: 680, lineHeight: 1.55 }}>
                We verify every {student ? 'student' : 'advocate'} to keep DifAi trusted{student ? '.' : ', and use your address and GSTIN for GST-compliant invoices.'}
              </p>
              <div className="card" style={{ padding: 28, marginTop: 28, display: 'flex', flexDirection: 'column', gap: 20 }}>
                {!student && !barDoc && (
                  <div className="onb-grid-2">
                    {/* Required with every ID (owner 2026-12-26: only GSTIN is optional). */}
                    <Field label="Enrolment number" required htmlFor="onb-enrol">
                      <input id="onb-enrol" className="input mono" value={enrolmentNo} onChange={(e) => setEnrolmentNo(e.target.value)} placeholder="MS/1234/2018" />
                    </Field>
                  </div>
                )}
                <div className="onb-grid-2">
                  <Field label="Document type" htmlFor="onb-doctype">
                    <select id="onb-doctype" className="input" value={doc.value} onChange={(e) => { setDocType(e.target.value as DocType); setDocNumber(''); }}>
                      {docOptions.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                    </select>
                  </Field>
                  <Field label={doc.numberLabel} required htmlFor="onb-docno">
                    <input id="onb-docno" className="input mono" value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder={doc.placeholder} />
                  </Field>
                </div>
                <div>
                  <span className="label required">Upload your {doc.label}</span>
                  <input ref={idInput} type="file" accept="image/png,image/jpeg,application/pdf" hidden onChange={(e) => void idDoc.pick(e.target.files?.[0])} />
                  <button type="button" className="onb-drop" onClick={() => idInput.current?.click()}>
                    <Icon name={idDoc.key ? 'check' : 'upload'} size={20} />
                    <strong style={{ fontSize: 15 }}>
                      {idDoc.busy ? 'Uploading…' : idDoc.key ? idDoc.name : profile.data?.hasIdDocument ? 'Uploaded earlier · click to replace' : `Click to upload your ${doc.label}`}
                    </strong>
                    <span className="body-xs" style={{ color: 'var(--text-tertiary)' }}>
                      {idDoc.key ? 'Uploaded · click to replace' : 'JPG, PNG or PDF · up to 5 MB'}
                    </span>
                  </button>
                  {idDoc.error && <div className="body-xs" style={{ color: 'var(--danger)', marginTop: 6 }}>{idDoc.error}</div>}
                </div>
                {!student && (
                  <Field label="GSTIN (optional)" htmlFor="onb-gstin" hint="Not required to continue. Add it before your first invoice.">
                    <input id="onb-gstin" className="input mono" value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="33ABCDE1234F1Z5" maxLength={15} />
                  </Field>
                )}
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 20 }}>
                  <div className="eyebrow" style={{ marginBottom: 14 }}>{student ? 'Address' : 'Business address'}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <Field label="Street address" required htmlFor="onb-address">
                      <input id="onb-address" className="input" value={addressLine} onChange={(e) => setAddressLine(e.target.value)} placeholder={student ? 'House / flat no., street, area' : 'Chamber No. 12, High Court Buildings'} autoComplete="street-address" />
                    </Field>
                    <div className="onb-grid-3">
                      <Field label="City" required htmlFor="onb-city">
                        <input id="onb-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Chennai" autoComplete="address-level2" />
                      </Field>
                      <Field label="State" required htmlFor="onb-state">
                        <select id="onb-state" className="input" value={stateName} onChange={(e) => setStateName(e.target.value)}>
                          <option value="">Select…</option>
                          {stateOptions.map((o) => <option key={o.value} value={o.label}>{o.label}</option>)}
                        </select>
                      </Field>
                      <Field label="Pincode" required htmlFor="onb-pin">
                        <input id="onb-pin" className="input mono" value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="600104" inputMode="numeric" autoComplete="postal-code" />
                      </Field>
                    </div>
                  </div>
                </div>
              </div>
              {saveProfile.isError && (
                <div role="alert" className="body-sm" style={{ marginTop: 16, color: 'var(--danger)' }}>{saveProfile.error.message}</div>
              )}
            </>
          )}

          {step === 3 && teamPlan && <InviteTeam plan={teamPlan} firm={firm.trim()} />}
        </div>

        <div className="onb-foot">
          {profileMode && step === 2 ? (
            <BackButton onClick={() => setStep(1)} disabled={busy} />
          ) : profileMode && step === 3 ? (
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => navigate(home, { replace: true })}>
              Invite later
            </button>
          ) : !profileMode && step === 0 ? (
            // Back on every page (owner 2026-12-25): plan grid -> chosen plan;
            // from "Finish your payment" -> back there; else out to sign-in.
            <BackButton
              disabled={busy}
              label={changingPlan && prePicked ? 'Back' : editing && paymentPending ? 'Back to payment' : 'Back to sign-in'}
              onClick={() => {
                if (changingPlan && prePicked) { setChangingPlan(false); return; }
                if (editing && paymentPending) { setEditing(false); window.scrollTo({ top: 0 }); return; }
                void signOut().then(() => navigate('/auth', { replace: true }));
              }}
            />
          ) : profileMode ? (
            // Skip goes on to Verification, never into the app (owner 2026-12-26):
            // the ID and address details must be given.
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => { setStep(2); window.scrollTo({ top: 0 }); }} disabled={busy}>
              Skip to verification
            </button>
          ) : <span />}
          {problem === nameProblem && step === 0 ? (
            // The box sits under the plans, often below the fold: jump to it.
            <button type="button" className="auth-link body-sm" style={{ marginLeft: 'auto', fontWeight: 600, background: 'none', border: 0, padding: 0, cursor: 'pointer' }}
              onClick={() => { const el = document.getElementById('onb-firm0'); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.focus(); }}>
              {nameProblem}
            </button>
          ) : (
            <span className="body-sm" style={{ marginLeft: 'auto', color: 'var(--text-secondary)', fontWeight: 500 }}>{problem}</span>
          )}
          <button
            type="button"
            className="btn btn-primary btn-lg btn-pill"
            disabled={!!problem || busy}
            style={{ opacity: problem ? 0.4 : 1, minWidth: 180 }}
            onClick={next}
          >
            {complete.isPending ? 'Opening payment…' : saveProfile.isPending ? 'Saving…'
              : step === 0 ? (plan === 'partners' ? 'Book a demo' : finishLabel)
              : step === 3 ? (teamPlan ? `Open your ${unit}` : 'Open DifAi')
              : step === 2 ? (teamPlan ? 'Save and continue' : 'Save and open DifAi') : 'Continue'}
            <Icon name="arrow" size={14} />
          </button>
        </div>
          </>}
      </main>
    </div>
  );
}

/** Back from Razorpay after paying: the webhook opens the app within seconds.
 *  Re-reads the account until it does (App then leaves /onboarding). A payment
 *  held for review (amount did not match the order) stops the wait and says so. */
export function ConfirmingPayment({ underReview = false }: { underReview?: boolean }) {
  const qc = useQueryClient();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (underReview) return;
    const tick = setInterval(() => { void qc.invalidateQueries({ queryKey: ['me'] }); void qc.invalidateQueries({ queryKey: ['billing'] }); }, 3000);
    const late = setTimeout(() => setSlow(true), 60_000);
    return () => { clearInterval(tick); clearTimeout(late); };
  }, [qc, underReview]);
  if (underReview) {
    return (
      <div className="onb-body" role="status">
        <h1 className="display-md" style={{ margin: 0 }}>Payment received</h1>
        <p className="body" style={{ color: 'var(--text-secondary)', marginTop: 10, maxWidth: 620 }}>
          {PAYMENT_REVIEW_MESSAGE} You do not need to pay again.
        </p>
      </div>
    );
  }
  return (
    <div className="onb-body" role="status">
      <h1 className="display-md" style={{ margin: 0 }}>Confirming your payment…</h1>
      <p className="body" style={{ color: 'var(--text-secondary)', marginTop: 10, maxWidth: 620 }}>
        {slow
          ? 'This is taking longer than usual (UPI can take a few minutes). Keep this page open, or come back and sign in later - DifAi opens as soon as the payment arrives.'
          : 'DifAi opens as soon as Razorpay confirms it. This usually takes a few seconds.'}
      </p>
    </div>
  );
}

/** Details saved, payment not made: pay, or go back and edit. */
function FinishPayment({ current, cancelled, onEdit, noPayment = false }: {
  current: NonNullable<ReturnType<typeof useBilling>['data']>['current'];
  cancelled: boolean;
  onEdit: () => void;
  /** Owner's test number: no Razorpay, the plan just applies. */
  noPayment?: boolean;
}) {
  const checkout = useStartCheckout();
  const [coupon, setCoupon] = useState('');
  const plan = SIGNUP_PLANS.find((p) => p.id === current.selectedPlan);
  const cycle: BillingCycle = current.billingCycle ?? 'monthly';
  const munshi = current.munshiSeats ?? 0;
  const total = plan ? withGst(planTotal(plan, cycle, munshi)).total : null;
  return (
    <div className="onb-body">
      <div className="eyebrow" style={{ marginBottom: 10 }}>Last step · Payment</div>
      <h1 className="display-md" style={{ margin: 0 }}>Finish your payment</h1>
      <p className="body" style={{ color: 'var(--text-secondary)', marginTop: 10, maxWidth: 620 }}>
        {cancelled ? 'The payment was not completed. ' : ''}
        Your plan is saved. DifAi opens as soon as it is paid; your practice details come right after.
      </p>
      <div className="card" style={{ padding: 28, marginTop: 28, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 620 }}>
        <div style={{ fontWeight: 600, fontSize: 18 }}>
          {plan?.name ?? 'Your plan'} · {cycle === 'annual' ? 'yearly' : 'monthly'}{munshi ? ` · ${munshi} Munshi seat${munshi > 1 ? 's' : ''}` : ''}
        </div>
        {plan && <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{gstLine(planTotal(plan, cycle, munshi))}</span>}
        <CouponField value={coupon} onChange={setCoupon} />
        {checkout.isError && <span role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>{(checkout.error as Error).message}</span>}
        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={checkout.isPending || !plan}
          onClick={() => plan && checkout.mutate({ plan: plan.id as 'advocate' | 'chambers' | 'law_firm', cycle, munshi, ...(coupon.trim() ? { coupon: coupon.trim() } : {}) })}
        >
          {checkout.isPending ? 'Opening payment…' : noPayment ? 'Continue · test account, no payment' : total !== null ? `Pay ₹${total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Pay now'}
        </button>
      </div>
      {/* Back to the plan page (owner 2026-12-25: a Back button on every page). */}
      <div style={{ marginTop: 20 }}>
        <BackButton onClick={onEdit} label="Back to plan" />
      </div>
    </div>
  );
}

const INVITE_ROLES = ['Senior Associate', 'Associate', 'Junior Associate', 'Paralegal'] as const;

/**
 * Step 3 for team plans (owner 2026-12-26): invite the advocates the plan pays
 * for. Uses the same invitations as Settings > Members (seat cap is checked
 * on the server); each invite gives a link to send on WhatsApp or by email.
 */
function InviteTeam({ plan, firm }: { plan: BillingPlan; firm: string }) {
  const others = Math.max(1, (plan.advocates ?? 2) - 1);
  const invitations = useInvitations();
  const create = useCreateInvitation();
  // Pending and joined both hold a seat.
  const sent = (invitations.data ?? []).filter((i) => i.status === 'pending' || i.status === 'accepted');
  const left = Math.max(0, others - sent.length);
  const [rows, setRows] = useState<Array<{ email: string; role: (typeof INVITE_ROLES)[number] }>>([{ email: '', role: 'Associate' }]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const valid = rows.filter((r) => /^\S+@\S+\.\S+$/.test(r.email.trim()));
  const linkFor = (token: string) => `${publicOrigin()}/invite/${token}`;
  const word = teamWord(plan.id);
  const waText = (token: string) => `Join ${firm || `our ${word}`} on DifAi: ${linkFor(token)}`;

  const send = async () => {
    setError(null);
    for (const r of valid) {
      try {
        await create.mutateAsync({ email: r.email.trim(), role: r.role });
      } catch (e) {
        setError((e as Error).message || 'Could not send the invitation');
        return;
      }
    }
    setRows([{ email: '', role: 'Associate' }]);
  };

  return (
    <>
      <h1 className="display-md" style={{ margin: 0 }}>Invite your team</h1>
      <p className="body" style={{ color: 'var(--text-secondary)', marginTop: 10, maxWidth: 680, lineHeight: 1.55 }}>
        Your {plan.name} plan is for {seatsText(plan)}: you and {others} more. Add their email; each person gets a link to join {firm || `your ${word}`}. You can also do this later from People &amp; Roles.
      </p>
      <div className="card" style={{ padding: 28, marginTop: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {left > 0 ? (
          <>
            {rows.map((r, i) => (
              <div key={i} className="onb-grid-2">
                <Field label={`Advocate ${sent.length + i + 1} email`} htmlFor={`onb-inv-${i}`}>
                  <input id={`onb-inv-${i}`} type="email" className="input" value={r.email} placeholder="name@example.com" autoComplete="off"
                    onChange={(e) => setRows((cur) => cur.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} />
                </Field>
                <Field label="Role" htmlFor={`onb-inv-role-${i}`}>
                  <select id={`onb-inv-role-${i}`} className="input" value={r.role}
                    onChange={(e) => setRows((cur) => cur.map((x, j) => (j === i ? { ...x, role: e.target.value as (typeof INVITE_ROLES)[number] } : x)))}>
                    {INVITE_ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
                  </select>
                </Field>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              {rows.length < left && (
                <button type="button" className="btn btn-ghost" onClick={() => setRows((cur) => [...cur, { email: '', role: 'Associate' }])}>
                  <Icon name="plus" size={14} /> Add another
                </button>
              )}
              <button type="button" className="btn btn-primary" disabled={!valid.length || create.isPending} onClick={() => void send()} style={{ marginLeft: 'auto' }}>
                {create.isPending ? 'Sending…' : valid.length > 1 ? `Send ${valid.length} invitations` : 'Send invitation'}
              </button>
            </div>
          </>
        ) : (
          <p className="body-sm" style={{ margin: 0 }}>All {others} seats have an invitation.{isNativeApp() ? '' : ' Upgrade in Plan & Billing to add more advocates.'}</p>
        )}
        {error && <div role="alert" className="auth-field-error body-sm">{error}</div>}
        {sent.length > 0 && (
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 16 }}>
            <div className="eyebrow" style={{ marginBottom: 10 }}>Invited · {sent.length} of {others}</div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {sent.map((inv) => (
                <li key={inv.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600 }}>{inv.email}</span>
                  <span className="body-sm" style={{ color: 'var(--text-secondary)' }}>{inv.role}{inv.status === 'accepted' ? ' · joined' : inv.emailSent ? ' · email sent' : ''}</span>
                  {inv.status === 'pending' && <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 8 }}>
                    <a className="btn btn-ghost btn-sm" href={`https://wa.me/?text=${encodeURIComponent(waText(inv.token))}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
                    <button type="button" className="btn btn-ghost btn-sm"
                      onClick={() => void navigator.clipboard?.writeText(linkFor(inv.token)).then(() => setCopied(inv.id)).catch(() => undefined)}>
                      {copied === inv.id ? 'Link copied' : 'Copy link'}
                    </button>
                  </span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}

function BackButton({ onClick, disabled, label = 'Back' }: { onClick: () => void; disabled?: boolean; label?: string }) {
  return (
    <button type="button" className="btn btn-lg btn-pill" onClick={onClick} disabled={disabled}>
      <span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}><Icon name="arrow" size={14} /></span> {label}
    </button>
  );
}

/** Optional code box (owner's ₹1 test code). Collapsed until asked for. */
function CouponField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(!!value);
  if (!open) {
    return (
      <button type="button" className="auth-link" style={{ alignSelf: 'flex-start', fontSize: 13, background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => setOpen(true)}>
        Have a code?
      </button>
    );
  }
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
      <span style={{ color: 'var(--text-secondary)' }}>Code</span>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Optional" maxLength={40} style={{ maxWidth: 180 }} aria-label="Code" />
    </label>
  );
}
