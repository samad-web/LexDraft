/** Admin UX review: on every /admin/sales/* page exactly one menu item is lit
 *  (Pipeline is /admin/sales and used to light up with its children). */
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/store/auth', () => ({ useAuthStore: (sel: (s: { user: unknown }) => unknown) => sel({ user: { name: 'Owner Review', email: 'owner@difai.test' } }) }));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { sidebarOpen: boolean; toggleSidebar: () => void }) => unknown) => sel({ sidebarOpen: false, toggleSidebar: () => undefined }) }));
vi.mock('@/hooks/useAuth', () => ({ useSignOut: () => async () => undefined }));
vi.mock('@/hooks/useNavHighlighter', () => ({ useNavHighlighter: () => ({ top: 0, height: 0, visible: false }) }));

import { AdminSidebar } from '../AdminSidebar';

const lit = (path: string) => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><AdminSidebar /></MemoryRouter>);
  return [...html.matchAll(/class="nav-item active"[^>]*>.*?<span class="nav-label"[^>]*>([^<]+)</g)].map((m) => m[1]);
};

describe('AdminSidebar active item', () => {
  it.each([
    ['/admin/sales', 'Pipeline'],
    ['/admin/sales/leads', 'Leads'],
    ['/admin/sales/tasks', 'Tasks'],
    ['/admin/sales/flows', 'WhatsApp flows'],
    ['/admin/sales/templates', 'WhatsApp templates'],
    ['/admin/sales/automations', 'Automations'],
    ['/admin/sales/wireflow', 'Wireflow'],
    ['/admin', 'Overview'],
    ['/admin/firms/abc', 'Firms'],
  ])('%s lights only %s', (path, label) => {
    expect(lit(path)).toEqual([label]);
  });
});
