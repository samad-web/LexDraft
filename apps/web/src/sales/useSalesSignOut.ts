import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';

/** Sign out of /sales: clear the token and the cache, then the sales sign-in page. */
export function useSalesSignOut() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return async () => {
    void api.post('/auth/sign-out').catch(() => undefined);
    qc.clear();
    useAuthStore.getState().clear();
    const ui = useUIStore.getState();
    ui.setForceMfaEnrollment(false);
    ui.setMfaGate(null);
    navigate('/sales/login', { replace: true });
  };
}
