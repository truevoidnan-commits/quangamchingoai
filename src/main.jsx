import { StrictMode, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './styles/globals.css'
import './styles/animations.css'
import App from './App.jsx'
import { supabase } from './lib/supabaseClient.js';
import { getActiveSyncScope, getSyncAccountVersion, getSyncLibraryState, subscribeSyncAccount, subscribeSyncLibrary } from './lib/sync/syncAccount.js';

// Clean up and unregister any legacy Service Worker to guarantee 0 white screens
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      registration.unregister().catch(() => {});
    }
  }).catch(() => {});
  if ('caches' in window) {
    caches.keys().then((keys) => {
      keys.forEach((key) => {
        if (key.startsWith('tcl-')) {
          caches.delete(key).catch(() => {});
        }
      });
    }).catch(() => {});
  }
}

const rootElement = document.getElementById('root');
let reactRoot = null;

function AccountApp() {
  const version = useSyncExternalStore(subscribeSyncAccount, getSyncAccountVersion);
  const libraryState = useSyncExternalStore(subscribeSyncLibrary, getSyncLibraryState);
  if (getActiveSyncScope() && libraryState === 'other_account') {
    return (
      <main style={{ maxWidth: 560, margin: '4rem auto', padding: '1.5rem' }}>
        <h1>Thư viện thuộc tài khoản khác</h1>
        <p>Hãy dùng hồ sơ trình duyệt riêng cho tài khoản này, hoặc đăng xuất rồi quay lại tài khoản đã liên kết thư viện.</p>
        <button type="button" onClick={() => supabase.auth.signOut()}>Đăng xuất</button>
      </main>
    );
  }
  return <App key={version} />;
}

function renderApp() {
  if (!rootElement) return;
  if (!reactRoot) {
    reactRoot = createRoot(rootElement);
  }
  reactRoot.render(
    <StrictMode>
      <HashRouter>
        <AccountApp />
      </HashRouter>
    </StrictMode>
  );
}

renderApp();

// Handle iOS Safari / mobile BFCache & Tab Suspend-Resume gracefully
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    // Restored from BFCache (khi mở lại tab từ background)
    renderApp();
  }
});

// An toàn cung cấp Test Harness cho Playwright E2E khi chạy trên loopback localhost
if (typeof window !== 'undefined' && window.__ALLOW_LOCAL_SYNC__) {
  Promise.all([
    import('./lib/sync/syncEngine.js'),
    import('./lib/sync/syncLedger.js'),
    import('./lib/sync/autoSync.js'),
    import('./lib/cultivation.js'),
    import('./lib/storage.js'),
    import('./lib/supabaseClient.js'),
    import('./lib/sync/syncAccount.js'),
  ]).then(([engine, ledger, auto, cult, storage, supa, account]) => {
    window.__TCL_TEST_HARNESS__ = { engine, ledger, auto, cult, storage, supa, account };
  }).catch((err) => {
    console.error('Lỗi nạp E2E Test Harness:', err);
  });
}
