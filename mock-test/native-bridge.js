// ── Capacitor Native & Network Bridge for MockOla ─────────────────────
// Works safely in plain web browsers (Vercel) AND inside Capacitor iOS/Android.
// In Capacitor builds, scripts/capacitor-entry.js populates window.__MOCKOLA_CAPACITOR__
// with bundled Capacitor plugin references before mocktest.js boots.

let _onlineState = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
const _networkListeners = new Set();
let _nativeInitDone = false;

function getPlugins() {
  return (typeof window !== 'undefined' && window.__MOCKOLA_CAPACITOR__) || {};
}

export function isCapacitorApp() {
  if (typeof window === 'undefined') return false;
  if (window.__MOCKOLA_CAPACITOR__?.isNative) return true;
  if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function') {
    return window.Capacitor.isNativePlatform();
  }
  return false;
}

export function getCapacitorPlatform() {
  if (typeof window === 'undefined') return 'web';
  return window.__MOCKOLA_CAPACITOR__?.platform
    || window.Capacitor?.getPlatform?.()
    || 'web';
}

export function isNetworkOnline() {
  return _onlineState;
}

function emitNetworkChange(connected) {
  const next = Boolean(connected);
  if (next === _onlineState) return;
  _onlineState = next;
  _networkListeners.forEach((cb) => {
    try { cb(next); } catch (err) { console.error('Network listener error:', err); }
  });
}

export function subscribeNetworkChange(callback) {
  if (typeof callback === 'function') {
    _networkListeners.add(callback);
  }
  return () => _networkListeners.delete(callback);
}

export async function refreshNetworkStatus() {
  const { Network } = getPlugins();
  if (Network && typeof Network.getStatus === 'function') {
    try {
      const status = await Network.getStatus();
      emitNetworkChange(Boolean(status?.connected));
      return Boolean(status?.connected);
    } catch (err) {
      // Fallback to navigator.onLine
    }
  }
  const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  emitNetworkChange(online);
  return online;
}

export async function openExternalUrl(url) {
  if (!url) return;
  const { Browser } = getPlugins();
  if (isCapacitorApp() && Browser && typeof Browser.open === 'function') {
    try {
      await Browser.open({ url });
      return;
    } catch (err) {
      console.warn('Capacitor Browser.open failed, falling back:', err);
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function syncNativeStatusBar(isLight) {
  const { StatusBar, Style } = getPlugins();
  if (!isCapacitorApp() || !StatusBar) return;
  try {
    if (Style && typeof StatusBar.setStyle === 'function') {
      // Dark text on light background, light text on dark background
      await StatusBar.setStyle({ style: isLight ? Style.Light : Style.Dark });
    }
    if (getCapacitorPlatform() === 'android' && typeof StatusBar.setBackgroundColor === 'function') {
      await StatusBar.setBackgroundColor({ color: isLight ? '#F8FAFC' : '#0F172A' });
    }
  } catch (err) {
    // Ignore on platforms where StatusBar method isn't supported
  }
}

export async function hideNativeSplash() {
  const { SplashScreen } = getPlugins();
  if (!isCapacitorApp() || !SplashScreen || typeof SplashScreen.hide !== 'function') return;
  try {
    await SplashScreen.hide();
  } catch (err) {
    // Non-fatal
  }
}

export async function signInWithNativeGoogle(authModule, authInstance, GoogleAuthProviderClass) {
  const { FirebaseAuthentication } = getPlugins();
  if (!FirebaseAuthentication || typeof FirebaseAuthentication.signInWithGoogle !== 'function') {
    throw new Error('NATIVE_GOOGLE_PLUGIN_MISSING');
  }
  const result = await FirebaseAuthentication.signInWithGoogle();
  const idToken = result?.credential?.idToken;
  if (!idToken) {
    throw new Error('NATIVE_GOOGLE_NO_ID_TOKEN');
  }
  const credential = GoogleAuthProviderClass.credential(idToken);
  return authModule.signInWithCredential(authInstance, credential);
}

export async function signOutNativeGoogle() {
  const { FirebaseAuthentication } = getPlugins();
  if (!isCapacitorApp() || !FirebaseAuthentication || typeof FirebaseAuthentication.signOut !== 'function') {
    return;
  }
  try {
    await FirebaseAuthentication.signOut();
  } catch (err) {
    console.warn('Native FirebaseAuthentication.signOut warning:', err);
  }
}

export function initCapacitorNativeFeatures({ onBackPressed, onAppResume, onNetworkChange } = {}) {
  if (typeof onNetworkChange === 'function') {
    subscribeNetworkChange(onNetworkChange);
  }

  if (_nativeInitDone) return;
  _nativeInitDone = true;

  // Always wire browser online/offline listeners
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => emitNetworkChange(true));
    window.addEventListener('offline', () => emitNetworkChange(false));
  }

  const plugins = getPlugins();

  // Wire Capacitor Network plugin if present
  if (plugins.Network) {
    refreshNetworkStatus();
    if (typeof plugins.Network.addListener === 'function') {
      plugins.Network.addListener('networkStatusChange', (status) => {
        emitNetworkChange(Boolean(status?.connected));
      });
    }
  }

  if (!isCapacitorApp()) return;

  // Tag document so CSS can adapt for mobile app layout (hide SEO directory, apply safe areas)
  document.documentElement.classList.add('capacitor-app');
  document.documentElement.dataset.platform = getCapacitorPlatform();

  // Sync status bar to current theme on startup
  const isLight = document.documentElement.classList.contains('light-theme');
  syncNativeStatusBar(isLight);

  // Intercept external portal links so WebView stays on the local bundle
  document.addEventListener('click', (event) => {
    const anchor = event.target?.closest?.('a[href]');
    if (!anchor) return;
    const rawHref = anchor.getAttribute('href') || '';
    if (!rawHref || rawHref.startsWith('#')) return;

    // Main NJ Hub portal links -> open externally in Chrome Custom Tab / Safari View Controller
    if (rawHref === '/' || rawHref.startsWith('https://www.newjobupdates.in') || rawHref.startsWith('http://')) {
      event.preventDefault();
      const targetUrl = rawHref === '/' ? 'https://www.newjobupdates.in/' : rawHref;
      openExternalUrl(targetUrl);
    }
  });

  // Hardware back button & resume lifecycle
  if (plugins.App && typeof plugins.App.addListener === 'function') {
    if (typeof onBackPressed === 'function') {
      plugins.App.addListener('backButton', ({ canGoBack }) => {
        onBackPressed({
          canGoBack,
          exitApp: () => plugins.App.exitApp?.()
        });
      });
    }

    plugins.App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        refreshNetworkStatus();
        if (typeof onAppResume === 'function') {
          onAppResume();
        }
      }
    });
  }

  // Hide splash screen once DOM is interactive
  setTimeout(() => hideNativeSplash(), 150);
}
