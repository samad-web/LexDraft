import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { queryClient } from './lib/queryClient';
import { hydrateUIAttributes } from './store/ui';
import { ConfirmProvider } from './components/ConfirmDialog';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initNative } from './lib/native';
import { initLock } from './lib/app-lock';
import { initStaleChunkReload } from './lib/stale-chunk';
import { watchThemeColor } from './lib/theme-color';
import { AppLock } from './components/AppLock';
import { Splash } from './components/Splash';
import { uiFor } from './lib/chambers';
import './styles/tokens.css';
import './styles/globals.css';
import './styles/chambers.css';
// Per-feature-group Chambers styles, loaded last so they win ties.
import './styles/chambers/case.css';
import './styles/chambers/court.css';
import './styles/chambers/clients.css';
import './styles/chambers/ai.css';
import './styles/chambers/firm.css';
import './styles/chambers/admin.css';
import './styles/chambers/admin-ux.css';
import './styles/chambers/admin-polish.css';
import './styles/chambers/admin-phone.css';
// iPhone app only (html.ios-app, lib/native.ts); loaded last.
import './styles/ios-app.css';
import './styles/ios-screens.css';
import { registerPushWorker } from './hooks/usePush';
import { initAppUpdate } from './lib/app-update';
import { initConnectivity } from './lib/connectivity';
import { initCourtStore } from './lib/court/store';
import { initAutoPrepare } from './lib/court/auto-prepare';
import { initSessionRenew } from './lib/session-renew';
import { OfflineDialog } from './components/OfflineDialog';

hydrateUIAttributes();
document.documentElement.dataset.ui = uiFor(window.location.pathname);
initStaleChunkReload();
// iOS: Safari's bars match the page in light and dark (no dark band over the header).
watchThemeColor();
initNative();
initLock();
// Website: the service worker (push + the offline copy of the app).
// Android app: carries its own files and updates itself (court-mode-app-install).
if (!(window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) registerPushWorker();
initAppUpdate();
// Court Mode: decide by itself when the signal is gone or lagging.
initConnectivity();
initCourtStore();
initAutoPrepare();
initSessionRenew();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        {/*
          ErrorBoundary sits inside the router/query providers so it can
          catch render-time exceptions from App and the ~50 lazy-loaded
          views it mounts, without masking a failure in the providers
          themselves (which would indicate a more fundamental setup
          problem the fallback UI below isn't designed to diagnose).
        */}
        <ErrorBoundary>
          <ConfirmProvider>
            <AppLock>
              <App />
            </AppLock>
            <Splash />
            <OfflineDialog />
          </ConfirmProvider>
        </ErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
