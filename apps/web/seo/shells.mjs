// Pages React renders (views/LegalView.tsx) that Google should see as pages of
// their own. prerender.mjs writes dist/shell/<path>.html; nginx.conf serves it.
export const SHELLS = [
  { path: 'terms', title: 'Terms of Service | DifAi', description: 'The terms on which DifAi provides its drafting and case-tracking service to advocates and law firms in India.' },
  { path: 'privacy', title: 'Privacy Policy and DPDP Notice | DifAi', description: 'What personal data DifAi collects, why it is used, who processes it, and how to use your rights under the DPDP Act, 2023.' },
  { path: 'legal', title: 'Terms of Service and Privacy Policy | DifAi', description: 'DifAi\'s Terms of Service and Privacy Policy, with the DPDP Act Notice, in one document you can print or download as a PDF.' },
  { path: 'refund-policy', title: 'Refund and Cancellation Policy | DifAi', description: 'DifAi plans do not renew automatically. When a payment can be refunded, and how to ask for a refund.' },
  { path: 'contact', title: 'Contact us | DifAi', description: 'How to reach DifAi for support, billing, refunds and privacy requests. We reply within 2 working days.' },
  { path: 'delete-account', title: 'Delete your DifAi account | DifAi', description: 'How to delete your DifAi account and what happens to your data when you do.' },
];
