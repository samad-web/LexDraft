import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// iPhone check 2026-12-30: every Home load sent GET /api/firm/dashboard and
// got 403 for advocates without firm.dashboard.view.
const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('firm dashboard query is asked for only when it can be shown', () => {
  it('the hook takes an enabled flag', () => {
    expect(read('hooks/useFirmDashboard.ts')).toMatch(/export function useFirmDashboard\(enabled = true\)[\s\S]*enabled,/);
  });
  it('Home KPIs ask only in the firm view and with the right', () => {
    expect(read('components/dashboard/DashboardKpis.tsx')).toMatch(/useFirmDashboard\(scope === 'firm' && canFirmDashboard\)/);
  });
  it('team workload asks only with the right', () => {
    expect(read('views/AdvocateDashboardView.tsx')).toMatch(/useFirmDashboard\(useCan\('firm\.dashboard\.view'\)\)/);
  });
  it('no other caller asks unconditionally on Home', () => {
    const kpis = read('components/dashboard/DashboardKpis.tsx');
    expect(kpis).not.toMatch(/useFirmDashboard\(\)/);
  });
});
